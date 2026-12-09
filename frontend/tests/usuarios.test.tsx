// T089 — Páginas y componentes de usuarios: lista con filtros, formulario con validación, aviso de
// 412 "Otro administrador modificó este registro" e historial de asignaciones (FR-009 a FR-016).
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { apiAreas, type Area } from '../src/api/areas';
import { ErrorApi } from '../src/api/cliente';
import type { SesionActual } from '../src/api/sesion';
import { apiUsuarios, type Asignacion, type Usuario } from '../src/api/usuarios';
import Asignaciones from '../src/paginas/usuarios/Asignaciones';
import Formulario from '../src/paginas/usuarios/Formulario';
import Lista from '../src/paginas/usuarios/Lista';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const AREA_TI: Area = {
  id: '0193a5c2-0000-7000-8000-0000000000a1',
  nombre: 'Tecnologías de la Información',
  estado: 'ACTIVA',
  version: 1,
};
const AREA_MESA: Area = {
  id: '0193a5c2-0000-7000-8000-0000000000a2',
  nombre: 'Mesa de Partes',
  estado: 'ACTIVA',
  version: 1,
};

const OPERADOR: Usuario = {
  id: '0193a5c2-0000-7000-8000-000000000011',
  nombreUsuario: 'operador1',
  nombreCompleto: 'Operador Uno',
  rol: 'OPERADOR_MESA_PARTES',
  area: { id: AREA_MESA.id, nombre: AREA_MESA.nombre },
  estado: 'ACTIVO',
  debeCambiarContrasena: false,
  bloqueadoHasta: null,
  version: 3,
};
const DIRECTORA: Usuario = {
  ...OPERADOR,
  id: '0193a5c2-0000-7000-8000-000000000012',
  nombreUsuario: 'directora',
  nombreCompleto: 'Directora General',
  rol: 'DIRECCION_GENERAL',
  area: { id: AREA_TI.id, nombre: AREA_TI.nombre },
  estado: 'DESACTIVADO',
};

const sesion: SesionActual = {
  usuario: {
    id: '0193a5c2-0000-7000-8000-0000000000ff',
    nombreUsuario: 'admin.ti',
    nombreCompleto: 'Administración TI',
    rol: 'ADMINISTRADOR_SISTEMA',
    area: { id: AREA_TI.id, nombre: AREA_TI.nombre },
  },
  debeCambiarContrasena: false,
};

const valor: ValorSesion = {
  estado: 'autenticado',
  sesion,
  iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
  cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
  recargar: jest.fn<ValorSesion['recargar']>(),
};

function montar(ruta: string) {
  return render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/administracion/usuarios" element={<Lista />} />
          <Route path="/administracion/usuarios/nuevo" element={<Formulario />} />
          <Route path="/administracion/usuarios/:id" element={<Formulario />} />
          <Route path="/administracion/usuarios/:id/asignaciones" element={<Asignaciones />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

const espias = {
  areas: jest.spyOn(apiAreas, 'listar'),
  listar: jest.spyOn(apiUsuarios, 'listar'),
  obtener: jest.spyOn(apiUsuarios, 'obtener'),
  crear: jest.spyOn(apiUsuarios, 'crear'),
  editar: jest.spyOn(apiUsuarios, 'editar'),
  cambiarAsignacion: jest.spyOn(apiUsuarios, 'cambiarAsignacion'),
  cambiarEstado: jest.spyOn(apiUsuarios, 'cambiarEstado'),
  reasignarContrasena: jest.spyOn(apiUsuarios, 'reasignarContrasena'),
  asignaciones: jest.spyOn(apiUsuarios, 'asignaciones'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.areas.mockResolvedValue([AREA_TI, AREA_MESA]);
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

describe('Lista de usuarios', () => {
  test('muestra los usuarios con su rol, área y estado', async () => {
    espias.listar.mockResolvedValue({ elementos: [OPERADOR, DIRECTORA], total: 2 });
    montar('/administracion/usuarios');

    const tabla = await screen.findByRole('table', { name: 'Usuarios' });
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(filas[1]).toHaveTextContent('operador1');
    expect(filas[1]).toHaveTextContent('Operador de Mesa de Partes');
    expect(filas[1]).toHaveTextContent('Mesa de Partes');
    expect(filas[1]).toHaveTextContent('Activo');
    expect(filas[2]).toHaveTextContent('Desactivado');
    expect(screen.getByText('2 usuarios')).toBeInTheDocument();
    expect(espias.listar).toHaveBeenCalledWith({ pagina: 1 });
  });

  test('los filtros vuelven a consultar con el rol, el área, el estado y la búsqueda', async () => {
    espias.listar.mockResolvedValue({ elementos: [OPERADOR], total: 1 });
    montar('/administracion/usuarios');
    await screen.findByRole('table', { name: 'Usuarios' });

    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'OPERADOR_MESA_PARTES');
    await waitFor(() =>
      expect(espias.listar).toHaveBeenLastCalledWith({ pagina: 1, rol: 'OPERADOR_MESA_PARTES' }),
    );
    await userEvent.selectOptions(screen.getByLabelText('Área'), AREA_MESA.id);
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'ACTIVO');
    await userEvent.type(screen.getByLabelText('Buscar por usuario o nombre'), 'uno');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() =>
      expect(espias.listar).toHaveBeenLastCalledWith({
        pagina: 1,
        rol: 'OPERADOR_MESA_PARTES',
        areaId: AREA_MESA.id,
        estado: 'ACTIVO',
        q: 'uno',
      }),
    );
  });

  test('toma los filtros de la dirección (enlace del aviso de área en uso, FR-020)', async () => {
    espias.listar.mockResolvedValue({ elementos: [OPERADOR], total: 1 });
    montar(`/administracion/usuarios?areaId=${AREA_MESA.id}&estado=ACTIVO`);
    await screen.findByRole('table', { name: 'Usuarios' });
    expect(espias.listar).toHaveBeenCalledWith({
      pagina: 1,
      areaId: AREA_MESA.id,
      estado: 'ACTIVO',
    });
    expect(screen.getByLabelText('Estado')).toHaveValue('ACTIVO');
    expect(await screen.findByRole('option', { name: AREA_MESA.nombre })).toBeInTheDocument();
    expect(screen.getByLabelText('Área')).toHaveValue(AREA_MESA.id);
  });

  test('sin el rol de administrador muestra que no tiene permiso (FR-015)', async () => {
    espias.listar.mockRejectedValue(
      new ErrorApi(403, {
        status: 403,
        codigo: 'ACCESO_DENEGADO',
        detail: 'Su rol no permite realizar esta operación.',
      }),
    );
    montar('/administracion/usuarios');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Su rol no permite usar esta función.',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('Formulario de creación', () => {
  async function llenar(datos: Partial<Record<string, string>> = {}) {
    const valores = {
      usuario: 'm.quispe',
      nombre: 'María Quispe',
      clave: 'una frase inicial bastante larga',
      repetida: 'una frase inicial bastante larga',
      ...datos,
    };
    await screen.findByRole('option', { name: AREA_MESA.nombre });
    if (valores.usuario)
      await userEvent.type(screen.getByLabelText('Nombre de usuario'), valores.usuario);
    if (valores.nombre)
      await userEvent.type(screen.getByLabelText('Nombre completo'), valores.nombre);
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'OPERADOR_MESA_PARTES');
    await userEvent.selectOptions(screen.getByLabelText('Área'), AREA_MESA.id);
    if (valores.clave)
      await userEvent.type(screen.getByLabelText('Contraseña inicial'), valores.clave);
    if (valores.repetida)
      await userEvent.type(screen.getByLabelText('Repita la contraseña inicial'), valores.repetida);
    await userEvent.click(screen.getByRole('button', { name: 'Crear usuario' }));
  }

  test('valida los campos antes de enviar', async () => {
    montar('/administracion/usuarios/nuevo');
    await llenar({ usuario: 'a b', nombre: 'x', repetida: 'otra frase distinta' });
    const errores = await screen.findByRole('alert');
    expect(errores).toHaveTextContent('El nombre de usuario debe tener de 3 a 50 caracteres');
    expect(errores).toHaveTextContent('El nombre completo debe tener de 3 a 150 caracteres');
    expect(errores).toHaveTextContent('Las contraseñas no coinciden');
    expect(espias.crear).not.toHaveBeenCalled();
  });

  test('crea el usuario con el rol y el área elegidos, y abre su ficha', async () => {
    espias.crear.mockResolvedValue({ datos: OPERADOR, etag: '"1"' });
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"1"' });
    montar('/administracion/usuarios/nuevo');
    await llenar();
    await waitFor(() =>
      expect(espias.crear).toHaveBeenCalledWith({
        nombreUsuario: 'm.quispe',
        nombreCompleto: 'María Quispe',
        rol: 'OPERADOR_MESA_PARTES',
        areaId: AREA_MESA.id,
        contrasenaInicial: 'una frase inicial bastante larga',
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Usuario operador1' })).toBeInTheDocument();
  });

  test('muestra el rechazo del servidor (nombre repetido, contraseña débil)', async () => {
    espias.crear.mockRejectedValueOnce(
      new ErrorApi(409, {
        status: 409,
        codigo: 'NOMBRE_DUPLICADO',
        detail: 'Ya existe un usuario con ese nombre de usuario.',
      }),
    );
    montar('/administracion/usuarios/nuevo');
    await llenar();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe un usuario con ese nombre de usuario.',
    );

    espias.crear.mockRejectedValueOnce(
      new ErrorApi(422, {
        status: 422,
        codigo: 'CONTRASENA_RECHAZADA',
        motivos: ['BLOQUEADA'],
        minimo: 15,
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Crear usuario' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Es una contraseña común o contiene un término del instituto.',
    );
  });
});

describe('Ficha del usuario', () => {
  test('guarda el nombre con la versión leída (If-Match)', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.editar.mockResolvedValue({
      datos: { ...OPERADOR, nombreCompleto: 'Operador Primero', version: 4 },
      etag: '"4"',
    });
    montar(`/administracion/usuarios/${OPERADOR.id}`);

    const nombre = await screen.findByLabelText('Nombre completo');
    await userEvent.clear(nombre);
    await userEvent.type(nombre, 'Operador Primero');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() =>
      expect(espias.editar).toHaveBeenCalledWith(OPERADOR.id, '"3"', {
        nombreCompleto: 'Operador Primero',
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Cambios guardados.');
  });

  test('ante un 412 avisa que otro administrador modificó el registro y permite recargar', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.editar.mockRejectedValue(
      new ErrorApi(412, {
        status: 412,
        codigo: 'REGISTRO_MODIFICADO',
        detail: 'Otro administrador modificó este registro. Vuelva a cargarlo.',
      }),
    );
    montar(`/administracion/usuarios/${OPERADOR.id}`);
    await userEvent.type(await screen.findByLabelText('Nombre completo'), ' Bis');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Otro administrador modificó este registro');
    espias.obtener.mockResolvedValue({
      datos: { ...OPERADOR, nombreCompleto: 'Cambiado por Otro', version: 4 },
      etag: '"4"',
    });
    await userEvent.click(within(aviso).getByRole('button', { name: 'Recargar' }));
    expect(await screen.findByDisplayValue('Cambiado por Otro')).toBeInTheDocument();
  });

  test('cambia el rol y el área', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.cambiarAsignacion.mockResolvedValue({
      datos: {
        ...OPERADOR,
        rol: 'USUARIO_AREA',
        area: { id: AREA_TI.id, nombre: AREA_TI.nombre },
        version: 4,
      },
      etag: '"4"',
    });
    montar(`/administracion/usuarios/${OPERADOR.id}`);
    await screen.findByRole('option', { name: AREA_TI.nombre });
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'USUARIO_AREA');
    await userEvent.selectOptions(screen.getByLabelText('Área'), AREA_TI.id);
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar asignación' }));
    await waitFor(() =>
      expect(espias.cambiarAsignacion).toHaveBeenCalledWith(OPERADOR.id, '"3"', {
        rol: 'USUARIO_AREA',
        areaId: AREA_TI.id,
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'La nueva asignación rige desde ahora.',
    );
  });

  test('desactivar pide confirmación', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.cambiarEstado.mockResolvedValue({
      datos: { ...OPERADOR, estado: 'DESACTIVADO', version: 4 },
      etag: '"4"',
    });
    montar(`/administracion/usuarios/${OPERADOR.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar usuario' }));
    expect(espias.cambiarEstado).not.toHaveBeenCalled();
    const dialogo = screen.getByRole('alertdialog');
    expect(dialogo).toHaveTextContent('Sus sesiones abiertas se cerrarán');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() =>
      expect(espias.cambiarEstado).toHaveBeenCalledWith(OPERADOR.id, '"3"', 'DESACTIVADO'),
    );
    expect(await screen.findByRole('button', { name: 'Activar usuario' })).toBeInTheDocument();
  });

  test('cancelar la confirmación no cambia nada', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    montar(`/administracion/usuarios/${OPERADOR.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar usuario' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(espias.cambiarEstado).not.toHaveBeenCalled();
  });

  test('un 409 por el último administrador se muestra con el mensaje del servidor', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.cambiarEstado.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'ULTIMO_ADMINISTRADOR',
        detail: 'No se puede dejar al sistema sin un Administrador del sistema activo.',
      }),
    );
    montar(`/administracion/usuarios/${OPERADOR.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar usuario' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede dejar al sistema sin un Administrador del sistema activo.',
    );
  });
});

describe('Ficha del usuario: lo editado no se pisa (T184)', () => {
  const ruta = `/administracion/usuarios/${OPERADOR.id}`;
  const guardado = (extra: Partial<Usuario>) => ({
    datos: { ...OPERADOR, version: 4, ...extra },
    etag: '"4"',
  });

  test('guardar el nombre no descarta el rol ni el área que se cambiaron sin guardar', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.editar.mockResolvedValue(guardado({ nombreCompleto: 'Operador Primero' }));
    montar(ruta);
    await screen.findByRole('option', { name: AREA_TI.nombre });
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'USUARIO_AREA');
    await userEvent.selectOptions(screen.getByLabelText('Área'), AREA_TI.id);
    const nombre = screen.getByLabelText('Nombre completo');
    await userEvent.clear(nombre);
    await userEvent.type(nombre, 'Operador Primero');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Cambios guardados.');
    expect(screen.getByLabelText('Rol')).toHaveValue('USUARIO_AREA');
    expect(screen.getByLabelText('Área')).toHaveValue(AREA_TI.id);
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Operador Primero');
  });

  test('cambiar la asignación no descarta el nombre que se editó sin guardar', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.cambiarAsignacion.mockResolvedValue(
      guardado({ rol: 'USUARIO_AREA', area: { id: AREA_TI.id, nombre: AREA_TI.nombre } }),
    );
    montar(ruta);
    await screen.findByRole('option', { name: AREA_TI.nombre });
    await userEvent.type(screen.getByLabelText('Nombre completo'), ' en edición');
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'USUARIO_AREA');
    await userEvent.selectOptions(screen.getByLabelText('Área'), AREA_TI.id);
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar asignación' }));

    expect(await screen.findByRole('status')).toHaveTextContent('rige desde ahora');
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Operador Uno en edición');
    expect(screen.getByLabelText('Rol')).toHaveValue('USUARIO_AREA');
  });

  test('desactivar al usuario no descarta lo que se editó sin guardar', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.cambiarEstado.mockResolvedValue(guardado({ estado: 'DESACTIVADO' }));
    montar(ruta);
    await userEvent.type(await screen.findByLabelText('Nombre completo'), ' en edición');
    await userEvent.click(screen.getByRole('button', { name: 'Desactivar usuario' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmar' }),
    );

    expect(await screen.findByRole('status')).toHaveTextContent('Usuario desactivado.');
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Operador Uno en edición');
  });

  test('lo guardado sí se refleja tal como lo devolvió el servidor', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    // El servidor normaliza los espacios sobrantes.
    espias.editar.mockResolvedValue(guardado({ nombreCompleto: 'Operador Primero' }));
    montar(ruta);
    const nombre = await screen.findByLabelText('Nombre completo');
    await userEvent.clear(nombre);
    await userEvent.type(nombre, '  Operador   Primero  ');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await screen.findByRole('status');
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Operador Primero');
  });

  test('"Recargar" tras un 412 sí reemplaza todo lo editado por lo del servidor', async () => {
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.editar.mockRejectedValue(
      new ErrorApi(412, {
        status: 412,
        codigo: 'REGISTRO_MODIFICADO',
        detail: 'Otro administrador.',
      }),
    );
    montar(ruta);
    await screen.findByRole('option', { name: AREA_TI.nombre });
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'USUARIO_AREA');
    await userEvent.type(screen.getByLabelText('Nombre completo'), ' Bis');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    const aviso = await screen.findByRole('alert');

    espias.obtener.mockResolvedValue({
      datos: { ...OPERADOR, nombreCompleto: 'Cambiado por Otro', version: 4 },
      etag: '"4"',
    });
    await userEvent.click(within(aviso).getByRole('button', { name: 'Recargar' }));
    expect(await screen.findByDisplayValue('Cambiado por Otro')).toBeInTheDocument();
    expect(screen.getByLabelText('Rol')).toHaveValue('OPERADOR_MESA_PARTES');
  });
});

describe('Historial de asignaciones', () => {
  test('muestra cada asignación con su periodo y quién la registró', async () => {
    const historial: Asignacion[] = [
      {
        rol: 'USUARIO_AREA',
        area: { id: AREA_TI.id, nombre: AREA_TI.nombre },
        vigenteDesde: '2026-12-01T15:00:00.000Z',
        vigenteHasta: null,
        registradaPor: 'admin.ti',
      },
      {
        rol: 'OPERADOR_MESA_PARTES',
        area: { id: AREA_MESA.id, nombre: AREA_MESA.nombre },
        vigenteDesde: '2026-11-02T13:00:00.000Z',
        vigenteHasta: '2026-12-01T15:00:00.000Z',
        registradaPor: null,
      },
    ];
    espias.obtener.mockResolvedValue({ datos: OPERADOR, etag: '"3"' });
    espias.asignaciones.mockResolvedValue(historial);
    montar(`/administracion/usuarios/${OPERADOR.id}/asignaciones`);

    const tabla = await screen.findByRole('table', { name: 'Historial de asignaciones' });
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(filas[1]).toHaveTextContent('Usuario de área');
    expect(filas[1]).toHaveTextContent('Tecnologías de la Información');
    expect(filas[1]).toHaveTextContent('Vigente');
    expect(filas[1]).toHaveTextContent('admin.ti');
    expect(filas[2]).toHaveTextContent('Operador de Mesa de Partes');
    expect(filas[2]).toHaveTextContent('01/12/2026');
    expect(filas[2]).toHaveTextContent('Sistema');
  });
});
