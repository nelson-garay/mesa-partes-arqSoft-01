// T097 — Bandeja del operador y detalle del expediente (US3; FR-020, FR-024 a FR-026; H3-E1 a
// H3-E6): los pendientes en el orden que entrega el servidor, filtros en la dirección, ninguna
// acción de rechazo, descarga con aviso para TI si el documento está alterado, revisión, envíos
// fallidos con su causa y reenvío solo de los FALLIDO.
// T045 (003) — pestaña "Por derivar", botón "Derivar" y sin "Descargar" si no están disponibles.
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import { apiPublico } from '../src/api/publico';
import { apiDerivacion } from '../src/api/derivacion';
import {
  apiRecepcion,
  type DetalleExpediente as Detalle,
  type ItemBandeja,
} from '../src/api/recepcion';
import type { SesionActual } from '../src/api/sesion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';
import Bandeja from '../src/paginas/recepcion/Bandeja';
import DetalleExpediente from '../src/paginas/recepcion/DetalleExpediente';

const ID1 = '0193a5c2-0000-7000-8000-0000000000e1';
const ID2 = '0193a5c2-0000-7000-8000-0000000000e2';
const DOC = '0193a5c2-0000-7000-8000-0000000000d1';

const item = (id: string, codigo: string, extra: Partial<ItemBandeja> = {}): ItemBandeja => ({
  id,
  codigo,
  canal: 'VIRTUAL',
  recibidoEn: '2026-03-02T15:00:00.000Z',
  tipoTramite: 'Constancia de Estudios',
  claseDocumento: null,
  administrado: 'Ana Quispe',
  revisado: false,
  derivado: false,
  ...extra,
});

const detalle = (extra: Partial<Detalle> = {}): Detalle => ({
  id: ID1,
  codigo: 'EXP-2026-000001',
  canal: 'VIRTUAL',
  recibidoEn: '2026-03-02T15:00:00.000Z',
  fechaPresentacion: '2026-03-02',
  condiciones: {
    condicionId: '0193a5c2-0000-7000-8000-0000000000c1',
    numeroVersion: 2,
    nombreTipo: 'Constancia de Estudios',
    requisitos: ['Solicitud dirigida al Director'],
    costo: '0.00',
    gratuito: true,
    plazoDiasHabiles: 3,
  },
  administrado: 'Ana Quispe',
  documentos: [
    {
      id: DOC,
      clase: 'SOLICITUD',
      nombre: 'solicitud.pdf',
      tipo: 'application/pdf',
      tamanoBytes: 10,
      huella: 'a'.repeat(64),
      incorporadoEn: '2026-03-02T15:00:00.000Z',
    },
  ],
  sinVoucher: false,
  datosAdministrado: {
    tipoDocumento: 'DNI',
    numeroDocumento: '12345678',
    nombres: 'Ana',
    apellidos: 'Quispe',
    correo: 'ana@correo.pe',
    correoVerificado: true,
    telefono: null,
    razonSocial: null,
    ruc: null,
  },
  revision: { revisado: false, revisadoEn: null, revisadoPor: null },
  envios: [],
  derivado: false,
  derivadoEn: null,
  documentosDisponibles: true,
  ...extra,
});

const envio = (id: string, estado: 'PENDIENTE' | 'ENVIADO' | 'FALLIDO', causa: string | null) => ({
  id,
  estado,
  intentos: 3,
  ultimoError: estado === 'FALLIDO' ? '550 rechazado' : null,
  causa: causa as 'DESTINATARIO' | null,
  creadoEn: '2026-03-02T15:00:05.000Z',
  enviadoEn: estado === 'ENVIADO' ? '2026-03-02T15:00:09.000Z' : null,
  fallidoEn: estado === 'FALLIDO' ? '2026-03-02T15:01:09.000Z' : null,
  incluyeClave: true,
});

const sesion: SesionActual = {
  usuario: {
    id: '0193a5c2-0000-7000-8000-0000000000ff',
    nombreUsuario: 'operador.uno',
    nombreCompleto: 'Operadora Uno',
    rol: 'OPERADOR_MESA_PARTES',
    area: { id: '0193a5c2-0000-7000-8000-0000000000a2', nombre: 'Mesa de Partes' },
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
  bandeja: jest.spyOn(apiRecepcion, 'bandeja'),
  detalle: jest.spyOn(apiRecepcion, 'detalle'),
  descargar: jest.spyOn(apiRecepcion, 'descargarDocumento'),
  revisado: jest.spyOn(apiRecepcion, 'marcarRevisado'),
  reenviar: jest.spyOn(apiRecepcion, 'reenviar'),
  reimprimir: jest.spyOn(apiRecepcion, 'reimprimirCargo'),
  tipos: jest.spyOn(apiPublico, 'tipos'),
  preparacion: jest.spyOn(apiDerivacion, 'preparacion'),
  recorrido: jest.spyOn(apiDerivacion, 'recorrido'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.tipos.mockResolvedValue([]);
  espias.recorrido.mockResolvedValue({
    codigo: 'EXP-2026-000001',
    completo: true,
    derivaciones: [],
  });
  URL.createObjectURL = jest.fn(() => 'blob:prueba');
  URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = jest.fn();
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

function Ubicacion() {
  const u = useLocation();
  return <output data-testid="ubicacion">{u.pathname + u.search}</output>;
}

function montar(entrada: string) {
  return render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter initialEntries={[entrada]}>
        <Ubicacion />
        <Routes>
          <Route path="/recepcion/bandeja" element={<Bandeja />} />
          <Route path="/recepcion/expedientes/:id" element={<DetalleExpediente />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

describe('Bandeja', () => {
  test('muestra los pendientes en el orden del servidor y enlaza al detalle', async () => {
    espias.bandeja.mockResolvedValue({
      total: 2,
      elementos: [item(ID1, 'EXP-2026-000001'), item(ID2, 'EXP-2026-000002')],
    });
    montar('/recepcion/bandeja');
    const filas = await screen.findAllByRole('row');
    // Encabezado + 2 filas, del más antiguo al más reciente.
    expect(within(filas[1]!).getByRole('link', { name: 'EXP-2026-000001' })).toHaveAttribute(
      'href',
      `/recepcion/expedientes/${ID1}`,
    );
    expect(within(filas[2]!).getByRole('link', { name: 'EXP-2026-000002' })).toBeInTheDocument();
    expect(espias.bandeja.mock.calls[0]![0]).toMatchObject({});
    expect(screen.getByText(/del más antiguo al más reciente/i)).toBeInTheDocument();
    expect(within(filas[1]!).getByText('Pendiente')).toBeInTheDocument();
  });

  test('los filtros de la dirección se aplican y los cambios quedan en la dirección', async () => {
    espias.bandeja.mockResolvedValue({ total: 0, elementos: [] });
    montar('/recepcion/bandeja?revision=TODOS&codigo=EXP-2026&desde=2026-03-01');
    await waitFor(() => expect(espias.bandeja).toHaveBeenCalled());
    expect(espias.bandeja.mock.calls[0]![0]).toMatchObject({
      revision: 'TODOS',
      codigo: 'EXP-2026',
      desde: '2026-03-01',
    });
    expect(screen.getByLabelText('Revisión')).toHaveValue('TODOS');
    expect(screen.getByLabelText('Código')).toHaveValue('EXP-2026');

    await userEvent.selectOptions(screen.getByLabelText('Canal'), 'PRESENCIAL');
    await waitFor(() =>
      expect(screen.getByTestId('ubicacion').textContent).toContain('canal=PRESENCIAL'),
    );
    await waitFor(() =>
      expect(espias.bandeja.mock.calls.at(-1)![0]).toMatchObject({ canal: 'PRESENCIAL' }),
    );
  });

  test('sin ingresos pendientes lo dice', async () => {
    espias.bandeja.mockResolvedValue({ total: 0, elementos: [] });
    montar('/recepcion/bandeja');
    expect(await screen.findByText(/no hay ingresos/i)).toBeInTheDocument();
  });

  test('no hay acciones de rechazo, devolución ni eliminación (FR-012)', async () => {
    espias.bandeja.mockResolvedValue({ total: 1, elementos: [item(ID1, 'EXP-2026-000001')] });
    montar('/recepcion/bandeja');
    await screen.findByRole('link', { name: 'EXP-2026-000001' });
    expect(
      screen.queryByRole('button', { name: /rechaz|devolv|elimin|borrar|observ/i }),
    ).not.toBeInTheDocument();
  });

  test('un error del servidor se informa', async () => {
    espias.bandeja.mockRejectedValue(
      new ErrorApi(403, { status: 403, codigo: 'ACCESO_DENEGADO', detail: 'Sin permiso' }),
    );
    montar('/recepcion/bandeja');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Su rol no permite usar esta función.',
    );
  });
});

describe('Detalle del expediente', () => {
  test('muestra los datos, el correo verificado y los documentos', async () => {
    espias.detalle.mockResolvedValue(detalle());
    montar(`/recepcion/expedientes/${ID1}`);
    expect(await screen.findByText('EXP-2026-000001')).toBeInTheDocument();
    expect(screen.getByText('12345678')).toBeInTheDocument();
    expect(screen.getByText('ana@correo.pe')).toBeInTheDocument();
    expect(screen.getByText(/correo verificado/i)).toBeInTheDocument();
    expect(screen.getByText('solicitud.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rechaz|devolv|elimin|borrar/i })).toBeNull();
  });

  test('descargar un documento lo entrega al navegador', async () => {
    espias.detalle.mockResolvedValue(detalle());
    espias.descargar.mockResolvedValue(new Blob(['%PDF']));
    montar(`/recepcion/expedientes/${ID1}`);
    await userEvent.click(await screen.findByRole('button', { name: /Descargar solicitud\.pdf/ }));
    await waitFor(() => expect(espias.descargar).toHaveBeenCalledWith(ID1, DOC));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  test('un documento alterado avisa que debe avisarse a TI y no se descarga nada', async () => {
    espias.detalle.mockResolvedValue(detalle());
    espias.descargar.mockRejectedValue(
      new ErrorApi(500, { status: 500, codigo: 'DOCUMENTO_ALTERADO', detail: 'x' }),
    );
    montar(`/recepcion/expedientes/${ID1}`);
    await userEvent.click(await screen.findByRole('button', { name: /Descargar solicitud\.pdf/ }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/no coincide con su huella|falta/i);
    expect(alerta).toHaveTextContent(/avise al personal de TI/i);
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  test('marcar como revisado: solo en los virtuales pendientes; después muestra quién', async () => {
    espias.detalle.mockResolvedValueOnce(detalle()).mockResolvedValueOnce(
      detalle({
        revision: {
          revisado: true,
          revisadoEn: '2026-03-02T16:00:00.000Z',
          revisadoPor: 'operador.uno',
        },
      }),
    );
    espias.revisado.mockResolvedValue(undefined);
    montar(`/recepcion/expedientes/${ID1}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como revisado' }));
    await waitFor(() => expect(espias.revisado).toHaveBeenCalledWith(ID1));
    expect(await screen.findByText(/Revisado por operador\.uno/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar como revisado' })).toBeNull();
  });

  test('un ingreso presencial no ofrece la revisión', async () => {
    espias.detalle.mockResolvedValue(detalle({ canal: 'PRESENCIAL', revision: null }));
    montar(`/recepcion/expedientes/${ID1}`);
    await screen.findByText('EXP-2026-000001');
    expect(screen.queryByRole('button', { name: 'Marcar como revisado' })).toBeNull();
  });

  test('un envío FALLIDO muestra su causa y se puede reenviar; uno ENVIADO no', async () => {
    const fallido = envio('0193a5c2-0000-7000-8000-0000000000f1', 'FALLIDO', 'DESTINATARIO');
    const enviado = envio('0193a5c2-0000-7000-8000-0000000000f2', 'ENVIADO', null);
    espias.detalle.mockResolvedValue(detalle({ envios: [fallido, enviado] }));
    espias.reenviar.mockResolvedValue({ ...fallido, id: 'nuevo', estado: 'PENDIENTE' });
    montar(`/recepcion/expedientes/${ID1}`);
    const tabla = await screen.findByRole('table', { name: /envíos de correo/i });
    const botones = within(tabla).getAllByRole('button', { name: 'Reenviar' });
    expect(botones).toHaveLength(1);
    expect(within(tabla).getByText(/rechazó la dirección/i)).toBeInTheDocument();
    await userEvent.click(botones[0]!);
    await waitFor(() => expect(espias.reenviar).toHaveBeenCalledWith(ID1, fallido.id));
  });

  test('la causa CONFIGURACION dice que debe avisarse a TI', async () => {
    espias.detalle.mockResolvedValue(
      detalle({
        envios: [envio('0193a5c2-0000-7000-8000-0000000000f3', 'FALLIDO', 'CONFIGURACION')],
      }),
    );
    montar(`/recepcion/expedientes/${ID1}`);
    expect(
      await screen.findByText('Problema del servidor de correo: avise a TI'),
    ).toBeInTheDocument();
  });

  test('reimprimir el cargo pide el PDF sin la clave', async () => {
    espias.detalle.mockResolvedValue(detalle());
    espias.reimprimir.mockResolvedValue(new Blob(['%PDF']));
    montar(`/recepcion/expedientes/${ID1}`);
    await userEvent.click(await screen.findByRole('button', { name: /Reimprimir cargo/ }));
    await waitFor(() => expect(espias.reimprimir).toHaveBeenCalledWith(ID1));
  });

  test('un expediente que no existe se informa', async () => {
    espias.detalle.mockRejectedValue(
      new ErrorApi(404, {
        status: 404,
        codigo: 'EXPEDIENTE_NO_ENCONTRADO',
        detail: 'No se encontró el expediente.',
      }),
    );
    montar(`/recepcion/expedientes/${ID1}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontró el expediente.');
  });
});

describe('Derivación en la bandeja y el detalle (003)', () => {
  const preparacion = {
    expedienteId: ID1,
    codigo: 'EXP-2026-000001',
    puedeDerivar: true,
    motivoNoPuede: null,
    desdeDerivacionId: null,
    esIngreso: true,
    revisionPendiente: true,
    areaSugerida: null,
    avisoSugerencia: null,
    admiteVariosDestinos: false,
    finalidadesPermitidas: ['ATENCION' as const, 'CONOCIMIENTO' as const],
    areasActivas: [],
  };

  test('la pestaña "Por derivar" pide los dos canales, sin importar la revisión', async () => {
    espias.bandeja.mockResolvedValue({ total: 1, elementos: [item(ID1, 'EXP-2026-000001')] });
    montar('/recepcion/bandeja');
    await userEvent.click(await screen.findByRole('button', { name: 'Por derivar' }));
    await waitFor(() =>
      expect(espias.bandeja.mock.calls.at(-1)![0]).toMatchObject({
        derivacion: 'PENDIENTE',
        canal: 'TODOS',
        revision: 'TODOS',
      }),
    );
    expect(screen.getByRole('button', { name: 'Por derivar' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('"Derivar" abre el diálogo de ese expediente', async () => {
    espias.bandeja.mockResolvedValue({ total: 1, elementos: [item(ID1, 'EXP-2026-000001')] });
    espias.preparacion.mockResolvedValue(preparacion);
    montar('/recepcion/bandeja?derivacion=PENDIENTE&canal=TODOS&revision=TODOS');
    await userEvent.click(await screen.findByRole('button', { name: 'Derivar EXP-2026-000001' }));
    expect(
      await screen.findByRole('dialog', { name: 'Derivar EXP-2026-000001' }),
    ).toBeInTheDocument();
    expect(espias.preparacion).toHaveBeenCalledWith(ID1);
  });

  test('un expediente sin derivar ofrece "Derivar" en su detalle', async () => {
    espias.detalle.mockResolvedValue(detalle());
    espias.preparacion.mockResolvedValue(preparacion);
    montar(`/recepcion/expedientes/${ID1}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Derivar' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  test('si los documentos no están disponibles, se listan sin "Descargar" y se explica', async () => {
    espias.detalle.mockResolvedValue(
      detalle({
        derivado: true,
        derivadoEn: '2026-03-02T16:00:00.000Z',
        documentosDisponibles: false,
      }),
    );
    montar(`/recepcion/expedientes/${ID1}`);
    expect(await screen.findByText('solicitud.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Descargar/ })).toBeNull();
    expect(screen.getByText(/ya fue derivado.*no puede descargar/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Derivar' })).toBeNull();
  });

  // T129 (historia 3): Mesa de Partes ve siempre el recorrido del expediente (FR-027).
  test('muestra el recorrido del expediente con cada derivación', async () => {
    espias.detalle.mockResolvedValue(
      detalle({ derivado: true, derivadoEn: '2026-03-02T16:00:00.000Z' }),
    );
    espias.recorrido.mockResolvedValue({
      codigo: 'EXP-2026-000001',
      completo: true,
      derivaciones: [
        {
          id: '0193a5c2-0000-7000-8000-0000000000b1',
          operacionId: '0193a5c2-0000-7000-8000-0000000000c0',
          expedienteId: ID1,
          expedienteCodigo: 'EXP-2026-000001',
          areaOrigen: { id: 'a', nombre: 'Mesa de Partes' },
          areaDestino: { id: 'b', nombre: 'Secretaría Académica' },
          responsable: { nombreUsuario: 'operador.uno', rol: 'OPERADOR_MESA_PARTES' },
          creadaEn: '2026-03-02T16:00:00.000Z',
          indicaciones: 'Emitir la constancia.',
          finalidad: 'ATENCION',
          esDevolucion: false,
          devuelveId: null,
          derivaDesdeId: null,
          estado: 'PENDIENTE_RECEPCION',
          recibida: null,
          cerrada: null,
          documento: null,
        },
      ],
    });
    montar(`/recepcion/expedientes/${ID1}`);
    expect(await screen.findByRole('heading', { name: 'Recorrido' })).toBeInTheDocument();
    expect(await screen.findByText('Emitir la constancia.')).toBeInTheDocument();
    expect(espias.recorrido).toHaveBeenCalledWith(ID1);
  });
});
