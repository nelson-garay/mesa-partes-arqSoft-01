// T136 — Devolver una derivación (003, historia 4; FR-019, FR-020, H4-E2): el diálogo exige el
// motivo, usa una Idempotency-Key por diálogo y muestra el conflicto con el estado actual; el
// botón "Devolver" no se ofrece a Mesa de Partes (research D10).
import { jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import {
  apiDerivacion,
  type DerivacionVista,
  type DetalleParaArea,
  type Preparacion,
} from '../src/api/derivacion';
import type { SesionActual } from '../src/api/sesion';
import DialogoDevolver from '../src/componentes/DialogoDevolver';
import DetalleDerivacion from '../src/paginas/derivacion/DetalleDerivacion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';
const D2 = '0193a5c2-0000-7000-8000-0000000000b2';
const EXP = '0193a5c2-0000-7000-8000-0000000000e1';
const OPERACION = '0193a5c2-0000-7000-8000-0000000000c0';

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

const expediente = (): DetalleParaArea => ({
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
  documentos: [],
  derivacionesVigentes: [derivacion()],
});

const sesionDe = (rol: 'USUARIO_AREA' | 'OPERADOR_MESA_PARTES', areaId: string): ValorSesion => {
  const sesion: SesionActual = {
    usuario: {
      id: '0193a5c2-0000-7000-8000-0000000000ff',
      nombreUsuario: 'persona.uno',
      nombreCompleto: 'Persona Uno',
      rol,
      area: { id: areaId, nombre: 'Área' },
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
};

const espias = {
  devolver: jest.spyOn(apiDerivacion, 'devolver'),
  derivacion: jest.spyOn(apiDerivacion, 'derivacion'),
  expediente: jest.spyOn(apiDerivacion, 'expediente'),
  recorrido: jest.spyOn(apiDerivacion, 'recorrido'),
  preparacion: jest.spyOn(apiDerivacion, 'preparacion'),
};

const preparacion = (extra: Partial<Preparacion> = {}): Preparacion => ({
  expedienteId: EXP,
  codigo: 'EXP-2026-000001',
  puedeDerivar: true,
  motivoNoPuede: null,
  desdeDerivacionId: D1,
  esIngreso: false,
  revisionPendiente: false,
  areaSugerida: null,
  avisoSugerencia: null,
  admiteVariosDestinos: false,
  finalidadesPermitidas: ['ATENCION', 'CONOCIMIENTO'],
  areasActivas: [],
  ...extra,
});

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.derivacion.mockResolvedValue(derivacion());
  espias.expediente.mockResolvedValue(expediente());
  espias.recorrido.mockResolvedValue({
    codigo: 'EXP-2026-000001',
    completo: true,
    derivaciones: [],
  });
  espias.preparacion.mockResolvedValue(preparacion());
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

const resultado = {
  operacionId: OPERACION,
  derivaciones: [{ id: D2, areaDestino: { id: MESA, nombre: 'Mesa de Partes' } }],
  cerrada: { id: D1, estado: 'DEVUELTA' },
};

describe('DialogoDevolver', () => {
  const montar = (alDevolver = jest.fn(), alCerrar = jest.fn()) => {
    render(
      <DialogoDevolver
        derivacionId={D1}
        codigo="EXP-2026-000001"
        alDevolver={alDevolver}
        alCerrar={alCerrar}
      />,
    );
    return { alDevolver, alCerrar };
  };

  test('el motivo es obligatorio: vacío o en blanco no se llama a la API', async () => {
    montar();
    // Vacío: lo detiene el propio formulario (campo requerido).
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar devolución' }));
    expect(espias.devolver).not.toHaveBeenCalled();
    // Solo espacios: lo detiene el diálogo con un mensaje.
    await userEvent.type(screen.getByLabelText('Motivo'), '    ');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar devolución' }));
    expect(await screen.findByText(/escriba el motivo/i)).toBeInTheDocument();
    expect(espias.devolver).not.toHaveBeenCalled();
  });

  test('avisa, visible junto al motivo, que el texto queda en el historial y no debe llevar datos personales', () => {
    montar();
    const aviso = screen.getByText(
      'No escriba datos personales: este texto queda en el historial.',
    );
    expect(aviso).toBeVisible();
    // Va asociado al campo para que un lector de pantalla lo anuncie con él.
    expect(screen.getByLabelText('Motivo')).toHaveAccessibleDescription(aviso.textContent ?? '');
  });

  test('el motivo admite hasta 2000 caracteres, como el backend', () => {
    montar();
    expect(screen.getByLabelText('Motivo')).toHaveAttribute('maxlength', '2000');
  });

  test('devuelve con el motivo recortado y avisa a quién se devolvió', async () => {
    espias.devolver.mockResolvedValue(resultado);
    const { alDevolver } = montar();
    await userEvent.type(screen.getByLabelText('Motivo'), '  Corresponde a Dirección.  ');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar devolución' }));
    await waitFor(() => expect(alDevolver).toHaveBeenCalledWith('Mesa de Partes'));
    expect(espias.devolver).toHaveBeenCalledTimes(1);
    const [id, clave, cuerpo] = espias.devolver.mock.calls[0]!;
    expect(id).toBe(D1);
    expect(clave).toMatch(/^[0-9a-f-]{36}$/);
    expect(cuerpo).toEqual({ motivo: 'Corresponde a Dirección.' });
  });

  test('reintentar tras un fallo usa la misma Idempotency-Key', async () => {
    espias.devolver.mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce(resultado);
    const { alDevolver } = montar();
    await userEvent.type(screen.getByLabelText('Motivo'), 'No corresponde.');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar devolución' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar devolución' }));
    await waitFor(() => expect(alDevolver).toHaveBeenCalled());
    expect(espias.devolver.mock.calls[0]![1]).toBe(espias.devolver.mock.calls[1]![1]);
  });

  test('si otra persona ya actuó, muestra el estado actual y no cierra', async () => {
    espias.devolver.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'DERIVACION_CAMBIO_ESTADO',
        detail: 'Otra persona actuó.',
        estadoActual: 'DEVUELTA',
      }),
    );
    const { alDevolver } = montar();
    await userEvent.type(screen.getByLabelText('Motivo'), 'No corresponde.');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar devolución' }));
    expect(await screen.findByText(/ahora está: devuelta/i)).toBeInTheDocument();
    expect(alDevolver).not.toHaveBeenCalled();
  });

  test('un área desactivada se explica con el mensaje del servidor', async () => {
    espias.devolver.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'AREA_INACTIVA',
        detail: 'El área de destino está desactivada.',
      }),
    );
    montar();
    await userEvent.type(screen.getByLabelText('Motivo'), 'No corresponde.');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar devolución' }));
    expect(await screen.findByText(/el área de destino está desactivada/i)).toBeInTheDocument();
  });

  test('cancelar cierra sin llamar a la API', async () => {
    const { alCerrar } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alCerrar).toHaveBeenCalled();
    expect(espias.devolver).not.toHaveBeenCalled();
  });
});

describe('DetalleDerivacion: botón "Devolver"', () => {
  const montar = (valor: ValorSesion) =>
    render(
      <ContextoSesion.Provider value={valor}>
        <MemoryRouter initialEntries={[`/derivacion/derivaciones/${D1}`]}>
          <Routes>
            <Route path="/derivacion/derivaciones/:id" element={<DetalleDerivacion />} />
          </Routes>
        </MemoryRouter>
      </ContextoSesion.Provider>,
    );

  test.each([
    ['pendiente de recepción', derivacion()],
    [
      'recibida',
      derivacion({ estado: 'RECIBIDA', recibida: { en: '2026-03-03T14:00:00.000Z', por: 'x' } }),
    ],
  ])('el área de destino la devuelve estando %s y ve el resultado', async (_n, d) => {
    espias.derivacion.mockResolvedValueOnce(d);
    espias.devolver.mockResolvedValue(resultado);
    montar(sesionDe('USUARIO_AREA', SECRETARIA));
    await userEvent.click(await screen.findByRole('button', { name: 'Devolver' }));
    espias.derivacion.mockResolvedValue(
      derivacion({
        estado: 'DEVUELTA',
        cerrada: { en: '2026-03-04T10:00:00.000Z', por: 'persona.uno', porDerivacionId: D2 },
      }),
    );
    espias.expediente.mockRejectedValue(
      new ErrorApi(403, { status: 403, codigo: 'SIN_DERIVACION_VIGENTE', detail: 'Sin acceso.' }),
    );
    await userEvent.type(screen.getByLabelText('Motivo'), 'No corresponde.');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar devolución' }));
    expect(await screen.findByText(/se devolvió a mesa de partes/i)).toBeInTheDocument();
    expect(await screen.findByText(/su área ya no tiene este expediente/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver' })).not.toBeInTheDocument();
  });

  test('no se ofrece a otra área, ni con la derivación ya cerrada', async () => {
    espias.derivacion.mockResolvedValue(
      derivacion({
        estado: 'DEVUELTA',
        cerrada: { en: '2026-03-04T10:00:00.000Z', por: 'x', porDerivacionId: D2 },
      }),
    );
    montar(sesionDe('USUARIO_AREA', SECRETARIA));
    expect(await screen.findByText('Emitir la constancia.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver' })).not.toBeInTheDocument();
  });

  test('Mesa de Partes no ve "Devolver" en una devolución recibida, pero sí "Derivar"', async () => {
    espias.derivacion.mockResolvedValue(
      derivacion({
        areaOrigen: { id: SECRETARIA, nombre: 'Secretaría Académica' },
        areaDestino: { id: MESA, nombre: 'Mesa de Partes' },
        esDevolucion: true,
        devuelveId: D2,
        indicaciones: 'Es de otra oficina.',
        estado: 'RECIBIDA',
        recibida: { en: '2026-03-03T14:00:00.000Z', por: 'operador.uno' },
      }),
    );
    montar(sesionDe('OPERADOR_MESA_PARTES', MESA));
    expect(await screen.findByText('Es de otra oficina.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Derivar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver' })).not.toBeInTheDocument();
  });

  test('Mesa de Partes tampoco la ve con la devolución pendiente', async () => {
    espias.derivacion.mockResolvedValue(
      derivacion({
        areaDestino: { id: MESA, nombre: 'Mesa de Partes' },
        esDevolucion: true,
        devuelveId: D2,
      }),
    );
    montar(sesionDe('OPERADOR_MESA_PARTES', MESA));
    expect(await screen.findByRole('button', { name: 'Confirmar recepción' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver' })).not.toBeInTheDocument();
  });
});
