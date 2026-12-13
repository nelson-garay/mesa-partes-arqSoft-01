// T038 — Reporte en pantalla (007, historia 1; FR-001, FR-003, FR-005, FR-007, FR-014, FR-016,
// decisión F): total, los cuatro estados y «Pendientes»; el aviso de estado actual siempre; ceros
// y no error si no hay datos; el selector de área solo para el Operador; sin botón de PDF en esta
// fase; el estado elegido se destaca sin ocultar a los demás; el error se muestra; por teclado.
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { apiAreas, type Area } from '../src/api/areas';
import { ErrorApi } from '../src/api/cliente';
import { apiReportes, type Reporte } from '../src/api/reportes';
import type { Rol, SesionActual } from '../src/api/sesion';
import Reporte_ from '../src/paginas/reportes/Reporte';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const AREA_A = '0193a5c2-0000-7000-8000-0000000000a1';
const AREA_B = '0193a5c2-0000-7000-8000-0000000000a2';
const AVISO =
  'Los estados son los actuales de cada expediente, no los que tenía en su fecha de ingreso.';

const reporte = (extra: Partial<Reporte> = {}): Reporte => ({
  periodo: { tipo: 'MES', valor: '2026-12', desde: '2026-12-01', hasta: '2027-01-01' },
  alcance: { tipo: 'GLOBAL' },
  filtros: { estado: null, areaId: null },
  total: 10,
  porEstado: { RECIBIDO: 2, EN_TRAMITE: 3, RESPONDIDO: 3, ARCHIVADO: 2 },
  pendientes: 5,
  generadoEn: '2026-12-12T10:15:00-05:00',
  avisoEstadoActual: AVISO,
  ...extra,
});

const areas: Area[] = [
  { id: AREA_A, nombre: 'Secretaría Académica', estado: 'ACTIVA', version: 1 },
  { id: AREA_B, nombre: 'Dirección General', estado: 'ACTIVA', version: 1 },
];

function valorDe(rol: Rol): ValorSesion {
  const sesion: SesionActual = {
    usuario: {
      id: '0193a5c2-0000-7000-8000-0000000000ff',
      nombreUsuario: 'persona.uno',
      nombreCompleto: 'Persona Uno',
      rol,
      area: { id: AREA_A, nombre: 'Secretaría Académica' },
    },
    debeCambiarContrasena: false,
  };
  return {
    estado: 'autenticado',
    sesion,
    iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
    cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
    recargar: jest.fn<ValorSesion['recargar']>(),
  };
}

const espiaReporte = jest.spyOn(apiReportes, 'expedientes');
const espiaAreas = jest.spyOn(apiAreas, 'listar');
beforeEach(() => {
  espiaReporte.mockReset();
  espiaAreas.mockReset();
  espiaAreas.mockResolvedValue(areas);
});
afterAll(() => {
  espiaReporte.mockRestore();
  espiaAreas.mockRestore();
});

function montar(rol: Rol = 'OPERADOR_MESA_PARTES') {
  return render(
    <ContextoSesion.Provider value={valorDe(rol)}>
      <MemoryRouter initialEntries={['/reportes']}>
        <Routes>
          <Route path="/reportes" element={<Reporte_ />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

const fila = (nombre: string) => screen.getByRole('row', { name: new RegExp(`^${nombre}`) });

describe('Reporte', () => {
  it('muestra el total, los cuatro estados y «Pendientes»', async () => {
    espiaReporte.mockResolvedValue(reporte());
    montar();
    expect(await screen.findByRole('row', { name: /^Total/ })).toHaveTextContent('10');
    expect(fila('Recibido')).toHaveTextContent('2');
    expect(fila('En trámite')).toHaveTextContent('3');
    expect(fila('Respondido')).toHaveTextContent('3');
    expect(fila('Archivado')).toHaveTextContent('2');
    expect(fila('Pendientes')).toHaveTextContent('5');
  });

  it('muestra siempre el aviso de estado actual y la hora de generación (FR-007)', async () => {
    espiaReporte.mockResolvedValue(reporte());
    montar();
    expect(await screen.findByText(AVISO)).toBeInTheDocument();
    expect(screen.getByText(/Generado el/)).toBeInTheDocument();
  });

  it('un periodo sin datos muestra ceros y no un error (FR-014)', async () => {
    espiaReporte.mockResolvedValue(
      reporte({
        total: 0,
        porEstado: { RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 },
        pendientes: 0,
      }),
    );
    montar();
    expect(await screen.findByRole('row', { name: /^Total/ })).toHaveTextContent('0');
    for (const n of ['Recibido', 'En trámite', 'Respondido', 'Archivado', 'Pendientes']) {
      expect(fila(n)).toHaveTextContent('0');
    }
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(AVISO)).toBeInTheDocument();
  });

  it('el selector de área aparece solo para el Operador', async () => {
    espiaReporte.mockResolvedValue(reporte());
    const operador = montar('OPERADOR_MESA_PARTES');
    expect(await screen.findByLabelText('Área')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Secretaría Académica' })).toBeInTheDocument();
    operador.unmount();

    for (const rol of ['USUARIO_AREA', 'DIRECCION_GENERAL', 'ADMINISTRADOR_SISTEMA'] as Rol[]) {
      espiaAreas.mockClear();
      const vista = montar(rol);
      await screen.findByRole('row', { name: /^Total/ });
      expect(screen.queryByLabelText('Área')).not.toBeInTheDocument();
      expect(espiaAreas).not.toHaveBeenCalled();
      vista.unmount();
    }
  });

  it('no envía areaId si no es Operador, y sí lo envía el Operador al elegir un área', async () => {
    espiaReporte.mockResolvedValue(reporte());
    const usuario = userEvent.setup();
    montar('OPERADOR_MESA_PARTES');
    await screen.findByRole('option', { name: 'Dirección General' });
    await usuario.selectOptions(screen.getByLabelText('Área'), AREA_B);
    await usuario.click(screen.getByRole('button', { name: 'Consultar' }));
    await waitFor(() =>
      expect(espiaReporte).toHaveBeenLastCalledWith(expect.objectContaining({ areaId: AREA_B })),
    );
  });

  it('no hay botón de PDF en esta fase, pero deja un lugar para las acciones', async () => {
    espiaReporte.mockResolvedValue(reporte());
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    expect(screen.queryByRole('button', { name: /pdf|informe/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /pdf|informe/i })).not.toBeInTheDocument();
  });

  it('al elegir un estado se siguen mostrando los cuatro y el total, con el elegido destacado (decisión F)', async () => {
    const usuario = userEvent.setup();
    espiaReporte.mockResolvedValueOnce(reporte());
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    espiaReporte.mockResolvedValueOnce(
      reporte({ filtros: { estado: 'EN_TRAMITE', areaId: null } }),
    );
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'EN_TRAMITE');
    await usuario.click(screen.getByRole('button', { name: 'Consultar' }));
    await waitFor(() =>
      expect(espiaReporte).toHaveBeenLastCalledWith(
        expect.objectContaining({ estado: 'EN_TRAMITE' }),
      ),
    );
    await waitFor(() => expect(fila('En trámite')).toHaveAttribute('aria-current', 'true'));
    for (const n of ['Total', 'Recibido', 'Respondido', 'Archivado']) {
      expect(fila(n)).toBeInTheDocument();
    }
    expect(fila('Recibido')).not.toHaveAttribute('aria-current');
    expect(fila('Total')).toHaveTextContent('10');
    expect(fila('Respondido')).toHaveTextContent('3');
  });

  it('un error del servidor se muestra como mensaje y no deja la pantalla en blanco', async () => {
    espiaReporte.mockRejectedValue(
      new ErrorApi(400, { status: 400, codigo: 'ENTRADA_INVALIDA', detail: 'Periodo inválido.' }),
    );
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Periodo inválido.');
    expect(screen.getByRole('heading', { name: 'Reportes' })).toBeInTheDocument();
    expect(screen.getByLabelText('Periodo')).toBeInTheDocument();
  });

  it('valida el año de 2000 a 2100 antes de pedir al servidor', async () => {
    const usuario = userEvent.setup();
    espiaReporte.mockResolvedValue(reporte());
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    espiaReporte.mockClear();
    await usuario.selectOptions(screen.getByLabelText('Periodo'), 'ANIO');
    const valor = screen.getByLabelText('Año');
    await usuario.clear(valor);
    await usuario.type(valor, '1999');
    await usuario.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/2000 y 2100/);
    expect(espiaReporte).not.toHaveBeenCalled();
  });

  it('se maneja por teclado: se elige el periodo y Enter consulta', async () => {
    const usuario = userEvent.setup();
    espiaReporte.mockResolvedValue(reporte());
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    espiaReporte.mockClear();
    screen.getByLabelText('Periodo').focus();
    await usuario.keyboard('{ArrowDown}');
    const periodo = screen.getByLabelText('Periodo') as HTMLSelectElement;
    expect(['DIA', 'MES', 'ANIO']).toContain(periodo.value);
    await usuario.tab();
    await usuario.keyboard('{Enter}');
    await waitFor(() => expect(espiaReporte).toHaveBeenCalledTimes(1));
    expect(within(screen.getByRole('main')).getByRole('table')).toBeInTheDocument();
  });
});
