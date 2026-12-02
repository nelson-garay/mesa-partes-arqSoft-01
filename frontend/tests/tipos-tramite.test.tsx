// T117 — Componentes del catálogo: formulario con requisitos opcionales y costo "gratuito"; lista
// de versiones con su vigencia y consulta de las condiciones vigentes en una fecha (FR-021 a
// FR-025, H5-E1 a H5-E3).
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { apiAreas, type Area } from '../src/api/areas';
import type { SesionActual } from '../src/api/sesion';
import { apiTiposTramite, type Condiciones, type TipoTramite } from '../src/api/tipos-tramite';
import FormularioTipo from '../src/paginas/tipos-tramite/Formulario';
import ListaTipos from '../src/paginas/tipos-tramite/Lista';
import Versiones from '../src/paginas/tipos-tramite/Versiones';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const MESA: Area = {
  id: '0193a5c2-0000-7000-8000-0000000000a2',
  nombre: 'Mesa de Partes',
  estado: 'ACTIVA',
  version: 1,
};
const SECRETARIA: Area = {
  ...MESA,
  id: '0193a5c2-0000-7000-8000-0000000000a4',
  nombre: 'Secretaría',
};

const V1: Condiciones = {
  id: '0193a5c2-0000-7000-c000-000000000001',
  numeroVersion: 1,
  requisitos: [],
  costo: '0.00',
  gratuito: true,
  plazoDiasHabiles: 3,
  areaDestino: { id: MESA.id, nombre: MESA.nombre },
  vigenteDesde: '2026-11-02T13:00:00.000Z',
  vigenteHasta: '2026-12-01T15:00:00.000Z',
};
const V2: Condiciones = {
  ...V1,
  id: '0193a5c2-0000-7000-c000-000000000002',
  numeroVersion: 2,
  requisitos: ['Solicitud simple'],
  costo: '15.50',
  gratuito: false,
  vigenteDesde: '2026-12-01T15:00:00.000Z',
  vigenteHasta: null,
};
const TIPO: TipoTramite = {
  id: '0193a5c2-0000-7000-d000-000000000001',
  nombre: 'Constancia de Estudios',
  estado: 'ACTIVO',
  version: 1,
  condicionVigente: V1,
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
          <Route path="/administracion/tipos-tramite" element={<ListaTipos />} />
          <Route path="/administracion/tipos-tramite/nuevo" element={<FormularioTipo />} />
          <Route path="/administracion/tipos-tramite/:id" element={<FormularioTipo />} />
          <Route path="/administracion/tipos-tramite/:id/versiones" element={<Versiones />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

const espias = {
  areas: jest.spyOn(apiAreas, 'listar'),
  listar: jest.spyOn(apiTiposTramite, 'listar'),
  obtener: jest.spyOn(apiTiposTramite, 'obtener'),
  crear: jest.spyOn(apiTiposTramite, 'crear'),
  cambiarCondiciones: jest.spyOn(apiTiposTramite, 'cambiarCondiciones'),
  versiones: jest.spyOn(apiTiposTramite, 'versiones'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.areas.mockResolvedValue([MESA, SECRETARIA]);
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

async function llenarBasico(plazo = '3') {
  await screen.findByRole('option', { name: MESA.nombre });
  await userEvent.type(
    screen.getByLabelText('Nombre del tipo de trámite'),
    'Constancia de Estudios',
  );
  await userEvent.clear(screen.getByLabelText('Plazo en días hábiles'));
  if (plazo) await userEvent.type(screen.getByLabelText('Plazo en días hábiles'), plazo);
  await userEvent.selectOptions(screen.getByLabelText('Área destino'), MESA.id);
}

describe('Formulario de registro', () => {
  test('gratuito y sin requisitos: envía costo 0.00 y una lista vacía (H5-E1)', async () => {
    espias.crear.mockResolvedValue({ datos: TIPO, etag: '"1"' });
    espias.obtener.mockResolvedValue({ datos: TIPO, etag: '"1"' });
    montar('/administracion/tipos-tramite/nuevo');
    await llenarBasico();
    await userEvent.click(screen.getByLabelText('Gratuito'));
    expect(screen.getByLabelText('Costo en soles')).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Registrar tipo de trámite' }));

    await waitFor(() =>
      expect(espias.crear).toHaveBeenCalledWith({
        nombre: 'Constancia de Estudios',
        requisitos: [],
        costo: '0.00',
        plazoDiasHabiles: 3,
        areaDestinoId: MESA.id,
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Tipo de trámite Constancia de Estudios' }),
    ).toBeInTheDocument();
  });

  test('los requisitos son opcionales: se agregan y se quitan', async () => {
    espias.crear.mockResolvedValue({ datos: TIPO, etag: '"1"' });
    espias.obtener.mockResolvedValue({ datos: TIPO, etag: '"1"' });
    montar('/administracion/tipos-tramite/nuevo');
    await llenarBasico();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar requisito' }));
    await userEvent.type(screen.getByLabelText('Requisito 1'), 'Solicitud simple');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar requisito' }));
    await userEvent.type(screen.getByLabelText('Requisito 2'), 'Copia de DNI');
    await userEvent.click(screen.getByRole('button', { name: 'Quitar el requisito 1' }));
    expect(screen.getByLabelText('Requisito 1')).toHaveValue('Copia de DNI');
    await userEvent.type(screen.getByLabelText('Costo en soles'), '12.5');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar tipo de trámite' }));
    await waitFor(() =>
      expect(espias.crear).toHaveBeenCalledWith(
        expect.objectContaining({ requisitos: ['Copia de DNI'], costo: '12.50' }),
      ),
    );
  });

  test('indica qué falta: costo negativo, plazo 0 y área destino (H5-E2)', async () => {
    montar('/administracion/tipos-tramite/nuevo');
    await screen.findByRole('option', { name: MESA.nombre });
    await userEvent.type(screen.getByLabelText('Nombre del tipo de trámite'), 'Trámite Incompleto');
    await userEvent.type(screen.getByLabelText('Costo en soles'), '-5');
    await userEvent.clear(screen.getByLabelText('Plazo en días hábiles'));
    await userEvent.type(screen.getByLabelText('Plazo en días hábiles'), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar tipo de trámite' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('El costo debe ser un monto en soles mayor o igual a cero');
    expect(alerta).toHaveTextContent('El plazo debe ser un número entero de días hábiles');
    expect(alerta).toHaveTextContent('Elija el área destino.');
    expect(espias.crear).not.toHaveBeenCalled();
  });
});

describe('Ficha del tipo de trámite', () => {
  test('registrar nuevas condiciones envía la versión leída y anuncia la nueva versión', async () => {
    espias.obtener.mockResolvedValue({ datos: TIPO, etag: '"1"' });
    espias.cambiarCondiciones.mockResolvedValue({
      datos: { ...TIPO, version: 2, condicionVigente: V2 },
      etag: '"2"',
    });
    montar(`/administracion/tipos-tramite/${TIPO.id}`);
    await screen.findByRole('heading', { name: 'Tipo de trámite Constancia de Estudios' });
    expect(screen.getByLabelText('Gratuito')).toBeChecked();
    await userEvent.click(screen.getByLabelText('Gratuito'));
    await userEvent.type(screen.getByLabelText('Costo en soles'), '15.50');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar nuevas condiciones' }));
    await waitFor(() =>
      expect(espias.cambiarCondiciones).toHaveBeenCalledWith(TIPO.id, '"1"', {
        requisitos: [],
        costo: '15.50',
        plazoDiasHabiles: 3,
        areaDestinoId: MESA.id,
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Las nuevas condiciones rigen desde ahora (versión 2).',
    );
  });
});

describe('Versiones de las condiciones', () => {
  test('muestra cada versión con su vigencia y consulta la vigente en una fecha (H5-E3)', async () => {
    espias.obtener.mockResolvedValue({ datos: { ...TIPO, condicionVigente: V2 }, etag: '"2"' });
    espias.versiones.mockResolvedValueOnce([V2, V1]);
    montar(`/administracion/tipos-tramite/${TIPO.id}/versiones`);

    const tabla = await screen.findByRole('table', { name: 'Versiones de las condiciones' });
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(filas[1]).toHaveTextContent('2');
    expect(filas[1]).toHaveTextContent('S/ 15.50');
    expect(filas[1]).toHaveTextContent('Solicitud simple');
    expect(filas[1]).toHaveTextContent('Vigente');
    expect(filas[2]).toHaveTextContent('Gratuito');
    expect(filas[2]).toHaveTextContent('Sin requisitos');
    expect(filas[2]).toHaveTextContent('01/12/2026');

    espias.versiones.mockResolvedValueOnce([V1]);
    await userEvent.type(screen.getByLabelText('Fecha y hora'), '2026-11-20T09:30');
    await userEvent.click(screen.getByRole('button', { name: 'Consultar' }));
    await waitFor(() => expect(espias.versiones).toHaveBeenCalledTimes(2));
    const [, fecha] = espias.versiones.mock.calls[1]!;
    expect(new Date(fecha!).getTime()).toBe(new Date('2026-11-20T09:30').getTime());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'En esa fecha regía la versión 1: gratuito, sin requisitos, 3 días hábiles, Mesa de Partes.',
    );
  });

  test('si no había condiciones en esa fecha, lo dice', async () => {
    espias.obtener.mockResolvedValue({ datos: TIPO, etag: '"1"' });
    espias.versiones.mockResolvedValueOnce([V1]).mockResolvedValueOnce([]);
    montar(`/administracion/tipos-tramite/${TIPO.id}/versiones`);
    await screen.findByRole('table', { name: 'Versiones de las condiciones' });
    await userEvent.type(screen.getByLabelText('Fecha y hora'), '2020-01-01T08:00');
    await userEvent.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'No había condiciones vigentes en esa fecha.',
    );
  });
});

describe('Lista de tipos de trámite', () => {
  test('toma el filtro de área destino de la dirección (enlace del aviso de área en uso)', async () => {
    espias.listar.mockResolvedValue([{ ...TIPO, condicionVigente: V2 }]);
    montar(`/administracion/tipos-tramite?areaDestinoId=${MESA.id}`);
    const tabla = await screen.findByRole('table', { name: 'Tipos de trámite' });
    expect(espias.listar).toHaveBeenCalledWith({ areaDestinoId: MESA.id });
    const fila = within(tabla).getAllByRole('row')[1]!;
    expect(fila).toHaveTextContent('Constancia de Estudios');
    expect(fila).toHaveTextContent('S/ 15.50');
    expect(fila).toHaveTextContent('Mesa de Partes');
    expect(fila).toHaveTextContent('Activo');

    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'DESACTIVADO');
    await waitFor(() =>
      expect(espias.listar).toHaveBeenLastCalledWith({
        areaDestinoId: MESA.id,
        estado: 'DESACTIVADO',
      }),
    );
  });
});
