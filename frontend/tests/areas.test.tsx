// T105 — Páginas de áreas: lista, formulario y aviso de área en uso con las cantidades recibidas
// y enlaces al listado de usuarios filtrado por el área y al de tipos de trámite filtrado por
// área destino (FR-017 a FR-020, H4-E1 a H4-E4).
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { apiAreas, type Area } from '../src/api/areas';
import { ErrorApi } from '../src/api/cliente';
import type { SesionActual } from '../src/api/sesion';
import FormularioArea from '../src/paginas/areas/Formulario';
import ListaAreas from '../src/paginas/areas/Lista';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const MESA: Area = {
  id: '0193a5c2-0000-7000-8000-0000000000a2',
  nombre: 'Mesa de Partes',
  estado: 'ACTIVA',
  version: 3,
};
const ARCHIVO: Area = {
  id: '0193a5c2-0000-7000-8000-0000000000a3',
  nombre: 'Archivo Central',
  estado: 'DESACTIVADA',
  version: 2,
};

const sesion: SesionActual = {
  usuario: {
    id: '0193a5c2-0000-7000-8000-0000000000ff',
    nombreUsuario: 'admin.ti',
    nombreCompleto: 'Administración TI',
    rol: 'ADMINISTRADOR_SISTEMA',
    area: { id: MESA.id, nombre: MESA.nombre },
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
          <Route path="/administracion/areas" element={<ListaAreas />} />
          <Route path="/administracion/areas/nueva" element={<FormularioArea />} />
          <Route path="/administracion/areas/:id" element={<FormularioArea />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

const espias = {
  listar: jest.spyOn(apiAreas, 'listar'),
  obtener: jest.spyOn(apiAreas, 'obtener'),
  crear: jest.spyOn(apiAreas, 'crear'),
  editar: jest.spyOn(apiAreas, 'editar'),
  cambiarEstado: jest.spyOn(apiAreas, 'cambiarEstado'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

describe('Lista de áreas', () => {
  test('muestra las áreas con su estado y filtra por estado', async () => {
    espias.listar.mockResolvedValue([ARCHIVO, MESA]);
    montar('/administracion/areas');

    const tabla = await screen.findByRole('table', { name: 'Áreas' });
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(filas[1]).toHaveTextContent('Archivo Central');
    expect(filas[1]).toHaveTextContent('Desactivada');
    expect(filas[2]).toHaveTextContent('Activa');
    expect(within(filas[2]!).getByRole('link', { name: 'Mesa de Partes' })).toHaveAttribute(
      'href',
      `/administracion/areas/${MESA.id}`,
    );
    expect(espias.listar).toHaveBeenCalledWith(undefined);

    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'ACTIVA');
    await waitFor(() => expect(espias.listar).toHaveBeenLastCalledWith('ACTIVA'));
    expect(screen.getByRole('link', { name: 'Nueva área' })).toHaveAttribute(
      'href',
      '/administracion/areas/nueva',
    );
  });
});

describe('Registro de un área', () => {
  test('valida la longitud del nombre antes de enviar', async () => {
    montar('/administracion/areas/nueva');
    await userEvent.type(screen.getByLabelText('Nombre del área'), ' ab ');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar área' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El nombre del área debe tener de 3 a 120 caracteres.',
    );
    expect(espias.crear).not.toHaveBeenCalled();
  });

  test('registra el área y abre su ficha; un nombre repetido muestra el rechazo', async () => {
    espias.crear.mockRejectedValueOnce(
      new ErrorApi(409, {
        status: 409,
        codigo: 'NOMBRE_DUPLICADO',
        detail: 'Ya existe un área con ese nombre.',
      }),
    );
    montar('/administracion/areas/nueva');
    await userEvent.type(screen.getByLabelText('Nombre del área'), ' mesa de partes ');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar área' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe un área con ese nombre.');
    expect(espias.crear).toHaveBeenCalledWith('mesa de partes');

    espias.crear.mockResolvedValueOnce({ datos: MESA, etag: '"1"' });
    espias.obtener.mockResolvedValue({ datos: MESA, etag: '"3"' });
    await userEvent.click(screen.getByRole('button', { name: 'Registrar área' }));
    expect(await screen.findByRole('heading', { name: 'Área Mesa de Partes' })).toBeInTheDocument();
  });
});

describe('Ficha del área', () => {
  test('edita el nombre con la versión leída (If-Match)', async () => {
    espias.obtener.mockResolvedValue({ datos: MESA, etag: '"3"' });
    espias.editar.mockResolvedValue({
      datos: { ...MESA, nombre: 'Mesa de Partes Central', version: 4 },
      etag: '"4"',
    });
    montar(`/administracion/areas/${MESA.id}`);
    const nombre = await screen.findByLabelText('Nombre del área');
    await userEvent.clear(nombre);
    await userEvent.type(nombre, 'Mesa de Partes Central');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() =>
      expect(espias.editar).toHaveBeenCalledWith(MESA.id, '"3"', 'Mesa de Partes Central'),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Cambios guardados.');
    expect(
      screen.getByRole('heading', { name: 'Área Mesa de Partes Central' }),
    ).toBeInTheDocument();
  });

  test('ante un 412 avisa que otro administrador la modificó', async () => {
    espias.obtener.mockResolvedValue({ datos: MESA, etag: '"3"' });
    espias.editar.mockRejectedValue(
      new ErrorApi(412, { status: 412, codigo: 'REGISTRO_MODIFICADO', detail: 'x' }),
    );
    montar(`/administracion/areas/${MESA.id}`);
    await userEvent.type(await screen.findByLabelText('Nombre del área'), ' Bis');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('Otro administrador modificó este registro');
    expect(within(aviso).getByRole('button', { name: 'Recargar' })).toBeInTheDocument();
  });

  test('desactivar pide confirmación y, sin uso, la desactiva', async () => {
    espias.obtener.mockResolvedValue({ datos: MESA, etag: '"3"' });
    espias.cambiarEstado.mockResolvedValue({
      datos: { ...MESA, estado: 'DESACTIVADA', version: 4 },
      etag: '"4"',
    });
    montar(`/administracion/areas/${MESA.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar área' }));
    const dialogo = screen.getByRole('alertdialog');
    expect(dialogo).toHaveTextContent('Ya no se ofrecerá para asignar usuarios');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() =>
      expect(espias.cambiarEstado).toHaveBeenCalledWith(MESA.id, '"3"', 'DESACTIVADA'),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Área desactivada.');
    expect(screen.getByRole('button', { name: 'Activar área' })).toBeInTheDocument();
  });

  test('en uso: muestra las cantidades, sin nombres, y enlaces a los listados filtrados (FR-020)', async () => {
    espias.obtener.mockResolvedValue({ datos: MESA, etag: '"3"' });
    espias.cambiarEstado.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'AREA_EN_USO',
        detail: 'El área está en uso.',
        detalle: { usuariosActivos: 2, tiposTramiteActivos: 1 },
      }),
    );
    montar(`/administracion/areas/${MESA.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar área' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('No se puede desactivar el área porque está en uso');
    expect(aviso).toHaveTextContent('2 usuarios activos');
    expect(aviso).toHaveTextContent('1 tipo de trámite activo');
    expect(
      within(aviso).getByRole('link', { name: 'Ver los usuarios activos de esta área' }),
    ).toHaveAttribute('href', `/administracion/usuarios?areaId=${MESA.id}&estado=ACTIVO`);
    expect(
      within(aviso).getByRole('link', {
        name: 'Ver los tipos de trámite con esta área de destino',
      }),
    ).toHaveAttribute('href', `/administracion/tipos-tramite?areaDestinoId=${MESA.id}`);
    expect(screen.getByRole('button', { name: 'Desactivar área' })).toBeInTheDocument();
  });

  test('en uso solo por usuarios: no ofrece el enlace a los tipos de trámite', async () => {
    espias.obtener.mockResolvedValue({ datos: MESA, etag: '"3"' });
    espias.cambiarEstado.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'AREA_EN_USO',
        detalle: { usuariosActivos: 1, tiposTramiteActivos: 0 },
      }),
    );
    montar(`/administracion/areas/${MESA.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar área' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('1 usuario activo');
    expect(within(aviso).queryByRole('link', { name: /tipos de trámite/ })).not.toBeInTheDocument();
    expect(aviso).not.toHaveTextContent('derivaci');
  });

  test('con derivaciones pendientes: dice cuántas y qué hacer, sin enlace (003, ADR-015)', async () => {
    espias.obtener.mockResolvedValue({ datos: MESA, etag: '"3"' });
    espias.cambiarEstado.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'AREA_EN_USO',
        detalle: { usuariosActivos: 0, tiposTramiteActivos: 0, derivacionesPendientes: 2 },
      }),
    );
    montar(`/administracion/areas/${MESA.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar área' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent('2 derivaciones pendientes de recibir o atender');
    expect(within(aviso).queryAllByRole('link')).toHaveLength(0);
  });
});
