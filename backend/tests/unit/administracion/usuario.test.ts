// T085 — Reglas de usuario y asignación (data-model.md › usuario.nombre_usuario,
// usuario.nombre_completo, asignacion.area_id; FR-010, FR-012, FR-016, FR-019).
import { Area } from '../../../src/modules/administracion/domain/area.js';
import { Asignacion } from '../../../src/modules/administracion/domain/asignacion.js';
import { Usuario } from '../../../src/modules/administracion/domain/usuario.js';
import { DatosInvalidosError, ReglaNegocioError } from '../../../src/shared/errores.js';
import { AREA_TI, crearUsuario } from './dobles.js';

const MESA = new Area('0193a5c2-0000-7000-8000-0000000000a2', 'Mesa de Partes', 'ACTIVA', 1);
const CERRADA = new Area('0193a5c2-0000-7000-8000-0000000000a3', 'Área Cerrada', 'DESACTIVADA', 2);
const AHORA = new Date('2026-12-01T15:00:00.000Z');
const ADMIN_ID = '0193a5c2-0000-7000-8000-0000000000ff';

function codigoDe(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof ReglaNegocioError) return error.codigo;
    if (error instanceof DatosInvalidosError) return `ENTRADA_INVALIDA:${error.errores[0]!.campo}`;
    throw error;
  }
  throw new Error('Se esperaba un error y la operación terminó bien');
}

describe('nombre de usuario (usuario.nombre_usuario)', () => {
  test.each(['ana', 'm.quispe', 'mesa_partes-01', 'A'.repeat(50), '  operador1  '])(
    'acepta %p',
    (nombre) => {
      expect(Usuario.validarNombreUsuario(nombre)).toBe(nombre.trim());
    },
  );

  test.each(['ab', 'A'.repeat(51), 'con espacio', 'ñandú', 'correo@ies', ''])(
    'rechaza %p',
    (nombre) => {
      expect(codigoDe(() => Usuario.validarNombreUsuario(nombre))).toBe(
        'ENTRADA_INVALIDA:nombreUsuario',
      );
    },
  );
});

describe('nombre completo (usuario.nombre_completo)', () => {
  test('recorta y une los espacios; acepta de 3 a 150 caracteres', () => {
    expect(Usuario.validarNombreCompleto('  María   Quispe  ')).toBe('María Quispe');
    expect(Usuario.validarNombreCompleto('Ñoa')).toBe('Ñoa');
    expect(Usuario.validarNombreCompleto('á'.repeat(150))).toHaveLength(150);
  });

  test.each(['', 'ab', '   a  ', 'x'.repeat(151)])('rechaza %p', (nombre) => {
    expect(codigoDe(() => Usuario.validarNombreCompleto(nombre))).toBe(
      'ENTRADA_INVALIDA:nombreCompleto',
    );
  });

  test('editar valida el nombre y no cambia lo demás', () => {
    const usuario = crearUsuario();
    const editado = usuario.editar({ nombreCompleto: '  Operador   Primero ' });
    expect(editado.nombreCompleto).toBe('Operador Primero');
    expect(editado.version).toBe(usuario.version);
    expect(editado.asignacion).toBe(usuario.asignacion);
    expect(codigoDe(() => usuario.editar({ nombreCompleto: 'x' }))).toBe(
      'ENTRADA_INVALIDA:nombreCompleto',
    );
  });
});

describe('asignación (asignacion.rol, asignacion.area_id)', () => {
  test('el área es obligatoria para todos los roles, también el administrador (FR-010)', () => {
    for (const rol of ['OPERADOR_MESA_PARTES', 'ADMINISTRADOR_SISTEMA']) {
      expect(
        codigoDe(() =>
          Asignacion.nueva({ rol, area: null, desde: AHORA, registradaPor: ADMIN_ID }),
        ),
      ).toBe('ENTRADA_INVALIDA:areaId');
    }
  });

  test('solo se asignan áreas activas (FR-019)', () => {
    expect(
      codigoDe(() =>
        Asignacion.nueva({ rol: 'USUARIO_AREA', area: CERRADA, desde: AHORA, registradaPor: null }),
      ),
    ).toBe('AREA_DESACTIVADA');
  });

  test('solo uno de los cuatro roles (FR-011)', () => {
    expect(
      codigoDe(() =>
        Asignacion.nueva({ rol: 'SUPERVISOR', area: MESA, desde: AHORA, registradaPor: null }),
      ),
    ).toBe('ENTRADA_INVALIDA:rol');
  });

  test('una asignación vigente rige desde su inicio y, cerrada, hasta su fin', () => {
    const a = Asignacion.nueva({
      rol: 'USUARIO_AREA',
      area: MESA,
      desde: AHORA,
      registradaPor: null,
    });
    expect(a.vigente).toBe(true);
    expect(a.vigenteEn(new Date(AHORA.getTime() - 1))).toBe(false);
    expect(a.vigenteEn(new Date(AHORA.getTime() + 86_400_000))).toBe(true);

    const fin = new Date(AHORA.getTime() + 60_000);
    const cerrada = a.cerrar(fin);
    expect(cerrada.vigente).toBe(false);
    expect(cerrada.vigenteHasta).toEqual(fin);
    expect(cerrada.vigenteEn(new Date(fin.getTime() - 1))).toBe(true);
    expect(cerrada.vigenteEn(fin)).toBe(false);
  });
});

describe('cambio de asignación (FR-012)', () => {
  test('cierra la vigente en el momento del cambio y abre otra desde ese momento', () => {
    const usuario = crearUsuario({ rol: 'OPERADOR_MESA_PARTES' });
    const nueva = Asignacion.nueva({
      rol: 'USUARIO_AREA',
      area: MESA,
      desde: AHORA,
      registradaPor: ADMIN_ID,
    });
    const cambio = usuario.cambiarAsignacion(nueva, { administradoresActivos: 1 });

    expect(cambio.cerrada.rol).toBe('OPERADOR_MESA_PARTES');
    expect(cambio.cerrada.areaId).toBe(AREA_TI.id);
    expect(cambio.cerrada.vigenteHasta).toEqual(AHORA);
    expect(cambio.nueva.vigenteDesde).toEqual(AHORA);
    expect(cambio.nueva.vigenteHasta).toBeNull();
    expect(cambio.nueva.registradaPor).toBe(ADMIN_ID);
    expect(cambio.usuario.asignacion).toBe(nueva);
    expect(cambio.usuario.asignacion.areaNombre).toBe('Mesa de Partes');
  });

  test('el mismo rol y la misma área no son un cambio', () => {
    const usuario = crearUsuario({ rol: 'OPERADOR_MESA_PARTES' });
    const igual = Asignacion.nueva({
      rol: 'OPERADOR_MESA_PARTES',
      area: AREA_TI,
      desde: AHORA,
      registradaPor: ADMIN_ID,
    });
    expect(codigoDe(() => usuario.cambiarAsignacion(igual, { administradoresActivos: 1 }))).toBe(
      'ASIGNACION_SIN_CAMBIOS',
    );
  });

  test('no se quita el rol al último administrador activo (FR-016)', () => {
    const admin = crearUsuario({ rol: 'ADMINISTRADOR_SISTEMA' });
    const operador = Asignacion.nueva({
      rol: 'OPERADOR_MESA_PARTES',
      area: AREA_TI,
      desde: AHORA,
      registradaPor: ADMIN_ID,
    });
    expect(codigoDe(() => admin.cambiarAsignacion(operador, { administradoresActivos: 1 }))).toBe(
      'ULTIMO_ADMINISTRADOR',
    );
    // Con otro administrador activo, sí.
    expect(admin.cambiarAsignacion(operador, { administradoresActivos: 2 }).nueva.rol).toBe(
      'OPERADOR_MESA_PARTES',
    );
    // Cambiar solo el área del último administrador está permitido.
    const otraArea = Asignacion.nueva({
      rol: 'ADMINISTRADOR_SISTEMA',
      area: MESA,
      desde: AHORA,
      registradaPor: ADMIN_ID,
    });
    expect(admin.cambiarAsignacion(otraArea, { administradoresActivos: 1 }).nueva.areaId).toBe(
      MESA.id,
    );
  });
});

describe('activar y desactivar (FR-008, FR-016)', () => {
  test('desactiva a un usuario y lo reactiva', () => {
    const usuario = crearUsuario();
    const desactivado = usuario.desactivar({ actorId: ADMIN_ID, administradoresActivos: 1 });
    expect(desactivado.estado).toBe('DESACTIVADO');
    expect(desactivado.activo).toBe(false);
    expect(desactivado.activar().estado).toBe('ACTIVO');
  });

  test('un administrador no puede desactivarse a sí mismo', () => {
    const admin = crearUsuario({ id: ADMIN_ID, rol: 'ADMINISTRADOR_SISTEMA' });
    expect(codigoDe(() => admin.desactivar({ actorId: ADMIN_ID, administradoresActivos: 3 }))).toBe(
      'NO_PUEDE_DESACTIVARSE',
    );
  });

  test('no se desactiva al último administrador activo', () => {
    const admin = crearUsuario({ rol: 'ADMINISTRADOR_SISTEMA' });
    expect(codigoDe(() => admin.desactivar({ actorId: ADMIN_ID, administradoresActivos: 1 }))).toBe(
      'ULTIMO_ADMINISTRADOR',
    );
    expect(admin.desactivar({ actorId: ADMIN_ID, administradoresActivos: 2 }).activo).toBe(false);
  });

  test('un administrador ya desactivado no cuenta como el último activo', () => {
    const admin = crearUsuario({ rol: 'ADMINISTRADOR_SISTEMA', estado: 'DESACTIVADO' });
    const operador = Asignacion.nueva({
      rol: 'OPERADOR_MESA_PARTES',
      area: AREA_TI,
      desde: AHORA,
      registradaPor: ADMIN_ID,
    });
    expect(admin.cambiarAsignacion(operador, { administradoresActivos: 1 }).nueva.rol).toBe(
      'OPERADOR_MESA_PARTES',
    );
  });
});

describe('reasignar la contraseña (FR-032, FR-033)', () => {
  test('guarda el hash como asignado y obliga a cambiarla', () => {
    const usuario = crearUsuario({ debeCambiarContrasena: false });
    const reasignado = usuario.reasignarContrasena('hash:nueva frase asignada');
    expect(reasignado.hashContrasena).toBe('hash:nueva frase asignada');
    expect(reasignado.hashContrasenaAsignada).toBe('hash:nueva frase asignada');
    expect(reasignado.debeCambiarContrasena).toBe(true);
  });
});
