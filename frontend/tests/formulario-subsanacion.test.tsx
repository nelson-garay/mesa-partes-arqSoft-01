// T072 — Formulario de subsanación (004, historia 3; FR-018, FR-020, FR-026, FR-035; C4, C5): el
// FormData sale en el orden codigo, clave, declaraciones y archivos; la Idempotency-Key va en la
// cabecera; cada archivo se declara AGREGA o REEMPLAZA (con la lista de documentos vigentes) y los
// errores se muestran en español sin perder los archivos elegidos. La clave no se escribe en consola.
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ObservacionPublica, SubsanacionRecibida } from '../src/api/consulta';
import FormularioSubsanacion from '../src/componentes/FormularioSubsanacion';

const CLAVE = 'ABCD1234EFGH';
const DOC1 = '0193a5c2-0000-7000-8000-0000000000d1';
const DOC2 = '0193a5c2-0000-7000-8000-0000000000d2';

const observacion: ObservacionPublica = {
  desde: '2026-12-14T10:00:00.000-05:00',
  motivo: 'Falta la copia del DNI.',
  documentos: [
    {
      id: DOC1,
      nombre: 'solicitud.pdf',
      clase: 'SOLICITUD',
      presentadoEn: '2026-12-10T10:00:00.000-05:00',
    },
    {
      id: DOC2,
      nombre: 'voucher.pdf',
      clase: 'VOUCHER',
      presentadoEn: '2026-12-10T10:00:00.000-05:00',
    },
  ],
};

const recibida: SubsanacionRecibida = {
  codigo: 'EXP-2026-000001',
  recibidaEn: '2026-12-14T11:00:00.000-05:00',
  documentos: [{ nombre: 'dni.pdf', accion: 'AGREGA' }],
};

const fetchOriginal = globalThis.fetch;
const espia = jest.fn<typeof fetch>();
const consola = {
  log: jest.spyOn(console, 'log').mockImplementation(() => undefined),
  error: jest.spyOn(console, 'error').mockImplementation(() => undefined),
  warn: jest.spyOn(console, 'warn').mockImplementation(() => undefined),
};
beforeEach(() => {
  espia.mockReset();
  espia.mockResolvedValue(respuestaFalsa(JSON.stringify(recibida), 201));
  globalThis.fetch = espia;
  for (const c of Object.values(consola)) c.mockClear();
});
afterAll(() => {
  globalThis.fetch = fetchOriginal;
  for (const c of Object.values(consola)) c.mockRestore();
});

const pdf = (nombre: string) => new File(['%PDF-1.7 prueba'], nombre, { type: 'application/pdf' });
// jsdom no trae `Response`: una respuesta mínima con lo que lee el cliente.
const respuestaFalsa = (cuerpo: string, status: number) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(cuerpo),
    headers: { get: () => null },
  }) as unknown as Response;
const problema = (status: number, cuerpo: object | null) =>
  respuestaFalsa(cuerpo ? JSON.stringify({ status, ...cuerpo }) : '', status);

function montar() {
  const alSubsanar = jest.fn();
  render(
    <FormularioSubsanacion
      credenciales={{ codigo: 'EXP-2026-000001', clave: CLAVE }}
      observacion={observacion}
      alSubsanar={alSubsanar}
    />,
  );
  return { alSubsanar };
}

const elegir = (...archivos: File[]) =>
  userEvent.upload(screen.getByLabelText(/archivos a presentar/i), archivos);
const enviar = () => userEvent.click(screen.getByRole('button', { name: 'Enviar subsanación' }));

describe('FormularioSubsanacion', () => {
  it('envía codigo, clave, declaraciones y archivos, en ese orden, con la Idempotency-Key', async () => {
    const { alSubsanar } = montar();
    await elegir(pdf('dni.pdf'), pdf('carta.pdf'));
    await enviar();
    await waitFor(() => expect(alSubsanar).toHaveBeenCalledWith(recibida));

    const [url, init] = espia.mock.calls[0]!;
    expect(url).toBe('/api/v1/publico/seguimiento/subsanacion');
    expect(init?.credentials).toBe('omit');
    const cuerpo = init?.body as FormData;
    expect(Array.from(cuerpo.keys())).toEqual([
      'codigo',
      'clave',
      'declaraciones',
      'archivos',
      'archivos',
    ]);
    expect(cuerpo.get('codigo')).toBe('EXP-2026-000001');
    expect(cuerpo.get('clave')).toBe(CLAVE);
    expect(JSON.parse(cuerpo.get('declaraciones') as string)).toEqual([
      { accion: 'AGREGA' },
      { accion: 'AGREGA' },
    ]);
    expect((cuerpo.getAll('archivos') as File[]).map((f) => f.name)).toEqual([
      'dni.pdf',
      'carta.pdf',
    ]);
    const cabeceras = init?.headers as Record<string, string>;
    expect(cabeceras['Idempotency-Key']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(cabeceras['X-Requested-With']).toBe('mesa-partes');
  });

  it('declara REEMPLAZA con el documento vigente elegido de la lista', async () => {
    montar();
    await elegir(pdf('dni.pdf'), pdf('solicitud-nueva.pdf'));
    const filas = screen.getAllByRole('listitem');
    await userEvent.selectOptions(within(filas[1]!).getByLabelText(/acción/i), 'REEMPLAZA');
    await userEvent.selectOptions(
      within(filas[1]!).getByLabelText(/documento que reemplaza/i),
      DOC1,
    );
    await enviar();
    await waitFor(() => expect(espia).toHaveBeenCalledTimes(1));
    const cuerpo = espia.mock.calls[0]![1]?.body as FormData;
    expect(JSON.parse(cuerpo.get('declaraciones') as string)).toEqual([
      { accion: 'AGREGA' },
      { accion: 'REEMPLAZA', reemplazaDocumentoId: DOC1 },
    ]);
  });

  it('la lista de documentos a reemplazar muestra los vigentes con su nombre', async () => {
    montar();
    await elegir(pdf('nuevo.pdf'));
    await userEvent.selectOptions(screen.getByLabelText(/acción/i), 'REEMPLAZA');
    const lista = screen.getByLabelText(/documento que reemplaza/i);
    expect(within(lista).getByRole('option', { name: /solicitud\.pdf/ })).toBeInTheDocument();
    expect(within(lista).getByRole('option', { name: /voucher\.pdf/ })).toBeInTheDocument();
  });

  it('no envía si falta elegir archivos o el documento a reemplazar', async () => {
    montar();
    await enviar();
    expect(await screen.findByRole('alert')).toHaveTextContent(/elija al menos un archivo/i);
    await elegir(pdf('nuevo.pdf'));
    await userEvent.selectOptions(screen.getByLabelText(/acción/i), 'REEMPLAZA');
    await enviar();
    expect(await screen.findByRole('alert')).toHaveTextContent(/indique qué documento reemplaza/i);
    expect(espia).not.toHaveBeenCalled();
  });

  it('permite quitar un archivo antes de enviar', async () => {
    montar();
    await elegir(pdf('a.pdf'), pdf('b.pdf'));
    await userEvent.click(screen.getByRole('button', { name: 'Quitar a.pdf' }));
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument();
    expect(screen.getByText('b.pdf')).toBeInTheDocument();
  });

  it('un archivo rechazado se explica en español y se conservan los archivos elegidos', async () => {
    espia.mockResolvedValue(
      problema(422, { codigo: 'ARCHIVO_RECHAZADO', motivo: 'PDF_PROTEGIDO' }),
    );
    const { alSubsanar } = montar();
    await elegir(pdf('dni.pdf'), pdf('carta.pdf'));
    await enviar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/contraseña o protección/i);
    expect(alerta).not.toHaveTextContent('PDF_PROTEGIDO');
    expect(screen.getByText('dni.pdf')).toBeInTheDocument();
    expect(screen.getByText('carta.pdf')).toBeInTheDocument();
    expect(alSubsanar).not.toHaveBeenCalled();
    // Se puede reintentar: el mismo envío conserva la misma Idempotency-Key.
    espia.mockResolvedValue(respuestaFalsa(JSON.stringify(recibida), 201));
    await enviar();
    await waitFor(() => expect(alSubsanar).toHaveBeenCalled());
    const claves = espia.mock.calls.map(
      (c) => (c[1]?.headers as Record<string, string>)['Idempotency-Key'],
    );
    expect(claves[0]).toBe(claves[1]);
  });

  it.each([
    [401, { codigo: 'CONSULTA_NO_AUTORIZADA' }, /el código o la clave no son correctos/i],
    [429, { codigo: 'CONSULTA_BLOQUEADA' }, /demasiados intentos.*más tarde/i],
    [409, { codigo: 'SIN_OBSERVACION_VIGENTE' }, /ya no tiene una observación pendiente/i],
    [409, { codigo: 'EXPEDIENTE_ARCHIVADO' }, /está archivado/i],
    [409, { codigo: 'REEMPLAZO_NO_VIGENTE' }, /ya no es la versión vigente/i],
    [400, { codigo: 'ENTRADA_INVALIDA' }, /revise los archivos/i],
    [413, null, /demasiado grande/i],
  ])('el estado %i se muestra en español y sin códigos internos', async (estado, cuerpo, texto) => {
    espia.mockResolvedValue(problema(estado, cuerpo));
    montar();
    await elegir(pdf('dni.pdf'));
    await enviar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(texto);
    expect(alerta.textContent).not.toMatch(/[A-Z]{4,}_[A-Z_]+/);
    expect(screen.getByText('dni.pdf')).toBeInTheDocument();
  });

  it('muestra la confirmación con lo recibido tras el éxito', async () => {
    montar();
    await elegir(pdf('dni.pdf'));
    await enviar();
    expect(await screen.findByRole('status')).toHaveTextContent(/subsanación fue recibida/i);
    expect(screen.getByRole('status')).toHaveTextContent('dni.pdf');
  });

  it('no escribe la clave ni los archivos en la consola', async () => {
    montar();
    await elegir(pdf('dni.pdf'));
    await enviar();
    await screen.findByRole('status');
    for (const c of Object.values(consola)) {
      expect(JSON.stringify(c.mock.calls)).not.toContain(CLAVE);
      expect(JSON.stringify(c.mock.calls)).not.toContain('%PDF');
    }
  });
});
