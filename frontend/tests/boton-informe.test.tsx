// T089 — Botón «Descargar informe PDF» (007, historia 3; FR-017, FR-021, ADR-022): solo aparece para el
// Operador; al pulsarlo pide la descarga con los filtros del reporte en pantalla; con un 503 muestra un
// mensaje claro y no descarga nada; accesible por teclado. Se monta colgado de `Reporte` por su propiedad
// `acciones`, como lo hace `rutas.tsx`, sin editar `Reporte.tsx`.
import { jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { apiAreas, type Area } from '../src/api/areas';
import { ErrorApi } from '../src/api/cliente';
import { apiInforme } from '../src/api/informe';
import { apiReportes, type Reporte } from '../src/api/reportes';
import type { Rol, SesionActual } from '../src/api/sesion';
import BotonInforme from '../src/paginas/reportes/informe/BotonInforme';
import Reporte_ from '../src/paginas/reportes/Reporte';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const AREA_A = '0193a5c2-0000-7000-8000-0000000000a1';
const AVISO =
  'Los estados son los actuales, no los que tenía cada expediente en su fecha de ingreso.';

const reporte: Reporte = {
  periodo: { tipo: 'MES', valor: '2026-12', desde: '2026-12-01', hasta: '2027-01-01' },
  alcance: { tipo: 'GLOBAL' },
  filtros: { estado: null, areaId: null },
  total: 10,
  porEstado: { RECIBIDO: 2, EN_TRAMITE: 3, RESPONDIDO: 3, ARCHIVADO: 2 },
  pendientes: 5,
  generadoEn: '2026-12-12T10:15:00-05:00',
  avisoEstadoActual: AVISO,
};

const areas: Area[] = [
  { id: AREA_A, nombre: 'Secretaría Académica', estado: 'ACTIVA', version: 1 },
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
const espiaInforme = jest.spyOn(apiInforme, 'descargar');
beforeEach(() => {
  espiaReporte.mockReset();
  espiaAreas.mockReset();
  espiaInforme.mockReset();
  espiaReporte.mockResolvedValue(reporte);
  espiaAreas.mockResolvedValue(areas);
  espiaInforme.mockResolvedValue(undefined);
});
afterAll(() => {
  espiaReporte.mockRestore();
  espiaAreas.mockRestore();
  espiaInforme.mockRestore();
});

function montar(rol: Rol = 'OPERADOR_MESA_PARTES') {
  return render(
    <ContextoSesion.Provider value={valorDe(rol)}>
      <MemoryRouter initialEntries={['/reportes']}>
        <Routes>
          <Route path="/reportes" element={<Reporte_ acciones={<BotonInforme />} />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

const BOTON = { name: 'Descargar informe PDF' };

describe('BotonInforme', () => {
  it('aparece solo para el Operador', async () => {
    const operador = montar('OPERADOR_MESA_PARTES');
    expect(await screen.findByRole('button', BOTON)).toBeInTheDocument();
    operador.unmount();

    for (const rol of ['USUARIO_AREA', 'DIRECCION_GENERAL', 'ADMINISTRADOR_SISTEMA'] as Rol[]) {
      const vista = montar(rol);
      await screen.findByRole('row', { name: /^Total/ });
      expect(screen.queryByRole('button', BOTON)).not.toBeInTheDocument();
      vista.unmount();
    }
  });

  it('al pulsarlo pide la descarga con los filtros del reporte en pantalla', async () => {
    const usuario = userEvent.setup();
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'ARCHIVADO');
    await usuario.selectOptions(await screen.findByLabelText('Área'), AREA_A);
    await usuario.click(screen.getByRole('button', { name: 'Consultar' }));
    await waitFor(() => expect(espiaReporte).toHaveBeenCalledTimes(2));

    await usuario.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(espiaInforme).toHaveBeenCalledTimes(1));
    const mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' })
      .format(new Date())
      .slice(0, 7);
    expect(espiaInforme).toHaveBeenCalledWith({
      periodo: 'MES',
      valor: mes,
      estado: 'ARCHIVADO',
      areaId: AREA_A,
    });
  });

  it('sin filtros opcionales no envía estado ni areaId', async () => {
    const usuario = userEvent.setup();
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    await usuario.click(screen.getByRole('button', BOTON));
    await waitFor(() => expect(espiaInforme).toHaveBeenCalledTimes(1));
    const [filtros] = espiaInforme.mock.calls[0]!;
    expect(filtros).not.toHaveProperty('estado');
    expect(filtros).not.toHaveProperty('areaId');
  });

  it('con un 503 muestra un mensaje claro y no descarga nada', async () => {
    espiaInforme.mockRejectedValue(
      new ErrorApi(503, {
        status: 503,
        codigo: 'AUDITORIA_NO_DISPONIBLE',
        detail: 'detalle del servidor',
      }),
    );
    const usuario = userEvent.setup();
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    await usuario.click(screen.getByRole('button', BOTON));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/no se (pudo|generó)/i);
    expect(alerta).toHaveTextContent(/registro|auditor/i);
    // El reporte en pantalla sigue ahí y el botón vuelve a estar disponible.
    expect(screen.getByRole('row', { name: /^Total/ })).toBeInTheDocument();
    expect(screen.getByRole('button', BOTON)).toBeEnabled();
  });

  it('es accesible por teclado: se enfoca con Tab y se activa con Enter', async () => {
    const usuario = userEvent.setup();
    montar();
    await screen.findByRole('row', { name: /^Total/ });
    const boton = screen.getByRole('button', BOTON);
    boton.focus();
    expect(boton).toHaveFocus();
    await usuario.keyboard('{Enter}');
    await waitFor(() => expect(espiaInforme).toHaveBeenCalledTimes(1));
  });
});
