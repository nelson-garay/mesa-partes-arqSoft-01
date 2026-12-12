// T097 — Archivar un expediente (005, historia 4; FR-031 a FR-040): el diálogo exige el motivo, usa una
// Idempotency-Key por diálogo y muestra el error del servidor; en el detalle, "Archivar" solo se
// ofrece si la preparación lo permite y un expediente archivado queda de solo lectura (RN-04).
import { jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { apiArchivo, type ArchivoDelExpediente, type PaginaArchivados } from '../src/api/archivo';
import { ErrorApi } from '../src/api/cliente';
import { apiDerivacion, type DerivacionVista, type DetalleParaArea } from '../src/api/derivacion';
import { apiRespuestas } from '../src/api/respuestas';
import type { SesionActual } from '../src/api/sesion';
import DialogoArchivar from '../src/componentes/DialogoArchivar';
import Archivados from '../src/paginas/archivo/Archivados';
import DetalleDerivacion from '../src/paginas/derivacion/DetalleDerivacion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';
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
  estado: 'RECIBIDA',
  recibida: { en: '2026-03-03T14:00:00.000Z', por: 'secretaria.uno' },
  cerrada: null,
  documento: null,
  ...extra,
});

const ARCHIVO: ArchivoDelExpediente = {
  expedienteId: EXP,
  archivadoEn: '2026-03-05T15:00:00.000Z',
  area: 'Secretaría Académica',
  archivadoPor: 'secretaria.uno',
  titulo: 'AREA',
  motivo: 'Trámite concluido.',
};

const expediente = (archivo: ArchivoDelExpediente | null = null): DetalleParaArea => ({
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
  archivo,
});

const sesion = (): ValorSesion => {
  const s: SesionActual = {
    usuario: {
      id: '0193a5c2-0000-7000-8000-0000000000ff',
      nombreUsuario: 'secretaria.uno',
      nombreCompleto: 'Secretaria Uno',
      rol: 'USUARIO_AREA',
      area: { id: SECRETARIA, nombre: 'Secretaría Académica' },
    },
    debeCambiarContrasena: false,
  };
  return {
    estado: 'autenticado',
    sesion: s,
    iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
    cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
    recargar: jest.fn<ValorSesion['recargar']>(),
  };
};

const espias = {
  archivar: jest.spyOn(apiArchivo, 'archivar'),
  preparacionArchivo: jest.spyOn(apiArchivo, 'preparacion'),
  archivados: jest.spyOn(apiArchivo, 'archivados'),
  derivacion: jest.spyOn(apiDerivacion, 'derivacion'),
  expediente: jest.spyOn(apiDerivacion, 'expediente'),
  recorrido: jest.spyOn(apiDerivacion, 'recorrido'),
  preparacion: jest.spyOn(apiDerivacion, 'preparacion'),
  listar: jest.spyOn(apiRespuestas, 'listar'),
  preparacionRespuesta: jest.spyOn(apiRespuestas, 'preparacion'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.derivacion.mockResolvedValue(derivacion());
  espias.expediente.mockResolvedValue(expediente());
  espias.recorrido.mockResolvedValue({
    codigo: 'EXP-2026-000001',
    completo: true,
    derivaciones: [],
  });
  espias.preparacion.mockResolvedValue({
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
  });
  espias.listar.mockResolvedValue([]);
  espias.preparacionRespuesta.mockResolvedValue({ puedeResponder: true, tieneCorreo: false });
  espias.preparacionArchivo.mockResolvedValue({ puedeArchivar: true, titulo: 'AREA' });
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

describe('DialogoArchivar', () => {
  const montar = (alArchivar = jest.fn(), alCerrar = jest.fn()) => {
    render(
      <DialogoArchivar
        expedienteId={EXP}
        codigo="EXP-2026-000001"
        alArchivar={alArchivar}
        alCerrar={alCerrar}
      />,
    );
    return { alArchivar, alCerrar };
  };

  test('el motivo es obligatorio: en blanco no se llama a la API', async () => {
    montar();
    await userEvent.type(screen.getByLabelText('Motivo'), '    ');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }));
    expect(await screen.findByText(/escriba el motivo/i)).toBeInTheDocument();
    expect(espias.archivar).not.toHaveBeenCalled();
  });

  test('avisa que el motivo queda en el historial y admite hasta 2000 caracteres', () => {
    montar();
    const aviso = screen.getByText(
      'No escriba datos personales: este texto queda en el historial.',
    );
    expect(screen.getByLabelText('Motivo')).toHaveAccessibleDescription(aviso.textContent ?? '');
    expect(screen.getByLabelText('Motivo')).toHaveAttribute('maxlength', '2000');
  });

  test('archiva con el motivo recortado y una Idempotency-Key', async () => {
    espias.archivar.mockResolvedValue(ARCHIVO);
    const { alArchivar } = montar();
    await userEvent.type(screen.getByLabelText('Motivo'), '  Trámite concluido.  ');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }));
    await waitFor(() => expect(alArchivar).toHaveBeenCalledWith(ARCHIVO));
    const [id, clave, cuerpo] = espias.archivar.mock.calls[0]!;
    expect(id).toBe(EXP);
    expect(clave).toMatch(/^[0-9a-f-]{36}$/);
    expect(cuerpo).toEqual({ motivo: 'Trámite concluido.' });
  });

  test('reintentar tras un fallo usa la misma Idempotency-Key', async () => {
    espias.archivar.mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce(ARCHIVO);
    const { alArchivar } = montar();
    await userEvent.type(screen.getByLabelText('Motivo'), 'Concluido.');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar archivo' }));
    await waitFor(() => expect(alArchivar).toHaveBeenCalled());
    expect(espias.archivar.mock.calls[0]![1]).toBe(espias.archivar.mock.calls[1]![1]);
  });

  test('muestra el mensaje del servidor y no cierra si el expediente ya está archivado', async () => {
    espias.archivar.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'EXPEDIENTE_ARCHIVADO',
        detail: 'El expediente ya está archivado.',
      }),
    );
    const { alArchivar } = montar();
    await userEvent.type(screen.getByLabelText('Motivo'), 'Concluido.');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }));
    expect(await screen.findByText(/ya está archivado/i)).toBeInTheDocument();
    expect(alArchivar).not.toHaveBeenCalled();
  });

  test('cancelar cierra sin llamar a la API', async () => {
    const { alCerrar } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alCerrar).toHaveBeenCalled();
    expect(espias.archivar).not.toHaveBeenCalled();
  });
});

describe('DetalleDerivacion: archivo', () => {
  const montar = () =>
    render(
      <ContextoSesion.Provider value={sesion()}>
        <MemoryRouter initialEntries={[`/derivacion/derivaciones/${D1}`]}>
          <Routes>
            <Route path="/derivacion/derivaciones/:id" element={<DetalleDerivacion />} />
          </Routes>
        </MemoryRouter>
      </ContextoSesion.Provider>,
    );

  test('"Archivar" se ofrece si la preparación lo permite y archiva con el diálogo', async () => {
    espias.archivar.mockResolvedValue(ARCHIVO);
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Archivar' }));
    espias.expediente.mockResolvedValue(expediente(ARCHIVO));
    espias.preparacionArchivo.mockResolvedValue({
      puedeArchivar: false,
      motivoNoPuede: 'YA_ARCHIVADO',
    });
    await userEvent.type(screen.getByLabelText('Motivo'), 'Trámite concluido.');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar archivo' }));
    expect(await screen.findByText(/se archivó/i)).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Archivo' })).toHaveTextContent(
      'Trámite concluido.',
    );
  });

  test('al confirmar la recepción se vuelve a preguntar: "Archivar" aparece sin recargar', async () => {
    espias.derivacion.mockResolvedValue(
      derivacion({ estado: 'PENDIENTE_RECEPCION', recibida: null }),
    );
    espias.preparacionArchivo.mockResolvedValue({
      puedeArchivar: false,
      motivoNoPuede: 'PENDIENTE_DE_RECEPCION',
    });
    jest.spyOn(apiDerivacion, 'confirmarRecepcion').mockResolvedValue(derivacion());
    montar();
    expect(await screen.findByText(/pendiente de recepción/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archivar' })).not.toBeInTheDocument();
    espias.preparacionArchivo.mockResolvedValue({ puedeArchivar: true, titulo: 'AREA' });
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar recepción' }));
    expect(await screen.findByRole('button', { name: 'Archivar' })).toBeInTheDocument();
  });

  test('no se ofrece si la preparación dice que no se puede, y se explica por qué', async () => {
    espias.preparacionArchivo.mockResolvedValue({
      puedeArchivar: false,
      motivoNoPuede: 'EXIGE_RESPUESTA',
    });
    montar();
    expect(await screen.findByText(/debe registrar una respuesta/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archivar' })).not.toBeInTheDocument();
  });

  test('un expediente archivado es de solo lectura: ninguna acción y se ve el archivo', async () => {
    espias.expediente.mockResolvedValue(expediente(ARCHIVO));
    espias.preparacionArchivo.mockResolvedValue({
      puedeArchivar: false,
      motivoNoPuede: 'YA_ARCHIVADO',
    });
    montar();
    expect(await screen.findByRole('region', { name: 'Archivo' })).toBeInTheDocument();
    for (const nombre of ['Archivar', 'Derivar', 'Responder', 'Devolver', 'Confirmar recepción']) {
      expect(screen.queryByRole('button', { name: nombre })).not.toBeInTheDocument();
    }
  });
});

describe('Archivados', () => {
  const pagina: PaginaArchivados = {
    total: 1,
    pagina: 1,
    tamanoPagina: 20,
    items: [
      {
        expedienteId: EXP,
        codigo: 'EXP-2026-000001',
        tipoTramite: 'Constancia de estudios',
        administrado: 'Ana Quispe',
        archivadoEn: '2026-03-05T15:00:00.000Z',
        area: 'Secretaría Académica',
        archivadoPor: 'secretaria.uno',
      },
    ],
  };

  const montar = (ruta = '/derivacion/archivados') =>
    render(
      <ContextoSesion.Provider value={sesion()}>
        <MemoryRouter initialEntries={[ruta]}>
          <Routes>
            <Route path="/derivacion/archivados" element={<Archivados />} />
          </Routes>
        </MemoryRouter>
      </ContextoSesion.Provider>,
    );

  test('lista los archivados del área', async () => {
    espias.archivados.mockResolvedValue(pagina);
    montar();
    expect(await screen.findByText('EXP-2026-000001')).toBeInTheDocument();
    expect(screen.getByText('Ana Quispe')).toBeInTheDocument();
    expect(espias.archivados).toHaveBeenCalledWith({ tamanoPagina: 20 });
  });

  test('los filtros de la dirección llegan a la API', async () => {
    espias.archivados.mockResolvedValue({ ...pagina, total: 0, items: [] });
    montar('/derivacion/archivados?codigo=EXP-2026&desde=2026-03-01&pagina=2');
    expect(await screen.findByText(/no hay expedientes archivados/i)).toBeInTheDocument();
    expect(espias.archivados).toHaveBeenCalledWith({
      codigo: 'EXP-2026',
      desde: '2026-03-01',
      pagina: 2,
      tamanoPagina: 20,
    });
  });
});
