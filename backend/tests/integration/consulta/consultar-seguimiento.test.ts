// T043 — El caso de uso de la consulta con la base real (005, research D2 y D4; H3-E4): los tres
// fallos (clave incorrecta, código inexistente, forma inválida) hacen el MISMO trabajo (dos
// reservas, una verificación Argon2id —con el hash simulado si no hay código— y un evento) y dan el
// mismo resultado; con el origen bloqueado se responde 429 sin tocar el contador del código; con el
// código bloqueado se devuelve la reserva del origen; un fallo del evento no baja los contadores.
import { randomBytes } from 'node:crypto';
import { AutenticadorConsulta } from '../../../src/modules/consulta/application/autenticador-consulta.js';
import type {
  ContadoresDeIntentos,
  LimiteIntentos,
  ResultadoReserva,
  TipoContador,
} from '../../../src/modules/consulta/domain/contadores-intentos.port.js';
import type { ExpedientePublico } from '../../../src/modules/consulta/domain/expedientes-publicos.port.js';
import { Argon2HashClave } from '../../../src/modules/recepcion/infrastructure/argon2-hash-clave.js';
import { Argon2VerificadorClave } from '../../../src/modules/consulta/infrastructure/argon2-verificador-clave.js';
import { PostgresContadoresIntentos } from '../../../src/modules/consulta/infrastructure/postgres-contadores-intentos.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { HistorialEspia, huellaDePrueba } from '../../unit/consulta/dobles.js';

const PARAMETROS = { memoriaKib: 8192, iteraciones: 1 };
const LIMITES = {
  codigo: { intentos: 5, ventanaMinutos: 15, bloqueoMinutos: 15 },
  origen: { intentos: 20, ventanaMinutos: 60, bloqueoMinutos: 60 },
};
const CLAVE = 'ABCD1234EFGH';

let base: BaseDePruebas;
let claveHash: string;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  claveHash = await new Argon2HashClave(PARAMETROS).calcular(CLAVE);
});
afterAll(async () => {
  await base?.cerrar();
});

/** Cuenta las llamadas sobre los contadores reales de PostgreSQL. */
class Contados implements ContadoresDeIntentos {
  readonly reservas: TipoContador[] = [];
  readonly devoluciones: TipoContador[] = [];
  private readonly real = new PostgresContadoresIntentos(base.app);
  async reservar(t: TipoContador, c: Buffer, l: LimiteIntentos): Promise<ResultadoReserva> {
    this.reservas.push(t);
    return this.real.reservar(t, c, l);
  }
  async devolver(t: TipoContador, c: Buffer, r: ResultadoReserva) {
    this.devoluciones.push(t);
    return this.real.devolver(t, c, r);
  }
  limpiar() {
    return this.real.limpiar();
  }
}

const intentos = async (tipo: string, clave: Buffer) =>
  (
    await base.superusuario.query(
      'SELECT intentos FROM consulta.contador_intento WHERE tipo = $1 AND clave = $2',
      [tipo, clave],
    )
  ).rows[0]?.intentos as number | undefined;

async function armar() {
  const contadores = new Contados();
  const historial = new HistorialEspia();
  const real = await Argon2VerificadorClave.crear(PARAMETROS);
  const verificaciones: string[] = [];
  const verificador = {
    hashSimulado: real.hashSimulado,
    verificar: (h: string, c: string) => {
      verificaciones.push(h === real.hashSimulado ? 'simulado' : 'real');
      return real.verificar(h, c);
    },
  };
  // Un código propio por prueba: los contadores del código persisten en la base compartida.
  const codigo = `EXP-2026-${String(Math.floor(Math.random() * 900000) + 100000)}`;
  const expediente: ExpedientePublico = {
    id: '0193a5c2-0000-7000-8000-0000000000e1',
    codigo,
    claveHash,
    recibidoEn: new Date(),
    tipoTramite: null,
  };
  const autenticador = new AutenticadorConsulta({
    contadores,
    expedientes: { localizar: async (c) => (c === codigo ? expediente : null) },
    verificador,
    historial,
    huella: huellaDePrueba,
    limites: LIMITES,
  });
  const origen = `origen-${randomBytes(4).toString('hex')}`;
  return { autenticador, contadores, historial, verificaciones, origen, codigo };
}

describe('el mismo trabajo en cualquier fallo', () => {
  test.each([
    ['clave incorrecta', (c: string) => ({ codigo: c, clave: 'ZZZZ9999ZZZZ' }), 'real'],
    ['código inexistente', () => ({ codigo: 'EXP-2026-999999', clave: CLAVE }), 'simulado'],
    ['forma inválida', () => ({ codigo: '??', clave: 'x' }), 'simulado'],
  ])('%s: 2 reservas, 1 verificación Argon2id, 1 evento, mismo resultado', async (_n, c, hash) => {
    const t = await armar();
    const r = await t.autenticador.autenticar({ ...c(t.codigo), origen: t.origen });
    expect(r).toEqual({ tipo: 'DENEGADO' });
    expect(t.contadores.reservas).toEqual(['ORIGEN', 'CODIGO']);
    expect(t.contadores.devoluciones).toEqual([]);
    expect(t.verificaciones).toEqual([hash]);
    expect(t.historial.eventos.map((e) => e.accion)).toEqual(['SEGUIMIENTO_DENEGADO']);
  });

  test('un acierto devuelve las dos reservas (no consume cupo)', async () => {
    const t = await armar();
    const r = await t.autenticador.autenticar({ codigo: t.codigo, clave: CLAVE, origen: t.origen });
    expect(r.tipo).toBe('ACIERTO');
    expect(t.contadores.devoluciones.sort()).toEqual(['CODIGO', 'ORIGEN']);
    expect(await intentos('ORIGEN', huellaDePrueba('consulta-origen', t.origen))).toBe(0);
  });
});

describe('bloqueos', () => {
  test('con el origen bloqueado: 429 sin reservar ni tocar el contador del código de una víctima', async () => {
    const t = await armar();
    for (let i = 0; i < 21; i++) {
      await t.autenticador.autenticar({
        codigo: `EXP-2026-8${String(i).padStart(5, '0')}`,
        clave: CLAVE,
        origen: t.origen,
      });
    }
    const victima = 'EXP-2026-000777';
    const antes = await intentos('CODIGO', huellaDePrueba('consulta-codigo', victima));
    t.contadores.reservas.length = 0;
    const r = await t.autenticador.autenticar({ codigo: victima, clave: CLAVE, origen: t.origen });
    expect(r).toEqual({ tipo: 'BLOQUEADO' });
    expect(t.contadores.reservas).toEqual(['ORIGEN']);
    expect(await intentos('CODIGO', huellaDePrueba('consulta-codigo', victima))).toBe(antes);
  });

  test('con el código bloqueado se devuelve la reserva del origen', async () => {
    const t = await armar();
    const primero = `origen-${randomBytes(4).toString('hex')}`;
    for (let i = 0; i < 6; i++) {
      await t.autenticador.autenticar({ codigo: t.codigo, clave: 'ZZZZ9999ZZZZ', origen: primero });
    }
    const intentosAntes = await intentos('ORIGEN', huellaDePrueba('consulta-origen', t.origen));
    const r = await t.autenticador.autenticar({ codigo: t.codigo, clave: CLAVE, origen: t.origen });
    expect(r).toEqual({ tipo: 'BLOQUEADO' });
    expect(await intentos('ORIGEN', huellaDePrueba('consulta-origen', t.origen))).toBe(
      intentosAntes ?? 0,
    );
  });

  test('un fallo al registrar el evento no baja los contadores', async () => {
    const t = await armar();
    t.historial.falla = new Error('historial caído');
    await expect(
      t.autenticador.autenticar({ codigo: t.codigo, clave: 'ZZZZ9999ZZZZ', origen: t.origen }),
    ).rejects.toThrow('historial caído');
    expect(await intentos('ORIGEN', huellaDePrueba('consulta-origen', t.origen))).toBe(1);
  });
});
