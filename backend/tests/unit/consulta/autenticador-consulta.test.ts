// T043 (versión unitaria con dobles) — Orden fijo de research D4 y mismo trabajo en las tres
// denegaciones (código inexistente, clave incorrecta, forma inválida), 429 sin reservar el código
// con el origen bloqueado, evento único por bloqueo y la clave nunca en un evento.
import { CLAVE_BUENA, CODIGO, ORIGEN, armarAutenticador, huellaDePrueba } from './dobles.js';

const buena = { codigo: CODIGO, clave: CLAVE_BUENA, origen: ORIGEN };
const claveDelCodigo = (c: string) => huellaDePrueba('consulta-codigo', c);
const claveDelOrigen = (o: string) => huellaDePrueba('consulta-origen', o);

describe('AutenticadorConsulta: aciertos', () => {
  test('una clave correcta devuelve las dos reservas y verifica una vez', async () => {
    const { autenticador, contadores, verificador } = armarAutenticador();
    const r = await autenticador.autenticar(buena);
    expect(r.tipo).toBe('ACIERTO');
    expect(contadores.reservas.map((x) => x.tipo)).toEqual(['ORIGEN', 'CODIGO']);
    expect(contadores.devoluciones).toHaveLength(2);
    expect(verificador.llamadas).toHaveLength(1);
    expect(contadores.intentosDe('CODIGO', claveDelCodigo(CODIGO))).toBe(0);
    expect(contadores.intentosDe('ORIGEN', claveDelOrigen(ORIGEN))).toBe(0);
  });

  test('acepta la clave con guiones, espacios y minúsculas y el código en minúsculas', async () => {
    const { autenticador } = armarAutenticador();
    const r = await autenticador.autenticar({
      codigo: ` ${CODIGO.toLowerCase()} `,
      clave: 'abcd-1234 efgh',
      origen: ORIGEN,
    });
    expect(r.tipo).toBe('ACIERTO');
  });
});

describe('AutenticadorConsulta: el mismo trabajo en cualquier denegación', () => {
  const casos: Array<[string, { codigo: unknown; clave: unknown }]> = [
    ['clave incorrecta', { codigo: CODIGO, clave: 'ZZZZ9999ZZZZ' }],
    ['código inexistente', { codigo: 'EXP-2026-999999', clave: CLAVE_BUENA }],
    ['forma inválida', { codigo: '??', clave: 'corta' }],
    ['tipos inválidos', { codigo: 42, clave: null }],
  ];

  test.each(casos)(
    '%s: 2 reservas, 1 verificación Argon2id, 1 evento y NO_AUTORIZADO',
    async (_n, c) => {
      const { autenticador, contadores, verificador, historial, localizados } = armarAutenticador();
      const r = await autenticador.autenticar({ ...c, origen: ORIGEN });
      expect(r.tipo).toBe('DENEGADO');
      expect(contadores.reservas.map((x) => x.tipo)).toEqual(['ORIGEN', 'CODIGO']);
      expect(contadores.devoluciones).toHaveLength(0);
      expect(verificador.llamadas).toHaveLength(1);
      expect(localizados).toHaveLength(1);
      expect(historial.eventos).toHaveLength(1);
      expect(historial.eventos[0]!.accion).toBe('SEGUIMIENTO_DENEGADO');
    },
  );

  test('con código inexistente se verifica contra el hash simulado', async () => {
    const { autenticador, verificador } = armarAutenticador();
    await autenticador.autenticar({
      codigo: 'EXP-2026-999999',
      clave: CLAVE_BUENA,
      origen: ORIGEN,
    });
    expect(verificador.llamadas[0]!.hash).toBe(verificador.hashSimulado);
  });

  test('con clave incorrecta se verifica contra el hash real', async () => {
    const { autenticador, verificador } = armarAutenticador();
    await autenticador.autenticar({ codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: ORIGEN });
    expect(verificador.llamadas[0]!.hash).toBe(`hash:${CLAVE_BUENA}`);
  });

  test('una clave correcta de un código inexistente no abre nada (el simulado nunca coincide)', async () => {
    const { autenticador } = armarAutenticador(null);
    expect((await autenticador.autenticar(buena)).tipo).toBe('DENEGADO');
  });

  test('el evento sin expediente no lleva id; con expediente, sí', async () => {
    const a = armarAutenticador();
    await a.autenticador.autenticar({
      codigo: 'EXP-2026-999999',
      clave: CLAVE_BUENA,
      origen: ORIGEN,
    });
    expect(a.historial.eventos[0]!.entidad.id).toBeUndefined();
    expect(a.historial.eventos[0]!.entidad.etiqueta).toBe('EXP-2026-999999');
    const b = armarAutenticador();
    await b.autenticador.autenticar({ codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: ORIGEN });
    expect(b.historial.eventos[0]!.entidad.id).toBeDefined();
  });

  test('una forma inválida se registra como «código con formato inválido», sin el texto escrito', async () => {
    const { autenticador, historial } = armarAutenticador();
    await autenticador.autenticar({ codigo: "'; DROP TABLE x;--", clave: 'x', origen: ORIGEN });
    expect(historial.eventos[0]!.entidad.etiqueta).toBe('código con formato inválido');
    expect(JSON.stringify(historial.eventos)).not.toContain('DROP');
  });
});

describe('AutenticadorConsulta: bloqueos', () => {
  test('el sexto intento fallido sobre un código se bloquea y registra UN solo SEGUIMIENTO_BLOQUEADO', async () => {
    const { autenticador, historial, verificador } = armarAutenticador();
    const mal = { codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: ORIGEN };
    const resultados = [];
    for (let i = 0; i < 9; i++) resultados.push((await autenticador.autenticar(mal)).tipo);
    expect(resultados).toEqual([
      'DENEGADO',
      'DENEGADO',
      'DENEGADO',
      'DENEGADO',
      'DENEGADO',
      'BLOQUEADO',
      'BLOQUEADO',
      'BLOQUEADO',
      'BLOQUEADO',
    ]);
    expect(verificador.llamadas).toHaveLength(5);
    const bloqueos = historial.eventos.filter((e) => e.accion === 'SEGUIMIENTO_BLOQUEADO');
    expect(bloqueos).toHaveLength(1);
    expect(bloqueos[0]!.detalle.limite).toBe('CODIGO');
    // 5 denegaciones + 1 bloqueo: los demás bloqueados no escriben en el historial.
    expect(historial.eventos).toHaveLength(6);
  });

  test('el bloqueo es igual para un código inexistente: no revela existencia', async () => {
    const { autenticador } = armarAutenticador();
    const mal = { codigo: 'EXP-2026-999999', clave: CLAVE_BUENA, origen: ORIGEN };
    const tipos = [];
    for (let i = 0; i < 6; i++) tipos.push((await autenticador.autenticar(mal)).tipo);
    expect(tipos[5]).toBe('BLOQUEADO');
  });

  test('con el origen bloqueado: BLOQUEADO sin reservar ni tocar el contador del código', async () => {
    const { autenticador, contadores, verificador } = armarAutenticador();
    // 20 fallos sobre códigos distintos agotan el origen; el 21.º lo bloquea.
    for (let i = 0; i < 21; i++) {
      await autenticador.autenticar({
        codigo: `EXP-2026-9${String(i).padStart(5, '0')}`,
        clave: CLAVE_BUENA,
        origen: ORIGEN,
      });
    }
    const verificacionesAntes = verificador.llamadas.length;
    const reservasAntes = contadores.reservas.length;
    const victima = 'EXP-2026-000777';
    const r = await autenticador.autenticar({
      codigo: victima,
      clave: CLAVE_BUENA,
      origen: ORIGEN,
    });
    expect(r.tipo).toBe('BLOQUEADO');
    expect(contadores.reservas.slice(reservasAntes).map((x) => x.tipo)).toEqual(['ORIGEN']);
    expect(contadores.intentosDe('CODIGO', claveDelCodigo(victima))).toBe(0);
    expect(verificador.llamadas).toHaveLength(verificacionesAntes);
  });

  test('con el código bloqueado se devuelve la reserva del origen y no se verifica', async () => {
    const { autenticador, contadores, verificador } = armarAutenticador();
    for (let i = 0; i < 6; i++) {
      await autenticador.autenticar({ codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: '1.1.1.1' });
    }
    const otroOrigen = '2.2.2.2';
    const verificaciones = verificador.llamadas.length;
    const r = await autenticador.autenticar({
      codigo: CODIGO,
      clave: CLAVE_BUENA,
      origen: otroOrigen,
    });
    expect(r.tipo).toBe('BLOQUEADO');
    expect(contadores.intentosDe('ORIGEN', claveDelOrigen(otroOrigen))).toBe(0);
    expect(verificador.llamadas).toHaveLength(verificaciones);
  });
});

describe('AutenticadorConsulta: auditoría y fallos', () => {
  test('el origen del evento es un HMAC abreviado, nunca la IP, y la clave no aparece', async () => {
    const { autenticador, historial } = armarAutenticador();
    await autenticador.autenticar({ codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: ORIGEN });
    const texto = JSON.stringify(historial.eventos);
    expect(texto).not.toContain(ORIGEN);
    expect(texto).not.toContain('ZZZZ9999ZZZZ');
    expect(historial.eventos[0]!.detalle.origen).toMatch(/^[0-9a-f]{16}$/);
  });

  test('un fallo al registrar el evento no baja los contadores', async () => {
    const { autenticador, contadores, historial } = armarAutenticador();
    historial.falla = new Error('historial caído');
    await expect(
      autenticador.autenticar({ codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: ORIGEN }),
    ).rejects.toThrow('historial caído');
    expect(contadores.intentosDe('CODIGO', claveDelCodigo(CODIGO))).toBe(1);
    expect(contadores.intentosDe('ORIGEN', claveDelOrigen(ORIGEN))).toBe(1);
  });

  test('si los contadores fallan, la consulta falla cerrada (no verifica ni responde)', async () => {
    const { autenticador, contadores, verificador } = armarAutenticador();
    contadores.falloAlReservar = new Error('base caída');
    await expect(autenticador.autenticar(buena)).rejects.toThrow('base caída');
    expect(verificador.llamadas).toHaveLength(0);
  });

  test('la comprobación adicional fallida cuenta como fallo (no devuelve la reserva)', async () => {
    const { autenticador, contadores, historial } = armarAutenticador();
    const r = await autenticador.autenticar(buena, async () => false);
    expect(r.tipo).toBe('DENEGADO');
    expect(contadores.devoluciones).toHaveLength(0);
    expect(historial.eventos[0]!.accion).toBe('SEGUIMIENTO_DENEGADO');
  });
});
