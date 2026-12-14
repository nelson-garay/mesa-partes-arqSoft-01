// T036 — Detalle de la derivación con respuestas (005, historia 1; FR-007, FR-008): se listan las
// respuestas con el estado de su aviso y «Responder» solo se ofrece si la preparación lo permite.
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { apiDerivacion, type DerivacionVista, type DetalleParaArea } from '../src/api/derivacion';
import { apiRespuestas, type RespuestaDelArea } from '../src/api/respuestas';
import type { SesionActual } from '../src/api/sesion';
import DetalleDerivacion from '../src/paginas/derivacion/DetalleDerivacion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';
const EXP = '0193a5c2-0000-7000-8000-0000000000e1';

const derivacion: DerivacionVista = {
  id: D1,
  operacionId: '0193a5c2-0000-7000-8000-0000000000c0',
  expedienteId: EXP,
  expedienteCodigo: 'EXP-2026-000001',
  areaOrigen: { id: MESA, nombre: 'Mesa de Partes' },
  areaDestino: { id: SECRETARIA, nombre: 'Secretaría Académica' },
  responsable: { nombreUsuario: 'operador.uno', rol: 'OPERADOR_MESA_PARTES' },
  creadaEn: '2026-03-02T15:00:00.000Z',
  indicaciones: 'Emitir la constancia.',
  finalidad: 'ATENCION',
  esDevolucion: false,
  devuelveId: null,
  derivaDesdeId: null,
  estado: 'RECIBIDA',
  recibida: { en: '2026-03-03T14:00:00.000Z', por: 'x' },
  cerrada: null,
  documento: null,
};

const expediente = {
  expedienteId: EXP,
  codigo: 'EXP-2026-000001',
  canal: 'VIRTUAL',
  recibidoEn: '2026-03-02T15:00:00.000Z',
  fechaPresentacion: '2026-03-02',
  tipoTramite: 'Constancia de estudios',
  condiciones: null,
  claseDocumento: null,
  asunto: null,
  administrado: {
    tipoDocumento: 'DNI',
    numeroDocumento: '12345678',
    nombres: 'Ana',
    apellidos: 'Q',
  },
  documentos: [],
  derivacionesVigentes: [derivacion],
} as DetalleParaArea;

const respuesta: RespuestaDelArea = {
  id: '0193a5c2-0000-7000-8000-0000000000f2',
  expedienteId: EXP,
  corrigeId: null,
  area: 'Secretaría Académica',
  responsable: 'persona.uno',
  registradaEn: '2026-03-04T15:00:00.000Z',
  texto: 'Su constancia está lista.',
  documentos: [
    { id: 'd1', nombre: 'constancia.pdf', tipoMime: 'application/pdf', tamanoBytes: 10 },
  ],
  aviso: { estado: 'ENVIADO' },
};

const sesion: ValorSesion = {
  estado: 'autenticado',
  sesion: {
    usuario: {
      id: '0193a5c2-0000-7000-8000-0000000000ff',
      nombreUsuario: 'persona.uno',
      nombreCompleto: 'Persona Uno',
      rol: 'USUARIO_AREA',
      area: { id: SECRETARIA, nombre: 'Secretaría Académica' },
    },
    debeCambiarContrasena: false,
  } as SesionActual,
  iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
  cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
  recargar: jest.fn<ValorSesion['recargar']>(),
};

const espias = {
  derivacion: jest.spyOn(apiDerivacion, 'derivacion'),
  expediente: jest.spyOn(apiDerivacion, 'expediente'),
  recorrido: jest.spyOn(apiDerivacion, 'recorrido'),
  preparacionDerivar: jest.spyOn(apiDerivacion, 'preparacion'),
  listar: jest.spyOn(apiRespuestas, 'listar'),
  preparacion: jest.spyOn(apiRespuestas, 'preparacion'),
};

beforeEach(() => {
  for (const e of Object.values(espias)) e.mockReset();
  espias.derivacion.mockResolvedValue(derivacion);
  espias.expediente.mockResolvedValue(expediente);
  espias.recorrido.mockResolvedValue({
    codigo: 'EXP-2026-000001',
    completo: true,
    derivaciones: [],
  });
  espias.preparacionDerivar.mockRejectedValue(new Error('sin preparación'));
  espias.listar.mockResolvedValue([respuesta]);
  espias.preparacion.mockResolvedValue({ puedeResponder: true, tieneCorreo: true });
});
afterAll(() => {
  for (const e of Object.values(espias)) e.mockRestore();
});

const montar = () =>
  render(
    <ContextoSesion.Provider value={sesion}>
      <MemoryRouter initialEntries={[`/derivacion/derivaciones/${D1}`]}>
        <Routes>
          <Route path="/derivacion/derivaciones/:id" element={<DetalleDerivacion />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );

describe('DetalleDerivacion: respuestas', () => {
  test('lista las respuestas con el estado del aviso', async () => {
    montar();
    expect(await screen.findByText('Su constancia está lista.')).toBeInTheDocument();
    expect(screen.getByText(/Aviso al administrado: enviado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descargar constancia.pdf' })).toBeInTheDocument();
  });

  // Defecto: el frontend leía r.area.nombre y r.responsable.nombreUsuario, pero el backend y el
  // contrato envían ambos como cadenas, y la línea salía «· ·».
  test('muestra el área y el responsable de cada respuesta (cadenas, forma real del backend)', async () => {
    montar();
    const region = await screen.findByRole('region', { name: 'Respuestas' });
    expect(region).toHaveTextContent('Secretaría Académica');
    expect(region).toHaveTextContent('persona.uno');
    expect(region).not.toHaveTextContent('undefined');
  });

  test('ofrece «Corregir» solo en las respuestas de su propia área (comparación por nombre)', async () => {
    espias.listar.mockResolvedValue([
      respuesta,
      {
        ...respuesta,
        id: '0193a5c2-0000-7000-8000-0000000000f3',
        area: 'Mesa de Partes',
        responsable: 'operador.uno',
        texto: 'Respuesta de otra área.',
      },
    ]);
    montar();
    await screen.findByText('Respuesta de otra área.');
    await waitFor(() => expect(espias.preparacion).toHaveBeenCalled());
    expect(await screen.findAllByRole('button', { name: 'Corregir' })).toHaveLength(1);
    const propia = screen.getByText('Su constancia está lista.').closest('li')!;
    expect(within(propia).getByRole('button', { name: 'Corregir' })).toBeInTheDocument();
  });

  test('ofrece «Responder» si la preparación lo permite y abre el diálogo', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Responder' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Responder EXP-2026-000001');
  });

  test('no ofrece «Responder» si no puede (p. ej. solo conocimiento o archivado)', async () => {
    espias.preparacion.mockResolvedValue({
      puedeResponder: false,
      motivoNoPuede: 'SOLO_CONOCIMIENTO',
    });
    montar();
    await screen.findByText('Su constancia está lista.');
    await waitFor(() => expect(espias.preparacion).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Responder' })).not.toBeInTheDocument();
  });
});
