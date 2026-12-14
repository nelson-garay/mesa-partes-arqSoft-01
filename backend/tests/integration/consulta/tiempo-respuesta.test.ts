// T045 — Tiempo de respuesta (005, research D4; SC-005): «código inexistente» y «clave incorrecta»
// hacen el mismo trabajo, así que sus DISTRIBUCIONES de tiempo (mediana y percentil 95) quedan
// dentro del margen de medición. No se comparan valores sueltos.
//
// Diseño: se toman REPETICIONES muestras de cada caso y se conservan TODAS. Los casos se alternan
// muestra a muestra (una de cada, y en cada vuelta cambia cuál va primero) para que la deriva de la
// máquina afecte a los dos por igual y ninguno quede siempre justo después del otro. «Inexistente»
// usa un código nuevo en cada muestra y «incorrecta» siempre el mismo código real; por eso el
// contador del código es un INSERT en el primero y un UPDATE en el segundo (diferencia pequeña
// frente a Argon2id, que domina el tiempo). Antes de las aserciones se imprimen la mediana, el p95
// y el máximo de cada caso y sus tiempos crudos ordenados, para ver en el CI dónde caen los picos.
//
// Sensibilidad: el margen es amplio a propósito (la mediana puede diferir hasta max(15 ms, 35 %) y el
// p95 hasta max(40 ms, 60 %)). La prueba solo detecta que un camino se salte Argon2id si ese trabajo
// pesa más que el margen con los parámetros de la prueba; con parámetros mínimos puede no bastar.
import { iniciarEscenarioConsulta, type EscenarioConsulta } from './soporte.js';

const REPETICIONES = 100;
const CLAVE_MALA = 'ZZZZ9999ZZZZ';

let e: EscenarioConsulta;
beforeAll(async () => {
  // Sin bloqueos por código ni por origen durante la medición.
  e = await iniciarEscenarioConsulta({
    CONSULTA_CODIGO_INTENTOS: '100000',
    CONSULTA_ORIGEN_INTENTOS: '100000',
  });
});
afterAll(async () => {
  await e?.cerrar();
});

const ordenados = (v: number[]) => [...v].sort((a, b) => a - b);

const percentil = (v: number[], p: number) =>
  ordenados(v)[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)]!;

async function medirUna(hacer: () => Promise<unknown>): Promise<number> {
  const inicio = process.hrtime.bigint();
  await hacer();
  return Number(process.hrtime.bigint() - inicio) / 1e6;
}

const ms = (n: number) => n.toFixed(1);

function informar(caso: string, v: number[]): void {
  // eslint-disable-next-line no-console
  console.log(
    `[tiempo-respuesta] ${caso}: n=${v.length} mediana=${ms(percentil(v, 50))} ms ` +
      `p95=${ms(percentil(v, 95))} ms máx=${ms(Math.max(...v))} ms\n` +
      `[tiempo-respuesta] ${caso} crudos ordenados (ms): ${ordenados(v).map(ms).join(' ')}`,
  );
}

test('código inexistente y clave incorrecta tienen distribuciones de tiempo equivalentes', async () => {
  const { codigo } = await e.ingreso();
  // Calentamiento: el primer Argon2id y la primera conexión no cuentan.
  for (let i = 0; i < 5; i++) await e.consultar({ codigo, clave: CLAVE_MALA });

  const consultaInexistente = (i: number) =>
    e.consultar({ codigo: `EXP-2026-9${String(i).padStart(5, '0')}`, clave: CLAVE_MALA });
  const consultaIncorrecta = () => e.consultar({ codigo, clave: CLAVE_MALA });

  // Alternadas muestra a muestra; en las vueltas pares va primero «inexistente» y en las impares,
  // «incorrecta». Todas las muestras se conservan.
  const inexistente: number[] = [];
  const incorrecta: number[] = [];
  for (let i = 0; i < REPETICIONES; i++) {
    if (i % 2 === 0) {
      inexistente.push(await medirUna(() => consultaInexistente(i)));
      incorrecta.push(await medirUna(consultaIncorrecta));
    } else {
      incorrecta.push(await medirUna(consultaIncorrecta));
      inexistente.push(await medirUna(() => consultaInexistente(i)));
    }
  }

  informar('inexistente', inexistente);
  informar('incorrecta', incorrecta);

  const [mi, mc] = [percentil(inexistente, 50), percentil(incorrecta, 50)];
  const [pi, pc] = [percentil(inexistente, 95), percentil(incorrecta, 95)];
  // Márgenes: la mediana, dentro del 35 % o 15 ms; el p95, dentro del 60 % o 40 ms.
  expect(Math.abs(mi - mc)).toBeLessThan(Math.max(15, 0.35 * Math.max(mi, mc)));
  expect(Math.abs(pi - pc)).toBeLessThan(Math.max(40, 0.6 * Math.max(pi, pc)));
});
