// T045 — Tiempo de respuesta (005, research D4; SC-005): «código inexistente» y «clave incorrecta»
// hacen el mismo trabajo, así que sus DISTRIBUCIONES de tiempo (mediana y percentil 95) quedan
// dentro del margen de medición. No se comparan valores sueltos. El margen es amplio a propósito:
// la prueba detecta una diferencia de orden de magnitud (p. ej. saltarse Argon2id), no de ruido.
import { iniciarEscenarioConsulta, type EscenarioConsulta } from './soporte.js';

const REPETICIONES = 30;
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

const percentil = (v: number[], p: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)]!;

async function medir(hacer: (i: number) => Promise<unknown>): Promise<number[]> {
  const t: number[] = [];
  for (let i = 0; i < REPETICIONES; i++) {
    const inicio = process.hrtime.bigint();
    await hacer(i);
    t.push(Number(process.hrtime.bigint() - inicio) / 1e6);
  }
  return t;
}

test('código inexistente y clave incorrecta tienen distribuciones de tiempo equivalentes', async () => {
  const { codigo } = await e.ingreso();
  // Calentamiento: el primer Argon2id y la primera conexión no cuentan.
  for (let i = 0; i < 5; i++) await e.consultar({ codigo, clave: CLAVE_MALA });

  // Intercaladas para que la deriva de la máquina afecte a las dos por igual.
  const inexistente: number[] = [];
  const incorrecta: number[] = [];
  for (let i = 0; i < REPETICIONES; i++) {
    inexistente.push(
      ...(await medir(() =>
        e.consultar({ codigo: `EXP-2026-9${String(i).padStart(5, '0')}`, clave: CLAVE_MALA }),
      ).then((t) => t.slice(0, 1))),
    );
    incorrecta.push(
      ...(await medir(() => e.consultar({ codigo, clave: CLAVE_MALA })).then((t) => t.slice(0, 1))),
    );
  }

  const [mi, mc] = [percentil(inexistente, 50), percentil(incorrecta, 50)];
  const [pi, pc] = [percentil(inexistente, 95), percentil(incorrecta, 95)];
  // Márgenes: la mediana, dentro del 35 % o 15 ms; el p95, dentro del 60 % o 40 ms.
  expect(Math.abs(mi - mc)).toBeLessThan(Math.max(15, 0.35 * Math.max(mi, mc)));
  expect(Math.abs(pi - pc)).toBeLessThan(Math.max(40, 0.6 * Math.max(pi, pc)));
});
