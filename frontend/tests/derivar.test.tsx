// T044 — Diálogo de derivar el ingreso (003, historia 1; H1-E1 a H1-E5): área sugerida, sin
// sugerencia, sugerida desactivada, área sin personal (propuesta, pendiente de validación), aviso de
// revisión, indicaciones y finalidad obligatorias y documento opcional.
import { jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../src/api/cliente';
import { apiDerivacion, type Preparacion } from '../src/api/derivacion';
import DialogoDerivar from '../src/componentes/DialogoDerivar';

const ID = '0193a5c2-0000-7000-8000-0000000000e1';
const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const UNIDAD = '0193a5c2-0000-7000-8000-0000000000a2';
const TEMPORAL = '0193a5c2-0000-7000-8000-0000000000f1';

const preparacion = (extra: Partial<Preparacion> = {}): Preparacion => ({
  expedienteId: ID,
  codigo: 'EXP-2026-000001',
  puedeDerivar: true,
  motivoNoPuede: null,
  desdeDerivacionId: null,
  esIngreso: true,
  revisionPendiente: false,
  areaSugerida: { id: SECRETARIA, nombre: 'Secretaría Académica' },
  avisoSugerencia: null,
  admiteVariosDestinos: false,
  finalidadesPermitidas: ['ATENCION', 'CONOCIMIENTO'],
  areasActivas: [
    { id: SECRETARIA, nombre: 'Secretaría Académica', personalActivo: 2 },
    { id: UNIDAD, nombre: 'Unidad Administrativa', personalActivo: 0 },
  ],
  ...extra,
});

const espias = {
  preparacion: jest.spyOn(apiDerivacion, 'preparacion'),
  derivar: jest.spyOn(apiDerivacion, 'derivar'),
  subir: jest.spyOn(apiDerivacion, 'subirDocumento'),
};

const alDerivar = jest.fn<(destino: string) => void>();
const alCerrar = jest.fn<() => void>();

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  alDerivar.mockReset();
  alCerrar.mockReset();
  espias.preparacion.mockResolvedValue(preparacion());
  espias.derivar.mockResolvedValue({ operacionId: 'o', derivaciones: [] });
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

const montar = () =>
  render(<DialogoDerivar expedienteId={ID} alDerivar={alDerivar} alCerrar={alCerrar} />);

async function completar(indicaciones = 'Atender la solicitud.') {
  await userEvent.selectOptions(await screen.findByLabelText('Finalidad'), 'ATENCION');
  await userEvent.type(screen.getByLabelText('Indicaciones'), indicaciones);
}
const confirmar = () =>
  userEvent.click(screen.getByRole('button', { name: 'Confirmar derivación' }));

test('preselecciona el área sugerida y deriva con una clave de idempotencia', async () => {
  montar();
  expect(
    await screen.findByRole('dialog', { name: 'Derivar EXP-2026-000001' }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Área de destino')).toHaveValue(SECRETARIA);
  expect(screen.getByText(/área sugerida por el tipo de trámite/i)).toBeInTheDocument();
  await completar();
  await confirmar();
  await waitFor(() => expect(alDerivar).toHaveBeenCalledWith('Secretaría Académica'));
  expect(espias.derivar).toHaveBeenCalledWith(ID, expect.stringMatching(/^[0-9a-f-]{36}$/), {
    destinos: [
      { areaId: SECRETARIA, finalidad: 'ATENCION', indicaciones: 'Atender la solicitud.' },
    ],
  });
  expect(espias.subir).not.toHaveBeenCalled();
});

test('sin sugerencia (fuera del catálogo) el área la elige el operador', async () => {
  espias.preparacion.mockResolvedValue(
    preparacion({ areaSugerida: null, avisoSugerencia: 'SIN_SUGERENCIA_FUERA_DE_CATALOGO' }),
  );
  montar();
  expect(await screen.findByLabelText('Área de destino')).toHaveValue('');
  expect(screen.getByText(/no está en el catálogo/i)).toBeInTheDocument();
  await completar();
  await confirmar();
  expect(espias.derivar).not.toHaveBeenCalled();
});

test('avisa cuando el área sugerida está desactivada', async () => {
  espias.preparacion.mockResolvedValue(
    preparacion({ areaSugerida: null, avisoSugerencia: 'AREA_SUGERIDA_INACTIVA' }),
  );
  montar();
  expect(await screen.findByText(/área sugerida está desactivada/i)).toBeInTheDocument();
  expect(screen.getByLabelText('Área de destino')).toHaveValue('');
});

test('avisa si el área elegida no tiene personal activo, sin impedir derivar', async () => {
  montar();
  await userEvent.selectOptions(await screen.findByLabelText('Área de destino'), UNIDAD);
  expect(screen.getByText(/no tiene personal activo/i)).toBeInTheDocument();
  await completar();
  await confirmar();
  await waitFor(() => expect(espias.derivar).toHaveBeenCalled());
});

test('avisa que el ingreso quedará revisado', async () => {
  espias.preparacion.mockResolvedValue(preparacion({ revisionPendiente: true }));
  montar();
  expect(await screen.findByText(/quedará marcado como revisado/i)).toBeInTheDocument();
});

test('la finalidad y las indicaciones son obligatorias', async () => {
  montar();
  expect(await screen.findByLabelText('Finalidad')).toHaveValue('');
  expect(screen.getByLabelText('Finalidad')).toBeRequired();
  expect(screen.getByLabelText('Indicaciones')).toBeRequired();
  await confirmar();
  await completar('    ');
  await confirmar();
  expect(espias.derivar).not.toHaveBeenCalled();
});

test('con un documento, primero lo sube y envía su id temporal', async () => {
  espias.subir.mockResolvedValue({ id: TEMPORAL } as never);
  montar();
  await completar();
  const archivo = new File(['%PDF-1.4'], 'proveido.pdf', { type: 'application/pdf' });
  await userEvent.upload(screen.getByLabelText('Documento de derivación (opcional)'), archivo);
  await confirmar();
  await waitFor(() => expect(espias.derivar).toHaveBeenCalled());
  expect(espias.subir).toHaveBeenCalledWith(archivo);
  expect(espias.derivar.mock.calls[0]![2]).toMatchObject({ documentoTemporalId: TEMPORAL });
});

test('un rechazo del servidor se muestra y el diálogo sigue abierto', async () => {
  espias.derivar.mockRejectedValue(
    new ErrorApi(409, {
      status: 409,
      codigo: 'EXPEDIENTE_YA_DERIVADO',
      detail: 'El expediente ya fue derivado.',
    }),
  );
  montar();
  await completar();
  await confirmar();
  expect(await screen.findByRole('alert')).toHaveTextContent('El expediente ya fue derivado.');
  expect(alDerivar).not.toHaveBeenCalled();
});

test('si no puede derivar lo explica y no ofrece el formulario', async () => {
  espias.preparacion.mockResolvedValue(
    preparacion({ puedeDerivar: false, motivoNoPuede: 'EXPEDIENTE_YA_DERIVADO' }),
  );
  montar();
  expect(await screen.findByText(/ya fue derivado/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar derivación' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(alCerrar).toHaveBeenCalled();
});

// T120 (historia 3): derivar desde un área.
describe('derivar desde un área', () => {
  const DESDE = '0193a5c2-0000-7000-8000-0000000000b1';
  const desdeArea = (extra: Partial<Preparacion> = {}) =>
    preparacion({
      esIngreso: false,
      desdeDerivacionId: DESDE,
      areaSugerida: null,
      avisoSugerencia: null,
      ...extra,
    });

  it('envía desdeDerivacionId y no ofrece un área preseleccionada ni avisa de revisión', async () => {
    espias.preparacion.mockResolvedValue(desdeArea());
    montar();
    expect(await screen.findByLabelText('Área de destino')).toHaveValue('');
    expect(screen.queryByText(/marcado como revisado/i)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Área de destino'), UNIDAD);
    await completar('Continuar el trámite.');
    await userEvent.click(screen.getByRole('button', { name: /confirmar derivación/i }));
    await waitFor(() => expect(espias.derivar).toHaveBeenCalledTimes(1));
    expect(espias.derivar.mock.calls[0]![2]).toMatchObject({
      desdeDerivacionId: DESDE,
      destinos: [{ areaId: UNIDAD, finalidad: 'ATENCION', indicaciones: 'Continuar el trámite.' }],
    });
  });

  it('un ingreso no envía desdeDerivacionId', async () => {
    montar();
    await completar();
    await userEvent.click(screen.getByRole('button', { name: /confirmar derivación/i }));
    await waitFor(() => expect(espias.derivar).toHaveBeenCalledTimes(1));
    expect(espias.derivar.mock.calls[0]![2]).not.toHaveProperty('desdeDerivacionId');
  });

  it('con la recepción pendiente pide confirmarla antes', async () => {
    espias.preparacion.mockResolvedValue(
      desdeArea({
        puedeDerivar: false,
        motivoNoPuede: 'RECEPCION_NO_CONFIRMADA',
        desdeDerivacionId: null,
      }),
    );
    montar();
    expect(await screen.findByText(/confirme la recepción antes de derivar/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /confirmar derivación/i })).not.toBeInTheDocument();
  });
});
