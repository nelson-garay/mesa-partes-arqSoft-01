// T035 — Diálogo «Responder» (005, historia 1; FR-001 a FR-010): el texto es obligatorio, usa una
// Idempotency-Key por diálogo, sube los adjuntos antes de registrar, informa si habrá aviso y
// enlaza la corrección con la respuesta anterior.
import { jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../src/api/cliente';
import { apiRespuestas, type RespuestaDelArea } from '../src/api/respuestas';
import DialogoResponder from '../src/componentes/DialogoResponder';

const EXP = '0193a5c2-0000-7000-8000-0000000000e1';
const ANTERIOR = '0193a5c2-0000-7000-8000-0000000000f1';

const respuesta: RespuestaDelArea = {
  id: '0193a5c2-0000-7000-8000-0000000000f2',
  expedienteId: EXP,
  corrigeId: null,
  area: { id: '0193a5c2-0000-7000-8000-0000000000a1', nombre: 'Secretaría Académica' },
  responsable: { nombreUsuario: 'persona.uno' },
  registradaEn: '2026-03-02T15:00:00.000Z',
  texto: 'Listo',
  documentos: [],
  aviso: { estado: 'PENDIENTE' },
};

const espias = {
  responder: jest.spyOn(apiRespuestas, 'responder'),
  subir: jest.spyOn(apiRespuestas, 'subirAdjunto'),
};
beforeEach(() => {
  for (const e of Object.values(espias)) e.mockReset();
  espias.responder.mockResolvedValue(respuesta);
});
afterAll(() => {
  for (const e of Object.values(espias)) e.mockRestore();
});

const montar = (extra: { tieneCorreo?: boolean; corrigeId?: string } = {}) => {
  const alResponder = jest.fn();
  const alCerrar = jest.fn();
  render(
    <DialogoResponder
      expedienteId={EXP}
      codigo="EXP-2026-000001"
      tieneCorreo={extra.tieneCorreo ?? true}
      corrigeId={extra.corrigeId}
      alResponder={alResponder}
      alCerrar={alCerrar}
    />,
  );
  return { alResponder, alCerrar };
};

describe('DialogoResponder', () => {
  it('registra el texto con una Idempotency-Key y avisa a quien llama', async () => {
    const { alResponder } = montar();
    await userEvent.type(screen.getByLabelText('Texto de la respuesta'), 'Constancia lista');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar respuesta' }));
    await waitFor(() => expect(alResponder).toHaveBeenCalledWith(respuesta));
    const [exp, clave, cuerpo] = espias.responder.mock.calls[0]!;
    expect(exp).toBe(EXP);
    expect(clave).toMatch(/^[0-9a-f-]{36}$/);
    expect(cuerpo).toEqual({ texto: 'Constancia lista' });
  });

  it('sube primero los adjuntos y envía sus identificadores', async () => {
    espias.subir.mockResolvedValue({ id: 'adj-1' } as never);
    montar();
    await userEvent.type(screen.getByLabelText('Texto de la respuesta'), 'Ver adjunto');
    await userEvent.upload(
      screen.getByLabelText(/Adjuntos/),
      new File(['%PDF-1.4'], 'oficio.pdf', { type: 'application/pdf' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar respuesta' }));
    await waitFor(() => expect(espias.responder).toHaveBeenCalled());
    expect(espias.responder.mock.calls[0]![2]).toEqual({
      texto: 'Ver adjunto',
      adjuntos: ['adj-1'],
    });
  });

  it('no reenvía sin texto', async () => {
    montar();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar respuesta' }));
    expect(espias.responder).not.toHaveBeenCalled();
  });

  it('enlaza la corrección con la respuesta anterior', async () => {
    montar({ corrigeId: ANTERIOR });
    expect(screen.getByRole('dialog')).toHaveTextContent('Corregir respuesta de');
    await userEvent.type(screen.getByLabelText('Texto de la respuesta'), 'Dato corregido');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar respuesta' }));
    await waitFor(() => expect(espias.responder).toHaveBeenCalled());
    expect(espias.responder.mock.calls[0]![2]).toEqual({
      texto: 'Dato corregido',
      corrigeId: ANTERIOR,
    });
  });

  it('informa si se avisará por correo o si no hay correo', () => {
    montar({ tieneCorreo: false });
    expect(screen.getByText(/no se enviará aviso/)).toBeInTheDocument();
  });

  it('muestra el error del servidor y deja reintentar con la misma clave', async () => {
    espias.responder.mockRejectedValueOnce(
      new ErrorApi(409, {
        status: 409,
        codigo: 'EXPEDIENTE_ARCHIVADO',
        detail: 'Expediente archivado.',
      }),
    );
    montar();
    await userEvent.type(screen.getByLabelText('Texto de la respuesta'), 'Hola');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar respuesta' }));
    expect(await screen.findByText(/archivado/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar respuesta' }));
    await waitFor(() => expect(espias.responder).toHaveBeenCalledTimes(2));
    expect(espias.responder.mock.calls[0]![1]).toBe(espias.responder.mock.calls[1]![1]);
  });
});
