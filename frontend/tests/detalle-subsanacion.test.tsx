// T086 — Detalle de la derivación tras una observación (004, historia 4; FR-028, FR-029; D2, D3):
// el área con derivación vigente ve la observación vigente (motivo, área, fecha y estado del aviso),
// la subsanación recibida y, por documento, si se agregó o reemplazó, cuál reemplazó y el acceso a la
// versión anterior. Sin acceso no hay contenido. Mesa de Partes no consulta nada de esto (FR-003).
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import { apiDerivacion, type DerivacionVista, type DetalleParaArea } from '../src/api/derivacion';
import { apiObservaciones, type ObservacionDelArea } from '../src/api/observaciones';
import { apiRespuestas } from '../src/api/respuestas';
import type { SesionActual } from '../src/api/sesion';
import DetalleDerivacion from '../src/paginas/derivacion/DetalleDerivacion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const EXP = '0193a5c2-0000-7000-8000-0000000000e1';
const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';
const SUBSANACION = '0193a5c2-0000-7000-8000-0000000000c1';
const DOC_SOLICITUD = '0193a5c2-0000-7000-8000-0000000000d1';
const DOC_DNI = '0193a5c2-0000-7000-8000-0000000000d2';
const DOC_NUEVA = '0193a5c2-0000-7000-8000-0000000000d3';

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

const vigente: ObservacionDelArea = {
  id: '0193a5c2-0000-7000-8000-0000000000f9',
  expedienteId: EXP,
  numero: 1,
  motivo: 'Falta la copia del DNI.',
  area: 'Secretaría Académica',
  registradaEn: '2026-12-14T15:00:00.000Z',
  aviso: { estado: 'ENVIADO' },
  vigente: true,
  subsanacion: null,
};

const subsanada: ObservacionDelArea = {
  ...vigente,
  vigente: false,
  subsanacion: {
    id: SUBSANACION,
    recibidaEn: '2026-12-15T16:30:00.000Z',
    documentos: [
      {
        id: DOC_NUEVA,
        orden: 1,
        accion: 'AGREGA',
        clase: 'DOCUMENTO',
        nombre: 'dni.pdf',
        tipoMime: 'application/pdf',
        tamanoBytes: 100,
        incorporadoEn: '2026-12-15T16:30:00.000Z',
        huella: 'a'.repeat(64),
        reemplaza: null,
      },
      {
        id: DOC_DNI,
        orden: 2,
        accion: 'REEMPLAZA',
        clase: 'SOLICITUD',
        nombre: 'solicitud-corregida.pdf',
        tipoMime: 'application/pdf',
        tamanoBytes: 200,
        incorporadoEn: '2026-12-15T16:30:00.000Z',
        huella: 'b'.repeat(64),
        reemplaza: { documentoId: DOC_SOLICITUD, origen: 'RECEPCION', nombre: 'solicitud.pdf' },
      },
    ],
  },
};

function sesionDe(rol: 'USUARIO_AREA' | 'OPERADOR_MESA_PARTES'): ValorSesion {
  return {
    estado: 'autenticado',
    sesion: {
      usuario: {
        id: '0193a5c2-0000-7000-8000-0000000000ff',
        nombreUsuario: 'persona.uno',
        nombreCompleto: 'Persona Uno',
        rol,
        area: { id: SECRETARIA, nombre: 'Secretaría Académica' },
      },
      debeCambiarContrasena: false,
    } as SesionActual,
    iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
    cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
    recargar: jest.fn<ValorSesion['recargar']>(),
  };
}

const espias = {
  derivacion: jest.spyOn(apiDerivacion, 'derivacion'),
  expediente: jest.spyOn(apiDerivacion, 'expediente'),
  recorrido: jest.spyOn(apiDerivacion, 'recorrido'),
  preparacionDerivar: jest.spyOn(apiDerivacion, 'preparacion'),
  descargarOriginal: jest.spyOn(apiDerivacion, 'descargarDocumento'),
  listarRespuestas: jest.spyOn(apiRespuestas, 'listar'),
  preparacionRespuesta: jest.spyOn(apiRespuestas, 'preparacion'),
  preparacion: jest.spyOn(apiObservaciones, 'preparacion'),
  listar: jest.spyOn(apiObservaciones, 'listar'),
  descargar: jest.spyOn(apiObservaciones, 'descargarDocumento'),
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
  espias.listarRespuestas.mockResolvedValue([]);
  espias.preparacionRespuesta.mockResolvedValue({ puedeResponder: false });
  espias.preparacion.mockResolvedValue({ puedeObservar: false, motivo: 'OBSERVACION_YA_VIGENTE' });
  espias.listar.mockResolvedValue([subsanada]);
  espias.descargar.mockResolvedValue(new Blob(['%PDF']));
  espias.descargarOriginal.mockResolvedValue(new Blob(['%PDF']));
  URL.createObjectURL = jest.fn(() => 'blob:prueba');
  URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = jest.fn();
});
afterAll(() => {
  for (const e of Object.values(espias)) e.mockRestore();
});

const montar = (rol: 'USUARIO_AREA' | 'OPERADOR_MESA_PARTES' = 'USUARIO_AREA') =>
  render(
    <ContextoSesion.Provider value={sesionDe(rol)}>
      <MemoryRouter initialEntries={[`/derivacion/derivaciones/${D1}`]}>
        <Routes>
          <Route path="/derivacion/derivaciones/:id" element={<DetalleDerivacion />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );

describe('DetalleDerivacion: observación y subsanación', () => {
  it('muestra la observación vigente con su motivo, el área, la fecha y el estado del aviso', async () => {
    espias.listar.mockResolvedValue([vigente]);
    montar();
    const seccion = await screen.findByRole('region', { name: 'Observación' });
    expect(within(seccion).getByText('Falta la copia del DNI.')).toBeInTheDocument();
    expect(within(seccion).getByText(/Secretaría Académica/)).toBeInTheDocument();
    expect(within(seccion).getByText(/vigente/i)).toBeInTheDocument();
    expect(within(seccion).getByText(/Aviso al administrado: enviado/)).toBeInTheDocument();
    expect(within(seccion).queryByText(/Subsanación recibida/)).not.toBeInTheDocument();
  });

  it('tras la subsanación muestra la recepción y, por documento, si agrega o reemplaza', async () => {
    montar();
    const seccion = await screen.findByRole('region', { name: 'Observación' });
    expect(within(seccion).getByText(/Subsanación recibida el/)).toBeInTheDocument();
    const agrega = within(seccion).getByText('dni.pdf').closest('li')!;
    expect(agrega).toHaveTextContent('Agrega');
    const reemplaza = within(seccion).getByText('solicitud-corregida.pdf').closest('li')!;
    expect(reemplaza).toHaveTextContent('Reemplaza a solicitud.pdf');
    // El motivo sigue visible, ya subsanada.
    expect(within(seccion).getByText('Falta la copia del DNI.')).toBeInTheDocument();
  });

  it('descarga la versión anterior original por la ruta de Derivación', async () => {
    montar();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Descargar versión anterior solicitud.pdf' }),
    );
    await waitFor(() => expect(espias.descargarOriginal).toHaveBeenCalledWith(EXP, DOC_SOLICITUD));
    expect(espias.descargar).not.toHaveBeenCalled();
  });

  it('descarga una versión de subsanación por la ruta de Observaciones', async () => {
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Descargar dni.pdf' }));
    await waitFor(() => expect(espias.descargar).toHaveBeenCalledWith(EXP, SUBSANACION, DOC_NUEVA));
  });

  it('si la versión anterior viene de otra subsanación, la pide con la subsanación que la trajo', async () => {
    const primera: ObservacionDelArea = {
      ...subsanada,
      id: '0193a5c2-0000-7000-8000-0000000000f1',
      numero: 1,
      subsanacion: {
        id: '0193a5c2-0000-7000-8000-0000000000c0',
        recibidaEn: '2026-12-15T10:00:00.000Z',
        documentos: [
          { ...subsanada.subsanacion!.documentos[0]!, id: DOC_DNI, nombre: 'anterior.pdf' },
        ],
      },
    };
    const segunda: ObservacionDelArea = {
      ...subsanada,
      numero: 2,
      subsanacion: {
        ...subsanada.subsanacion!,
        documentos: [
          {
            ...subsanada.subsanacion!.documentos[1]!,
            id: DOC_NUEVA,
            reemplaza: { documentoId: DOC_DNI, origen: 'SUBSANACION', nombre: 'anterior.pdf' },
          },
        ],
      },
    };
    espias.listar.mockResolvedValue([segunda, primera]);
    montar();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Descargar versión anterior anterior.pdf' }),
    );
    await waitFor(() =>
      expect(espias.descargar).toHaveBeenCalledWith(
        EXP,
        '0193a5c2-0000-7000-8000-0000000000c0',
        DOC_DNI,
      ),
    );
  });

  it('avisa si el documento no coincide con su huella y no descarga', async () => {
    espias.descargar.mockRejectedValue(
      new ErrorApi(409, {
        type: 'x',
        title: 'x',
        status: 409,
        codigo: 'DOCUMENTO_ALTERADO',
        detail: 'x',
      }),
    );
    montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Descargar dni.pdf' }));
    expect(await screen.findByText(/no coincide con su huella/i)).toBeInTheDocument();
  });

  it('sin acceso no hay contenido de observaciones', async () => {
    espias.expediente.mockRejectedValue(
      new ErrorApi(403, {
        type: 'x',
        title: 'x',
        status: 403,
        codigo: 'ACCESO_DENEGADO',
        detail: 'x',
      }),
    );
    espias.listar.mockRejectedValue(
      new ErrorApi(403, {
        type: 'x',
        title: 'x',
        status: 403,
        codigo: 'ACCESO_DENEGADO',
        detail: 'x',
      }),
    );
    montar();
    expect(await screen.findByText(/ya no tiene este expediente/i)).toBeInTheDocument();
    await waitFor(() => expect(espias.listar).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Observación' })).not.toBeInTheDocument();
    expect(screen.queryByText('Falta la copia del DNI.')).not.toBeInTheDocument();
  });

  it('sin observaciones no se muestra la sección', async () => {
    espias.listar.mockResolvedValue([]);
    montar();
    await screen.findByText('Emitir la constancia.');
    await waitFor(() => expect(espias.listar).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Observación' })).not.toBeInTheDocument();
  });

  it('Mesa de Partes no consulta las observaciones del área (FR-003)', async () => {
    montar('OPERADOR_MESA_PARTES');
    await screen.findByText('Emitir la constancia.');
    expect(espias.listar).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Observación' })).not.toBeInTheDocument();
  });
});
