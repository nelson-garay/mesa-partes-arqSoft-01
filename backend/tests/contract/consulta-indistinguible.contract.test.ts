// T044 — Indistinguibilidad (005, research D4, ADR-016; FR-016; H3-E4, H3-E5): las respuestas de
// «código inexistente», «clave incorrecta» y «forma inválida» son idénticas campo a campo (estado,
// cuerpo y cabeceras); las de bloqueo son idénticas entre código existente e inexistente y entre el
// límite por código y por origen —SIN `Retry-After` ni `reintentarEn`— y distintas de las anteriores.
import {
  iniciarEscenarioConsulta,
  type EscenarioConsulta,
} from '../integration/consulta/soporte.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

/** Lo observable de una respuesta, sin las cabeceras que cambian solas. */
const huella = (res: { status: number; body: unknown; headers: Record<string, string> }) => ({
  status: res.status,
  body: res.body,
  cabeceras: Object.fromEntries(
    Object.entries(res.headers).filter(([k]) => !['date', 'etag', 'x-request-id'].includes(k)),
  ),
});

describe('401: una sola respuesta', () => {
  test('código inexistente, clave incorrecta y forma inválida son idénticos', async () => {
    const { codigo } = await e.ingreso();
    const casos = [
      await e.consultar({ codigo: 'EXP-2026-999999', clave: 'ABCD1234EFGH' }),
      await e.consultar({ codigo, clave: 'ZZZZ9999ZZZZ' }),
      await e.consultar({ codigo: '??', clave: 'corta' }),
      await e.consultar({}),
      await e.consultar({ codigo: 42, clave: ['x'] }),
    ].map(huella);
    for (const caso of casos) expect(caso).toEqual(casos[0]);
    expect(casos[0]!.status).toBe(401);
    expect(casos[0]!.body).toMatchObject({
      codigo: 'CONSULTA_NO_AUTORIZADA',
      detail: 'El código o la clave no son correctos.',
    });
    expect(casos[0]!.cabeceras['cache-control']).toBe('no-store');
    expect(casos[0]!.cabeceras['referrer-policy']).toBe('no-referrer');
  });

  test('no repite el código consultado ni da pistas de existencia', async () => {
    const res = await e.consultar({ codigo: 'EXP-2026-424242', clave: 'ABCD1234EFGH' });
    expect(JSON.stringify(res.body)).not.toContain('424242');
  });
});

describe('429: un bloqueo igual para todos y distinto del 401', () => {
  test('por código: igual para un código existente y uno inexistente, sin Retry-After ni hora', async () => {
    const { codigo } = await e.ingreso();
    const intentar = async (c: string) => {
      const respuestas = [];
      for (let i = 0; i < 6; i++) {
        respuestas.push(await e.consultar({ codigo: c, clave: 'ZZZZ9999ZZZZ' }));
      }
      return respuestas.at(-1)!;
    };
    const existente = await intentar(codigo);
    const inexistente = await intentar('EXP-2026-777777');
    expect(huella(existente)).toEqual(huella(inexistente));
    expect(existente.status).toBe(429);
    expect(existente.headers['retry-after']).toBeUndefined();
    expect(existente.body).toMatchObject({
      codigo: 'CONSULTA_BLOQUEADA',
      detail: 'Se hicieron demasiados intentos. Vuelva a intentarlo más tarde.',
    });
    expect(JSON.stringify(existente.body)).not.toMatch(/reintentarEn|retry|hasta|minuto/i);
    const sin = await e.consultar({ codigo: 'EXP-2026-999999', clave: 'ABCD1234EFGH' });
    expect(existente.body).not.toEqual(sin.body);
  });

  test('por origen: igual que el bloqueo por código', async () => {
    const ip = '203.0.113.77';
    const respuestas = [];
    for (let i = 0; i < 21; i++) {
      const codigo = `EXP-2026-6${String(i).padStart(5, '0')}`;
      respuestas.push(await e.consultar({ codigo, clave: 'ABCD1234EFGH' }, ip));
    }
    const porOrigen = respuestas.at(-1)!;
    const { codigo } = await e.ingreso();
    for (let i = 0; i < 6; i++) await e.consultar({ codigo, clave: 'ZZZZ9999ZZZZ' });
    const porCodigo = await e.consultar({ codigo, clave: 'ZZZZ9999ZZZZ' });
    expect(porOrigen.status).toBe(429);
    expect(huella(porOrigen)).toEqual(huella(porCodigo));
    expect(porOrigen.headers['retry-after']).toBeUndefined();
  });
});
