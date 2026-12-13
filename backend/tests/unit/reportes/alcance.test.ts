// T023 — `alcanceDe(usuario, filtros)` (007, ADR-021, research D4; FR-008 a FR-011, SC-003): función pura
// que decide qué expedientes cuenta cada rol. El `areaId` de la sesión es el único origen del alcance de
// Usuario de área y de Dirección General; el `areaId` de la petición solo lo acepta el Operador; cualquier
// otro rol que lo envíe (el Administrador incluido) recibe 400 FILTRO_NO_PERMITIDO, nunca un silencio.
import { alcanceDe } from '../../../src/modules/reportes/domain/alcance.js';
import {
  AccesoDenegadoError,
  ErrorDelSistema,
  FiltroNoPermitidoError,
} from '../../../src/shared/errores.js';

const AREA_SESION = '0193a5c2-0000-7000-8000-00000000000a';
const AREA_AJENA = '0193a5c2-0000-7000-8000-00000000000b';
const sesion = (rol: string) => ({ rol, areaId: AREA_SESION });
const SIN_FILTRO = { areaId: null };
const CON_FILTRO = { areaId: AREA_AJENA };

describe('Operador de Mesa de Partes', () => {
  test('sin filtro: global', () => {
    expect(alcanceDe(sesion('OPERADOR_MESA_PARTES'), SIN_FILTRO)).toEqual({ tipo: 'GLOBAL' });
  });

  test('con `areaId`: lo acota a esa área, la de la petición y no la de su sesión', () => {
    expect(alcanceDe(sesion('OPERADOR_MESA_PARTES'), CON_FILTRO)).toEqual({
      tipo: 'AREA',
      areaId: AREA_AJENA,
    });
  });

  test('puede pedir el área de su propia sesión (Mesa de Partes) como cualquier otra', () => {
    expect(alcanceDe(sesion('OPERADOR_MESA_PARTES'), { areaId: AREA_SESION })).toEqual({
      tipo: 'AREA',
      areaId: AREA_SESION,
    });
  });
});

describe.each(['USUARIO_AREA', 'DIRECCION_GENERAL'])('%s', (rol) => {
  test('el alcance es el área de la sesión', () => {
    expect(alcanceDe(sesion(rol), SIN_FILTRO)).toEqual({ tipo: 'AREA', areaId: AREA_SESION });
  });

  test('`areaId` de otra área en la petición → FILTRO_NO_PERMITIDO (400), no se ignora', () => {
    expect(() => alcanceDe(sesion(rol), CON_FILTRO)).toThrow(FiltroNoPermitidoError);
  });

  test('`areaId` igual a la de su sesión también es FILTRO_NO_PERMITIDO: ningún valor de la petición entra', () => {
    expect(() => alcanceDe(sesion(rol), { areaId: AREA_SESION })).toThrow(FiltroNoPermitidoError);
  });

  test('el área de la sesión nunca se reemplaza por la de la petición', () => {
    let alcance: unknown;
    try {
      alcance = alcanceDe(sesion(rol), CON_FILTRO);
    } catch {
      alcance = null;
    }
    expect(alcance).toBeNull(); // no hay camino que devuelva el área ajena
    expect(JSON.stringify(alcanceDe(sesion(rol), SIN_FILTRO))).not.toContain(AREA_AJENA);
  });
});

describe('Administrador del sistema (aprobación D)', () => {
  test('sin filtro: global (solo conteos)', () => {
    expect(alcanceDe(sesion('ADMINISTRADOR_SISTEMA'), SIN_FILTRO)).toEqual({ tipo: 'GLOBAL' });
  });

  test('con `areaId`: FILTRO_NO_PERMITIDO (400); tampoco tiene filtro de área', () => {
    expect(() => alcanceDe(sesion('ADMINISTRADOR_SISTEMA'), CON_FILTRO)).toThrow(
      FiltroNoPermitidoError,
    );
  });

  test('su área de sesión no limita el alcance: es global aunque tenga un área asignada', () => {
    expect(alcanceDe({ rol: 'ADMINISTRADOR_SISTEMA', areaId: AREA_SESION }, SIN_FILTRO)).toEqual({
      tipo: 'GLOBAL',
    });
  });
});

describe('FILTRO_NO_PERMITIDO', () => {
  test('es un error del sistema con su código estable', () => {
    let error: unknown;
    try {
      alcanceDe(sesion('USUARIO_AREA'), CON_FILTRO);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorDelSistema);
    expect((error as FiltroNoPermitidoError).codigo).toBe('FILTRO_NO_PERMITIDO');
  });

  test('un `areaId` vacío cuenta como enviado (no se trata como ausente)', () => {
    expect(() => alcanceDe(sesion('USUARIO_AREA'), { areaId: '' })).toThrow(FiltroNoPermitidoError);
  });
});

describe('rol desconocido', () => {
  test.each(['', 'SUPERUSUARIO', 'operador_mesa_partes', 'ADMIN'])(
    '«%s» → denegado (403), sin alcance',
    (rol) => {
      expect(() => alcanceDe(sesion(rol), SIN_FILTRO)).toThrow(AccesoDenegadoError);
      expect(() => alcanceDe(sesion(rol), CON_FILTRO)).toThrow(AccesoDenegadoError);
    },
  );
});

describe('pureza', () => {
  test('mismo resultado en llamadas repetidas y no modifica la entrada', () => {
    const usuario = sesion('USUARIO_AREA');
    const filtros = { areaId: null };
    const copia = JSON.stringify({ usuario, filtros });
    expect(alcanceDe(usuario, filtros)).toEqual(alcanceDe(usuario, filtros));
    expect(JSON.stringify({ usuario, filtros })).toBe(copia);
  });
});
