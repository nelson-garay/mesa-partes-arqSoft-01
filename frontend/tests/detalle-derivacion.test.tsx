// T173 — Detalle de una derivación para el área (003, historia 2; H2-E2, FR-013, research D5): el
// voucher y la constancia "recibido sin voucher" solo aparecen si la API los entrega (área de
// atención); para un área de conocimiento no se muestran. También: datos, descarga y confirmar.
import { jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import { apiDerivacion, type DerivacionVista, type DetalleParaArea } from '../src/api/derivacion';
import type { SesionActual } from '../src/api/sesion';
import DetalleDerivacion from '../src/paginas/derivacion/DetalleDerivacion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';
const EXP = '0193a5c2-0000-7000-8000-0000000000e1';
const OPERACION = '0193a5c2-0000-7000-8000-0000000000c0';
const SOLICITUD = '0193a5c2-0000-7000-8000-0000000000d1';
const VOUCHER = '0193a5c2-0000-7000-8000-0000000000d2';

const derivacion = (extra: Partial<DerivacionVista> = {}): DerivacionVista => ({
  id: D1,
  operacionId: OPERACION,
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
  estado: 'PENDIENTE_RECEPCION',
  recibida: null,
  cerrada: null,
  documento: null,
  ...extra,
});

const documento = (id: string, clase: 'SOLICITUD' | 'VOUCHER', nombre: string) => ({
  id,
  clase,
  nombre,
  tipo: 'application/pdf' as const,
  tamanoBytes: 10,
  huella: 'a'.repeat(64),
  incorporadoEn: '2026-03-02T15:00:00.000Z',
});

const expediente = (extra: Partial<DetalleParaArea> = {}): DetalleParaArea => ({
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
    apellidos: 'Quispe',
  },
  documentos: [documento(SOLICITUD, 'SOLICITUD', 'solicitud.pdf')],
  derivacionesVigentes: [derivacion()],
  ...extra,
});

const sesion: SesionActual = {
  usuario: {
    id: '0193a5c2-0000-7000-8000-0000000000ff',
    nombreUsuario: 'secretaria.uno',
    nombreCompleto: 'Secretaria Uno',
    rol: 'USUARIO_AREA',
    area: { id: SECRETARIA, nombre: 'Secretaría Académica' },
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

const espias = {
  derivacion: jest.spyOn(apiDerivacion, 'derivacion'),
  expediente: jest.spyOn(apiDerivacion, 'expediente'),
  confirmar: jest.spyOn(apiDerivacion, 'confirmarRecepcion'),
  descargar: jest.spyOn(apiDerivacion, 'descargarDocumento'),
  descargarDerivacion: jest.spyOn(apiDerivacion, 'descargarDocumentoDerivacion'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.derivacion.mockResolvedValue(derivacion());
  espias.expediente.mockResolvedValue(expediente());
  URL.createObjectURL = jest.fn(() => 'blob:prueba');
  URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = jest.fn();
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

const montar = () =>
  render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter initialEntries={[`/derivacion/derivaciones/${D1}`]}>
        <Routes>
          <Route path="/derivacion/derivaciones/:id" element={<DetalleDerivacion />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );

test('muestra las indicaciones, los datos del administrado y los documentos, y descarga', async () => {
  espias.descargar.mockResolvedValue(new Blob(['%PDF']));
  montar();
  expect(await screen.findByText('Emitir la constancia.')).toBeInTheDocument();
  expect(await screen.findByText('Ana Quispe')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Descargar solicitud.pdf' }));
  await waitFor(() => expect(espias.descargar).toHaveBeenCalledWith(EXP, SOLICITUD));
});

test('para un área de atención muestra el voucher', async () => {
  espias.expediente.mockResolvedValue(
    expediente({
      sinVoucher: false,
      documentos: [
        documento(SOLICITUD, 'SOLICITUD', 'solicitud.pdf'),
        documento(VOUCHER, 'VOUCHER', 'voucher.pdf'),
      ],
    }),
  );
  montar();
  expect(await screen.findByRole('button', { name: 'Descargar voucher.pdf' })).toBeInTheDocument();
  expect(screen.getByText(/voucher de pago/i)).toBeInTheDocument();
});

test('para un área de atención muestra la constancia "recibido sin voucher"', async () => {
  espias.expediente.mockResolvedValue(expediente({ sinVoucher: true }));
  montar();
  expect(await screen.findByText('Recibido sin voucher')).toBeInTheDocument();
});

test('para un área de conocimiento no muestra el voucher ni la constancia', async () => {
  espias.derivacion.mockResolvedValue(derivacion({ finalidad: 'CONOCIMIENTO' }));
  montar();
  expect(await screen.findByText('Ana Quispe')).toBeInTheDocument();
  expect(screen.queryByText(/voucher/i)).not.toBeInTheDocument();
});

test('confirma la recepción y la muestra recibida', async () => {
  espias.confirmar.mockResolvedValue(
    derivacion({
      estado: 'RECIBIDA',
      recibida: { en: '2026-03-03T14:00:00.000Z', por: 'secretaria.uno' },
    }),
  );
  montar();
  await userEvent.click(await screen.findByRole('button', { name: 'Confirmar recepción' }));
  await waitFor(() => expect(espias.confirmar).toHaveBeenCalledWith(D1));
  expect(await screen.findByText(/recibida por secretaria\.uno/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar recepción' })).not.toBeInTheDocument();
});

test('sin una derivación vigente solo queda el registro de la actuación', async () => {
  espias.derivacion.mockResolvedValue(
    derivacion({
      estado: 'DEVUELTA',
      cerrada: { en: '2026-03-03T14:00:00.000Z', por: 'secretaria.uno', porDerivacionId: D1 },
    }),
  );
  espias.expediente.mockRejectedValue(
    new ErrorApi(403, { status: 403, codigo: 'SIN_DERIVACION_VIGENTE', detail: 'Sin acceso.' }),
  );
  montar();
  expect(await screen.findByText('Emitir la constancia.')).toBeInTheDocument();
  expect(await screen.findByText(/su área ya no tiene este expediente/i)).toBeInTheDocument();
  expect(screen.queryByText('Ana Quispe')).not.toBeInTheDocument();
});

test('el documento de derivación se descarga', async () => {
  espias.derivacion.mockResolvedValue(
    derivacion({ documento: { nombre: 'proveido.pdf', tamanoBytes: 10, huella: 'b'.repeat(64) } }),
  );
  espias.descargarDerivacion.mockResolvedValue(new Blob(['%PDF']));
  montar();
  await userEvent.click(await screen.findByRole('button', { name: 'Descargar proveido.pdf' }));
  await waitFor(() => expect(espias.descargarDerivacion).toHaveBeenCalledWith(OPERACION));
});
