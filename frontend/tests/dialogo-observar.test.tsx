// T071 — Diálogo «Observar» (004, historia 1; FR-001, FR-002, FR-009, FR-036; C1): el motivo es
// obligatorio y tiene tope de 2000, avisa que lo verá el administrado y no viaja por correo, usa
// una Idempotency-Key por diálogo y, tras registrar, muestra el estado del aviso. El botón solo se
// ofrece en el detalle si la preparación dice `puedeObservar` y nunca a Mesa de Partes.
import { jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import { apiDerivacion, type DerivacionVista, type DetalleParaArea } from '../src/api/derivacion';
import { apiObservaciones, type ObservacionRegistrada } from '../src/api/observaciones';
import { apiRespuestas } from '../src/api/respuestas';
import type { SesionActual } from '../src/api/sesion';
import DialogoObservar from '../src/componentes/DialogoObservar';
import DetalleDerivacion from '../src/paginas/derivacion/DetalleDerivacion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const EXP = '0193a5c2-0000-7000-8000-0000000000e1';
const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';

const observacion: ObservacionRegistrada = {
  id: '0193a5c2-0000-7000-8000-0000000000f9',
  expedienteId: EXP,
  numero: 1,
  motivo: 'Falta la copia del DNI.',
  area: 'Secretaría Académica',
  registradaEn: '2026-12-14T15:00:00.000Z',
  aviso: { estado: 'PENDIENTE' },
};

const espias = {
  registrar: jest.spyOn(apiObservaciones, 'registrar'),
  preparacion: jest.spyOn(apiObservaciones, 'preparacion'),
  derivacion: jest.spyOn(apiDerivacion, 'derivacion'),
  confirmarRecepcion: jest.spyOn(apiDerivacion, 'confirmarRecepcion'),
  expediente: jest.spyOn(apiDerivacion, 'expediente'),
  recorrido: jest.spyOn(apiDerivacion, 'recorrido'),
  preparacionDerivar: jest.spyOn(apiDerivacion, 'preparacion'),
  listarRespuestas: jest.spyOn(apiRespuestas, 'listar'),
  preparacionRespuesta: jest.spyOn(apiRespuestas, 'preparacion'),
};

beforeEach(() => {
  for (const e of Object.values(espias)) e.mockReset();
  espias.registrar.mockResolvedValue(observacion);
});
afterAll(() => {
  for (const e of Object.values(espias)) e.mockRestore();
});

const montarDialogo = () => {
  const alRegistrar = jest.fn();
  const alCerrar = jest.fn();
  render(
    <DialogoObservar
      expedienteId={EXP}
      codigo="EXP-2026-000001"
      alRegistrar={alRegistrar}
      alCerrar={alCerrar}
    />,
  );
  return { alRegistrar, alCerrar };
};

describe('DialogoObservar', () => {
  it('avisa que el motivo lo verá el administrado y no viaja por correo', () => {
    montarDialogo();
    expect(screen.getByRole('dialog')).toHaveTextContent('Observar EXP-2026-000001');
    expect(screen.getByText(/lo verá el administrado y no viaja por correo/i)).toBeInTheDocument();
  });

  it('cuenta los caracteres y limita el motivo a 2000', async () => {
    montarDialogo();
    const motivo = screen.getByLabelText('Motivo de la observación');
    expect(motivo).toHaveAttribute('maxlength', '2000');
    expect(screen.getByText('0 / 2000')).toBeInTheDocument();
    fireEvent.change(motivo, { target: { value: 'Falta el DNI' } });
    expect(screen.getByText('12 / 2000')).toBeInTheDocument();
  });

  it('exige el motivo: con solo espacios no llama a la API', async () => {
    montarDialogo();
    fireEvent.change(screen.getByLabelText('Motivo de la observación'), {
      target: { value: '   ' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Registrar observación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/escriba el motivo/i);
    expect(espias.registrar).not.toHaveBeenCalled();
  });

  it('registra el motivo recortado con una Idempotency-Key y muestra el estado del aviso', async () => {
    const { alRegistrar } = montarDialogo();
    await userEvent.type(screen.getByLabelText('Motivo de la observación'), '  Falta el DNI  ');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar observación' }));
    await waitFor(() => expect(espias.registrar).toHaveBeenCalledTimes(1));
    const [exp, clave, motivo] = espias.registrar.mock.calls[0]!;
    expect(exp).toBe(EXP);
    expect(clave).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(motivo).toBe('Falta el DNI');
    expect(
      await screen.findByText(/Aviso al administrado: pendiente de envío/),
    ).toBeInTheDocument();
    expect(alRegistrar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }));
    expect(alRegistrar).toHaveBeenCalledWith(observacion);
  });

  it('un expediente sin correo muestra «no se envió»', async () => {
    espias.registrar.mockResolvedValue({ ...observacion, aviso: { estado: 'SIN_CORREO' } });
    montarDialogo();
    await userEvent.type(screen.getByLabelText('Motivo de la observación'), 'Falta el DNI');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar observación' }));
    expect(
      await screen.findByText(/no se envió \(el expediente no tiene correo\)/),
    ).toBeInTheDocument();
  });

  it('un fallo se informa y el diálogo sigue abierto para reintentar con la misma clave', async () => {
    espias.registrar.mockRejectedValueOnce(
      new ErrorApi(409, {
        status: 409,
        codigo: 'OBSERVACION_YA_VIGENTE',
        detail: 'El expediente ya tiene una observación vigente.',
      }),
    );
    montarDialogo();
    await userEvent.type(screen.getByLabelText('Motivo de la observación'), 'Falta el DNI');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar observación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/ya tiene una observación vigente/i);
    await userEvent.click(screen.getByRole('button', { name: 'Registrar observación' }));
    await waitFor(() => expect(espias.registrar).toHaveBeenCalledTimes(2));
    expect(espias.registrar.mock.calls[1]![1]).toBe(espias.registrar.mock.calls[0]![1]);
  });

  it('Cancelar cierra sin registrar', async () => {
    const { alCerrar } = montarDialogo();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alCerrar).toHaveBeenCalled();
    expect(espias.registrar).not.toHaveBeenCalled();
  });
});

// ---- El botón en el detalle de la derivación ----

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

const sesionDe = (rol: string, areaId: string): ValorSesion => ({
  estado: 'autenticado',
  sesion: {
    usuario: {
      id: '0193a5c2-0000-7000-8000-0000000000ff',
      nombreUsuario: 'persona.uno',
      nombreCompleto: 'Persona Uno',
      rol,
      area: { id: areaId, nombre: 'Área' },
    },
    debeCambiarContrasena: false,
  } as SesionActual,
  iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
  cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
  recargar: jest.fn<ValorSesion['recargar']>(),
});

const montarDetalle = (sesion: ValorSesion) =>
  render(
    <ContextoSesion.Provider value={sesion}>
      <MemoryRouter initialEntries={[`/derivacion/derivaciones/${D1}`]}>
        <Routes>
          <Route path="/derivacion/derivaciones/:id" element={<DetalleDerivacion />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );

describe('DetalleDerivacion: botón «Observar»', () => {
  beforeEach(() => {
    espias.derivacion.mockResolvedValue(derivacion);
    espias.expediente.mockResolvedValue(expediente);
    espias.recorrido.mockResolvedValue({
      codigo: 'EXP-2026-000001',
      completo: true,
      derivaciones: [],
    });
    espias.preparacionDerivar.mockRejectedValue(new Error('sin preparación'));
    espias.listarRespuestas.mockResolvedValue([]);
    espias.preparacionRespuesta.mockResolvedValue({ puedeResponder: false });
  });

  it('se ofrece al confirmar la recepción: la preparación se vuelve a pedir con la derivación recibida', async () => {
    // Regresión del E2E de la 004: al abrir, la derivación está pendiente y la preparación dice que no
    // (SIN_ATENCION_VIGENTE); tras confirmar la recepción el backend dice que sí. Si el detalle no
    // repite la pregunta, «Observar» no aparece nunca.
    let recibida = false;
    espias.derivacion.mockResolvedValue({
      ...derivacion,
      estado: 'PENDIENTE_RECEPCION',
      recibida: null,
    });
    espias.confirmarRecepcion.mockImplementation(async () => {
      recibida = true;
      return derivacion;
    });
    espias.preparacion.mockImplementation(async () =>
      recibida
        ? { puedeObservar: true, motivo: null }
        : { puedeObservar: false, motivo: 'SIN_ATENCION_VIGENTE' },
    );
    montarDetalle(sesionDe('USUARIO_AREA', SECRETARIA));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar recepción' }));
    expect(await screen.findByText(/Recibida por/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Observar' })).toBeInTheDocument();
    expect(espias.preparacion).toHaveBeenCalledTimes(2);
  });

  it('se ofrece solo si la preparación dice que puede y abre el diálogo', async () => {
    espias.preparacion.mockResolvedValue({ puedeObservar: true, motivo: null });
    montarDetalle(sesionDe('USUARIO_AREA', SECRETARIA));
    await userEvent.click(await screen.findByRole('button', { name: 'Observar' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Observar EXP-2026-000001');
  });

  it('no se ofrece si la preparación dice que no puede', async () => {
    espias.preparacion.mockResolvedValue({ puedeObservar: false, motivo: 'SOLO_CONOCIMIENTO' });
    montarDetalle(sesionDe('USUARIO_AREA', SECRETARIA));
    await screen.findByText(/Emitir la constancia/);
    await waitFor(() => expect(espias.preparacion).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Observar' })).not.toBeInTheDocument();
  });

  it('Mesa de Partes no ve «Observar» y ni siquiera consulta la preparación (FR-003)', async () => {
    espias.preparacion.mockResolvedValue({ puedeObservar: true, motivo: null });
    montarDetalle(sesionDe('OPERADOR_MESA_PARTES', MESA));
    await screen.findByText(/Emitir la constancia/);
    expect(screen.queryByRole('button', { name: 'Observar' })).not.toBeInTheDocument();
    expect(espias.preparacion).not.toHaveBeenCalled();
  });

  it('tras registrar, informa el éxito y cierra el diálogo', async () => {
    espias.preparacion.mockResolvedValue({ puedeObservar: true, motivo: null });
    montarDetalle(sesionDe('USUARIO_AREA', SECRETARIA));
    await userEvent.click(await screen.findByRole('button', { name: 'Observar' }));
    await userEvent.type(screen.getByLabelText('Motivo de la observación'), 'Falta el DNI');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar observación' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Listo' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      /observó el expediente EXP-2026-000001/i,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Observar' })).not.toBeInTheDocument();
  });
});
