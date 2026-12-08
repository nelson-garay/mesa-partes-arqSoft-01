// T085 — Componentes del registro presencial (FR-008, FR-010 a FR-012, FR-017, FR-019; H2-E1 a
// H2-E4): el aviso de finalidad antes de los datos, el correo opcional, el tipo del catálogo o
// "Documento fuera del catálogo", la razón social y el RUC juntos, el aviso de "sin voucher" que
// no impide el registro, ningún campo de fecha ni de hora y el cargo listo para imprimir.
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import {
  apiPublico,
  type AdjuntoTemporal,
  type RegistroConClave,
  type TipoTramitePublico,
} from '../src/api/publico';
import { apiRecepcion } from '../src/api/recepcion';
import type { SesionActual } from '../src/api/sesion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';
import RegistroPresencial from '../src/paginas/recepcion/RegistroPresencial';

const GRATIS: TipoTramitePublico = {
  id: '0193a5c2-0000-7000-8000-000000000001',
  nombre: 'Constancia de Estudios',
  requisitos: ['Solicitud dirigida al Director'],
  costo: '0.00',
  gratuito: true,
  plazoDiasHabiles: 3,
};
const CON_COSTO: TipoTramitePublico = {
  ...GRATIS,
  id: '0193a5c2-0000-7000-8000-000000000002',
  nombre: 'Duplicado de Diploma',
  costo: '15.00',
  gratuito: false,
};

const CARGO: RegistroConClave = {
  id: '0193a5c2-0000-7000-8000-0000000000e1',
  codigo: 'EXP-2026-000007',
  canal: 'PRESENCIAL',
  recibidoEn: '2026-03-02T15:00:00.000Z',
  fechaPresentacion: '2026-03-02',
  condiciones: {
    condicionId: '0193a5c2-0000-7000-8000-0000000000c1',
    numeroVersion: 1,
    nombreTipo: GRATIS.nombre,
    requisitos: [],
    costo: '0.00',
    gratuito: true,
    plazoDiasHabiles: 3,
  },
  administrado: 'Luis Huamán Torres',
  documentos: [
    {
      id: '0193a5c2-0000-7000-8000-0000000000d1',
      clase: 'DIGITALIZADO',
      nombre: 'escaneo.pdf',
      tipo: 'application/pdf',
      tamanoBytes: 5,
      huella: 'a'.repeat(64),
      incorporadoEn: '2026-03-02T15:00:00.000Z',
    },
  ],
  sinVoucher: false,
  claveConsulta: 'ABCD-EFGH-JKMN',
};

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

const adjunto = (id: string, clase: AdjuntoTemporal['clase'], nombre: string): AdjuntoTemporal => ({
  id,
  clase,
  nombre,
  tipo: 'application/pdf',
  tamanoBytes: 5,
  huella: 'b'.repeat(64),
  expiraEn: '2026-03-02T17:00:00.000Z',
});

const espias = {
  tipos: jest.spyOn(apiPublico, 'tipos'),
  aviso: jest.spyOn(apiPublico, 'aviso'),
  subirAdjunto: jest.spyOn(apiRecepcion, 'subirAdjunto'),
  registrar: jest.spyOn(apiRecepcion, 'registrar'),
  cargoConClave: jest.spyOn(apiRecepcion, 'cargoConClave'),
  reimprimirCargo: jest.spyOn(apiRecepcion, 'reimprimirCargo'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.tipos.mockResolvedValue([GRATIS, CON_COSTO]);
  espias.aviso.mockResolvedValue({
    texto: 'Primer párrafo del aviso.\n\nSegundo párrafo del aviso.',
    pendienteValidacion: true,
  });
  let n = 0;
  espias.subirAdjunto.mockImplementation((clase, archivo) =>
    Promise.resolve(adjunto(`0193a5c2-0000-7000-8000-00000000f00${++n}`, clase, archivo.name)),
  );
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

function montar() {
  return render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter initialEntries={['/recepcion/registro']}>
        <Routes>
          <Route path="/recepcion/registro" element={<RegistroPresencial />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

const escaneo = (nombre = 'escaneo.pdf') =>
  new File(['%PDF-1.7'], nombre, { type: 'application/pdf' });

async function elegirTipo(nombre: string) {
  // El catálogo llega por red: la opción aparece cuando termina de cargar.
  await screen.findByRole('option', { name: nombre });
  await userEvent.selectOptions(screen.getByLabelText('Tipo de trámite'), nombre);
}

async function llenarDatos() {
  await userEvent.type(await screen.findByLabelText('Número de documento'), '45678912');
  await userEvent.type(screen.getByLabelText('Nombres'), 'Luis');
  await userEvent.type(screen.getByLabelText('Apellidos'), 'Huamán Torres');
}

async function adjuntarEscaneo() {
  await userEvent.upload(screen.getByLabelText(/Documentos digitalizados/), escaneo());
  await screen.findByText('escaneo.pdf');
}

const registrar = () => userEvent.click(screen.getByRole('button', { name: 'Registrar ingreso' }));

describe('Registro presencial', () => {
  test('el aviso de finalidad va antes de los datos y lleva la marca de pendiente', async () => {
    montar();
    const aviso = await screen.findByRole('region', { name: /finalidad del tratamiento/i });
    await within(aviso).findByText('Primer párrafo del aviso.');
    expect(
      within(aviso).getByText('Texto pendiente de validación institucional'),
    ).toBeInTheDocument();
    const numero = screen.getByLabelText('Número de documento');
    expect(aviso.compareDocumentPosition(numero) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('no pide fecha ni hora de recepción: las pone el sistema', async () => {
    montar();
    await screen.findByLabelText('Tipo de trámite');
    expect(screen.queryByLabelText(/fecha/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/hora/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/fecha y la hora de recepción las registra el sistema/i),
    ).toBeInTheDocument();
  });

  test('sin correo: se registra, el correo es opcional y llega sin ese campo', async () => {
    espias.registrar.mockResolvedValue(CARGO);
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await adjuntarEscaneo();
    expect(screen.getByLabelText('Correo electrónico (opcional)')).toBeInTheDocument();
    await registrar();

    await screen.findByRole('heading', { name: 'Ingreso registrado' });
    const [clave, cuerpo] = espias.registrar.mock.calls[0]!;
    expect(clave).toMatch(/^[0-9a-f-]{36}$/);
    expect(cuerpo.administrado).not.toHaveProperty('correo');
    expect(cuerpo).toMatchObject({
      ingreso: { tipoTramiteId: GRATIS.id },
      administrado: {
        tipoDocumento: 'DNI',
        numeroDocumento: '45678912',
        aceptaTratamientoDatos: true,
      },
      adjuntos: [expect.any(String)],
    });
    expect(cuerpo).not.toHaveProperty('recibidoEn');
    expect(cuerpo).not.toHaveProperty('fechaPresentacion');
  });

  test('con correo, lo envía', async () => {
    espias.registrar.mockResolvedValue(CARGO);
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await userEvent.type(screen.getByLabelText('Correo electrónico (opcional)'), 'luis@correo.pe');
    await adjuntarEscaneo();
    await registrar();
    await screen.findByRole('heading', { name: 'Ingreso registrado' });
    expect(espias.registrar.mock.calls[0]![1].administrado).toMatchObject({
      correo: 'luis@correo.pe',
    });
  });

  test('"Documento fuera del catálogo" pide clase y asunto, y la razón social con el RUC juntos', async () => {
    espias.registrar.mockResolvedValue({
      ...CARGO,
      condiciones: undefined,
      claseDocumento: 'OFICIO',
      asunto: 'Oficio múltiple 045',
    });
    montar();
    await elegirTipo('Documento fuera del catálogo');
    await userEvent.selectOptions(screen.getByLabelText('Clase de documento'), 'Oficio');
    await userEvent.type(screen.getByLabelText('Asunto'), 'Oficio múltiple 045');
    await llenarDatos();
    await userEvent.click(screen.getByLabelText(/en nombre de una entidad/i));
    await userEvent.type(screen.getByLabelText('Razón social'), 'Municipalidad de Huamanga');
    await adjuntarEscaneo();
    await registrar();
    expect(await screen.findByText('Indique la razón social y el RUC juntos.')).toBeInTheDocument();
    expect(espias.registrar).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('RUC'), '20123456789');
    await registrar();
    await screen.findByRole('heading', { name: 'Ingreso registrado' });
    expect(espias.registrar.mock.calls[0]![1]).toMatchObject({
      ingreso: { claseDocumento: 'OFICIO', asunto: 'Oficio múltiple 045' },
      administrado: { entidad: { razonSocial: 'Municipalidad de Huamanga', ruc: '20123456789' } },
    });
  });

  test('con costo y sin voucher avisa "sin voucher" pero no impide el registro (FR-012)', async () => {
    espias.registrar.mockResolvedValue({ ...CARGO, sinVoucher: true });
    montar();
    await elegirTipo(CON_COSTO.nombre);
    await llenarDatos();
    await adjuntarEscaneo();
    expect(screen.getByText(/Recibido sin voucher/)).toBeInTheDocument();
    await registrar();
    await screen.findByRole('heading', { name: 'Ingreso registrado' });
    expect(espias.registrar).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(/Recibido sin voucher/).length).toBeGreaterThan(0);
  });

  test('con voucher adjunto ya no avisa', async () => {
    montar();
    await elegirTipo(CON_COSTO.nombre);
    await userEvent.upload(screen.getByLabelText(/Voucher de pago/), escaneo('voucher.pdf'));
    await screen.findByText('voucher.pdf');
    expect(screen.queryByText(/Recibido sin voucher/)).not.toBeInTheDocument();
  });

  test('sin documentos no se registra', async () => {
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await registrar();
    expect(await screen.findByText(/Adjunte al menos un documento/)).toBeInTheDocument();
    expect(espias.registrar).not.toHaveBeenCalled();
  });

  test('un doble clic registra una sola vez', async () => {
    espias.registrar.mockResolvedValue(CARGO);
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await adjuntarEscaneo();
    const boton = screen.getByRole('button', { name: 'Registrar ingreso' });
    await userEvent.dblClick(boton);
    await screen.findByRole('heading', { name: 'Ingreso registrado' });
    expect(espias.registrar).toHaveBeenCalledTimes(1);
  });

  test('mientras un archivo se sube no se puede registrar', async () => {
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    let terminar!: (a: AdjuntoTemporal) => void;
    espias.subirAdjunto.mockImplementationOnce(() => new Promise((r) => (terminar = r)));
    await userEvent.upload(screen.getByLabelText(/Documentos digitalizados/), escaneo());
    expect(await screen.findByRole('list', { name: 'Subiendo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar ingreso' })).toBeDisabled();
    terminar(adjunto('0193a5c2-0000-7000-8000-00000000f0aa', 'DIGITALIZADO', 'escaneo.pdf'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Registrar ingreso' })).toBeEnabled(),
    );
  });

  test('un error del servidor se muestra y conserva el formulario', async () => {
    espias.registrar.mockRejectedValue(
      new ErrorApi(409, {
        status: 409,
        codigo: 'TIPO_NO_OFRECIBLE',
        detail: 'Este trámite ya no se ofrece.',
      }),
    );
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await adjuntarEscaneo();
    await registrar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Este trámite ya no se ofrece.');
    expect(screen.getByLabelText('Nombres')).toHaveValue('Luis');
  });
});

describe('Cargo del registro presencial', () => {
  async function registrado() {
    espias.registrar.mockResolvedValue(CARGO);
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await adjuntarEscaneo();
    await registrar();
    await screen.findByRole('heading', { name: 'Ingreso registrado' });
  }

  test('muestra el código y la clave, listos para imprimir', async () => {
    await registrado();
    expect(screen.getByText('EXP-2026-000007')).toBeInTheDocument();
    expect(screen.getByLabelText('Clave de consulta')).toHaveTextContent('ABCD-EFGH-JKMN');
    expect(screen.getByText(/Entregue esta clave al administrado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir cargo' })).toBeInTheDocument();
  });

  test('"Imprimir cargo" abre el cuadro de impresión del navegador', async () => {
    await registrado();
    const imprimir = jest.fn();
    window.print = imprimir;
    await userEvent.click(screen.getByRole('button', { name: 'Imprimir cargo' }));
    expect(imprimir).toHaveBeenCalledTimes(1);
  });

  test('el PDF con la clave sale del servicio del personal; la reimpresión, sin clave', async () => {
    URL.createObjectURL = jest.fn(() => 'blob:x');
    URL.revokeObjectURL = jest.fn();
    espias.cargoConClave.mockResolvedValue(new Blob(['%PDF']));
    espias.reimprimirCargo.mockResolvedValue(new Blob(['%PDF']));
    await registrado();
    await userEvent.click(screen.getByRole('button', { name: 'Descargar cargo en PDF' }));
    await waitFor(() =>
      expect(espias.cargoConClave).toHaveBeenCalledWith(CARGO.id, 'ABCD-EFGH-JKMN'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reimprimir sin clave (PDF)' }));
    await waitFor(() => expect(espias.reimprimirCargo).toHaveBeenCalledWith(CARGO.id));
  });

  test('"Registrar otro ingreso" vuelve a un formulario vacío con otra clave de idempotencia', async () => {
    await registrado();
    const primera = espias.registrar.mock.calls[0]![0];
    await userEvent.click(screen.getByRole('button', { name: 'Registrar otro ingreso' }));
    expect(await screen.findByLabelText('Tipo de trámite')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombres')).toHaveValue('');
    espias.registrar.mockResolvedValue({ ...CARGO, id: '0193a5c2-0000-7000-8000-0000000000e2' });
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await adjuntarEscaneo();
    await registrar();
    await screen.findByRole('heading', { name: 'Ingreso registrado' });
    expect(espias.registrar.mock.calls[1]![0]).not.toBe(primera);
  });
});
