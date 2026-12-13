// T046 — Las credenciales de la subsanación (B4 a B6, B15; ADR-025, ADR-017; SC-007, FR-035):
// «inexistente», «clave incorrecta» y «forma inválida» responden IGUAL (401) incluso con archivos
// adjuntos y sin escribir nada; un archivo antes de `codigo` o `clave` es ORDEN_DE_CAMPOS_INVALIDO; el
// bloqueo es 429 sin Retry-After; y hay UNA sola reserva de contadores por petición, devuelta al acertar.
// Escrita, sin correr.
import type { Response } from 'supertest';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  iniciarEscenarioSubsanacion,
  pdfNombrado,
  subsanar,
  type EscenarioSubsanacion,
} from './soporte-subsanar.js';

const CLAVE_MALA = 'ZZZZ9999ZZZZ';
const REPETICIONES = 15;

let e: EscenarioSubsanacion;
beforeAll(async () => {
  e = await iniciarEscenarioSubsanacion({
    CONSULTA_CODIGO_INTENTOS: '5',
    CONSULTA_ORIGEN_INTENTOS: '100000',
  });
});
afterAll(async () => {
  await e?.cerrar();
});

const archivosEscritos = async () => {
  const contar = async (carpeta: string) =>
    (await readdir(path.join(e.sistema.raizArchivos, carpeta), { recursive: true }).catch(() => []))
      .length;
  return (await contar('temporal')) + (await contar('documentos'));
};
const sumaDeIntentos = async () =>
  Number(
    (
      await e.filas('SELECT COALESCE(SUM(intentos), 0)::int AS n FROM consulta.contador_intento')
    )[0]!.n,
  );

describe('indistinguibilidad (B5, SC-007)', () => {
  test('código inexistente, clave incorrecta y forma inválida: mismo 401, mismo cuerpo, nada escrito', async () => {
    const ing = await e.expedienteObservado();
    const archivos = [await pdfNombrado('dni.pdf')];
    const antes = await archivosEscritos();
    const respuestas = [
      await subsanar(e.sistema.app, { codigo: 'EXP-2026-999999', clave: ing.clave, archivos }),
      await subsanar(e.sistema.app, { codigo: ing.codigo, clave: CLAVE_MALA, archivos }),
      await subsanar(e.sistema.app, { codigo: 'x', clave: 'corta', archivos }),
    ];
    for (const r of respuestas) {
      expect(r.status).toBe(401);
      expect(r.body.codigo).toBe('CONSULTA_NO_AUTORIZADA');
    }
    expect(respuestas[1]!.body).toEqual(respuestas[0]!.body);
    expect(respuestas[2]!.body).toEqual(respuestas[0]!.body);
    for (const cabecera of ['content-type', 'cache-control', 'referrer-policy']) {
      expect(respuestas[1]!.headers[cabecera]).toBe(respuestas[0]!.headers[cabecera]);
      expect(respuestas[2]!.headers[cabecera]).toBe(respuestas[0]!.headers[cabecera]);
    }
    expect(await archivosEscritos()).toBe(antes);
    expect(
      await e.filas('SELECT 1 FROM observaciones.subsanacion WHERE expediente_id = $1', [ing.id]),
    ).toHaveLength(0);
  });

  test('el trabajo es el mismo: las distribuciones de tiempo de «inexistente» e «incorrecta» son equivalentes', async () => {
    const e2 = await iniciarEscenarioSubsanacion({
      CONSULTA_CODIGO_INTENTOS: '100000',
      CONSULTA_ORIGEN_INTENTOS: '100000',
    });
    try {
      const ing = await e2.expedienteObservado();
      const archivos = [await pdfNombrado('dni.pdf')];
      const medir = async (c: { codigo: string; clave: string }) => {
        const inicio = process.hrtime.bigint();
        await subsanar(e2.sistema.app, { ...c, archivos });
        return Number(process.hrtime.bigint() - inicio) / 1e6;
      };
      for (let i = 0; i < 5; i++) await medir({ codigo: ing.codigo, clave: CLAVE_MALA });
      const inexistente: number[] = [];
      const incorrecta: number[] = [];
      for (let i = 0; i < REPETICIONES; i++) {
        inexistente.push(
          await medir({ codigo: `EXP-2026-9${String(i).padStart(5, '0')}`, clave: CLAVE_MALA }),
        );
        incorrecta.push(await medir({ codigo: ing.codigo, clave: CLAVE_MALA }));
      }
      const mediana = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
      const [mi, mc] = [mediana(inexistente), mediana(incorrecta)];
      expect(Math.abs(mi - mc)).toBeLessThan(Math.max(15, 0.35 * Math.max(mi, mc)));
    } finally {
      await e2.cerrar();
    }
  });
});

describe('orden de campos (B4, ADR-025)', () => {
  test('un archivo antes de `codigo` y `clave`: 400 ORDEN_DE_CAMPOS_INVALIDO y 0 bytes escritos', async () => {
    const ing = await e.expedienteObservado();
    const antes = await archivosEscritos();
    const res = await subsanar(e.sistema.app, {
      codigo: ing.codigo,
      clave: ing.clave,
      archivos: [await pdfNombrado('dni.pdf')],
      orden: 'archivos-primero',
    });
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ORDEN_DE_CAMPOS_INVALIDO');
    expect(await archivosEscritos()).toBe(antes);
  });

  test('es un error de forma: no depende de que el código exista ni cuenta como intento', async () => {
    const antes = await sumaDeIntentos();
    const res = await subsanar(e.sistema.app, {
      codigo: 'EXP-2026-999999',
      clave: CLAVE_MALA,
      archivos: [await pdfNombrado('dni.pdf')],
      orden: 'archivos-primero',
    });
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ORDEN_DE_CAMPOS_INVALIDO');
    expect(await sumaDeIntentos()).toBe(antes);
  });
});

describe('bloqueo (B6)', () => {
  test('5 fallos y un sexto intento: 429 CONSULTA_BLOQUEADA, sin Retry-After, igual con código inexistente', async () => {
    for (const codigo of [(await e.expedienteObservado()).codigo, 'EXP-2026-888888']) {
      let ultimo: Response | undefined;
      for (let i = 0; i < 6; i++) {
        ultimo = await subsanar(e.sistema.app, {
          codigo,
          clave: CLAVE_MALA,
          archivos: [await pdfNombrado('dni.pdf')],
        });
      }
      expect(ultimo!.status).toBe(429);
      expect(ultimo!.body.codigo).toBe('CONSULTA_BLOQUEADA');
      expect(ultimo!.headers['retry-after']).toBeUndefined();
      expect(JSON.stringify(ultimo!.body)).not.toContain(codigo);
      expect('reintentarEn' in ultimo!.body).toBe(false);
    }
  });

  test('la consulta y la subsanación comparten el mismo contador por código', async () => {
    const ing = await e.expedienteObservado();
    for (let i = 0; i < 5; i++) await e.consultar({ codigo: ing.codigo, clave: CLAVE_MALA });
    const res = await e.enviar(ing, { archivos: [await pdfNombrado('dni.pdf')] });
    expect(res.status).toBe(429);
  });
});

describe('una sola reserva por petición (B15, ADR-025)', () => {
  test('con 3 archivos y credenciales malas, los contadores suben exactamente 2 (origen y código)', async () => {
    const antes = await sumaDeIntentos();
    const res = await subsanar(e.sistema.app, {
      codigo: 'EXP-2026-777777',
      clave: CLAVE_MALA,
      archivos: await Promise.all(['a', 'b', 'c'].map((n) => pdfNombrado(`${n}.pdf`))),
    });
    expect(res.status).toBe(401);
    expect((await sumaDeIntentos()) - antes).toBe(2);
  });

  test('con credenciales correctas y 3 archivos, la reserva se devuelve: los contadores no suben', async () => {
    const ing = await e.expedienteObservado();
    const antes = await sumaDeIntentos();
    const res = await e.enviar(ing, {
      archivos: await Promise.all(['a', 'b', 'c'].map((n) => pdfNombrado(`${n}.pdf`))),
    });
    expect(res.status).toBe(201);
    expect(await sumaDeIntentos()).toBe(antes);
  });
});
