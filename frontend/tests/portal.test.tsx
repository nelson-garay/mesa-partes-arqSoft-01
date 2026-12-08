// T065 — Componentes del portal del administrado (FR-001 a FR-007, FR-011, FR-017, FR-019;
// research D1, D6, D10, D12): catálogo, asistente, verificación del correo, adjuntos, aviso de
// finalidad, "Otro documento", cargo con la clave y doble clic en "Enviar".
import { jest } from '@jest/globals';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import {
  apiPublico,
  type AdjuntoTemporal,
  type RegistroConClave,
  type TipoTramitePublico,
} from '../src/api/publico';
import SubidaAdjuntos from '../src/componentes/SubidaAdjuntos';
import Catalogo from '../src/paginas/tramites/Catalogo';
import CargoPresentado from '../src/paginas/tramites/CargoPresentado';
import Presentar from '../src/paginas/tramites/Presentar';

const GRATIS: TipoTramitePublico = {
  id: '0193a5c2-0000-7000-8000-0000000000b1',
  nombre: 'Constancia de estudios',
  requisitos: ['Solicitud dirigida al Director', 'Copia del DNI'],
  costo: '0.00',
  gratuito: true,
  plazoDiasHabiles: 3,
};
const CON_COSTO: TipoTramitePublico = {
  id: '0193a5c2-0000-7000-8000-0000000000b2',
  nombre: 'Duplicado de certificado',
  requisitos: ['Solicitud', 'Voucher de pago'],
  costo: '15.00',
  gratuito: false,
  plazoDiasHabiles: 5,
};

const CARGO: RegistroConClave = {
  id: '0193a5c2-0000-7000-8000-0000000000e1',
  codigo: 'EXP-2026-000001',
  canal: 'VIRTUAL',
  recibidoEn: '2026-03-02T15:00:00.000Z',
  fechaPresentacion: '2026-03-02',
  condiciones: {
    condicionId: '0193a5c2-0000-7000-8000-0000000000c1',
    numeroVersion: 1,
    nombreTipo: GRATIS.nombre,
    requisitos: GRATIS.requisitos,
    costo: '0.00',
    gratuito: true,
    plazoDiasHabiles: 3,
  },
  administrado: 'Ana Quispe',
  documentos: [
    {
      id: '0193a5c2-0000-7000-8000-0000000000d1',
      clase: 'SOLICITUD',
      nombre: 'solicitud.pdf',
      tipo: 'application/pdf',
      tamanoBytes: 5,
      huella: 'a'.repeat(64),
      incorporadoEn: '2026-03-02T15:00:00.000Z',
    },
  ],
  sinVoucher: false,
  claveConsulta: 'ABCD-EFGH-JKMN',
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
  pedirCodigo: jest.spyOn(apiPublico, 'pedirCodigo'),
  confirmarCodigo: jest.spyOn(apiPublico, 'confirmarCodigo'),
  subirAdjunto: jest.spyOn(apiPublico, 'subirAdjunto'),
  presentar: jest.spyOn(apiPublico, 'presentar'),
  descargarCargo: jest.spyOn(apiPublico, 'descargarCargo'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
  espias.tipos.mockResolvedValue([GRATIS, CON_COSTO]);
  espias.aviso.mockResolvedValue({
    texto: 'Primer párrafo del aviso.\n\nSegundo párrafo del aviso.',
    pendienteValidacion: true,
  });
  espias.pedirCodigo.mockResolvedValue({ id: 'v1', codigoExpiraEn: '2026-03-02T15:10:00.000Z' });
  espias.confirmarCodigo.mockResolvedValue({
    tokenEnvio: 'T'.repeat(43),
    tokenExpiraEn: '2026-03-02T16:00:00.000Z',
  });
  let n = 0;
  espias.subirAdjunto.mockImplementation((_t, clase, archivo) =>
    Promise.resolve(adjunto(`0193a5c2-0000-7000-8000-00000000f00${++n}`, clase, archivo.name)),
  );
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

function montar(ruta = '/tramites/presentar') {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="/tramites" element={<Catalogo />} />
        <Route path="/tramites/presentar" element={<Presentar />} />
        <Route path="/tramites/cargo" element={<CargoPresentado />} />
      </Routes>
    </MemoryRouter>,
  );
}

const pdf = (nombre = 'solicitud.pdf') =>
  new File(['%PDF-1.7'], nombre, { type: 'application/pdf' });

async function elegirTipo(nombre: string) {
  await userEvent.selectOptions(await screen.findByLabelText('Tipo de trámite'), nombre);
  await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
}

async function llenarDatos() {
  await userEvent.type(await screen.findByLabelText('Número de documento'), '12345678');
  await userEvent.type(screen.getByLabelText('Nombres'), 'Ana María');
  await userEvent.type(screen.getByLabelText('Apellidos'), 'Quispe Huamán');
  await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
}

async function pedirCodigoDe(correo = 'ana@correo.pe') {
  await userEvent.type(await screen.findByLabelText('Correo electrónico'), correo);
  await userEvent.click(screen.getByRole('button', { name: 'Enviar código' }));
}

async function verificar(correo = 'ana@correo.pe') {
  await pedirCodigoDe(correo);
  await userEvent.type(await screen.findByLabelText('Código de 6 dígitos'), '123456');
  await userEvent.click(screen.getByRole('button', { name: 'Confirmar código' }));
}

describe('Catálogo', () => {
  test('muestra requisitos, costo ("Gratuito") y plazo de cada tipo', async () => {
    montar('/tramites');
    const gratis = (await screen.findByRole('heading', { name: GRATIS.nombre })).closest(
      'article',
    )!;
    expect(within(gratis).getByText('Solicitud dirigida al Director')).toBeInTheDocument();
    expect(within(gratis).getByText('Gratuito')).toBeInTheDocument();
    expect(within(gratis).getByText(/3 días hábiles/)).toBeInTheDocument();
    const costo = screen.getByRole('heading', { name: CON_COSTO.nombre }).closest('article')!;
    expect(within(costo).getByText('S/ 15.00')).toBeInTheDocument();
    expect(within(costo).getByRole('link', { name: /Presentar/ })).toHaveAttribute(
      'href',
      `/tramites/presentar?tipo=${CON_COSTO.id}`,
    );
    expect(screen.getByRole('link', { name: /Otro documento/ })).toHaveAttribute(
      'href',
      '/tramites/presentar?tipo=otro',
    );
  });
});

describe('Asistente de presentación', () => {
  test('mientras un archivo se sube no se puede continuar, y se ve el aviso', async () => {
    montar();
    await elegirTipo(GRATIS.nombre);
    await llenarDatos();
    await verificar();
    await screen.findByRole('heading', { name: /Adjunte sus documentos/ });

    let terminar!: (a: ReturnType<typeof adjunto>) => void;
    espias.subirAdjunto.mockImplementationOnce(
      () => new Promise((resolver) => (terminar = resolver)),
    );
    await userEvent.upload(screen.getByLabelText(/Solicitud o documento principal/), pdf());

    expect(await screen.findByRole('list', { name: 'Subiendo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    expect(screen.getByText(/Espere a que termine la subida/)).toBeInTheDocument();

    await act(async () =>
      terminar(adjunto('0193a5c2-0000-7000-8000-00000000f0aa', 'SOLICITUD', 'solicitud.pdf')),
    );
    expect(await screen.findByText('solicitud.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
    expect(screen.queryByText(/Espere a que termine la subida/)).not.toBeInTheDocument();
  });

  test('avanza por tipo, datos, verificación, adjuntos, revisión y cargo', async () => {
    espias.presentar.mockResolvedValue(CARGO);
    montar();
    expect(await screen.findByRole('heading', { name: /Tipo de trámite/ })).toBeInTheDocument();
    await elegirTipo(GRATIS.nombre);

    // El aviso de finalidad aparece ANTES de pedir los datos.
    const aviso = await screen.findByRole('region', { name: /finalidad del tratamiento/i });
    await within(aviso).findByText('Primer párrafo del aviso.');
    const campoDatos = screen.getByLabelText('Número de documento');
    expect(
      aviso.compareDocumentPosition(campoDatos) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(aviso).getByText('Primer párrafo del aviso.')).toBeInTheDocument();
    await llenarDatos();

    expect(await screen.findByRole('heading', { name: /Verifique su correo/ })).toBeInTheDocument();
    await verificar();
    expect(espias.pedirCodigo).toHaveBeenCalledWith('ana@correo.pe');
    expect(espias.confirmarCodigo).toHaveBeenCalledWith('v1', '123456');

    expect(
      await screen.findByRole('heading', { name: /Adjunte sus documentos/ }),
    ).toBeInTheDocument();
    await userEvent.upload(screen.getByLabelText(/Solicitud o documento principal/), pdf());
    expect(await screen.findByText('solicitud.pdf')).toBeInTheDocument();
    expect(espias.subirAdjunto).toHaveBeenCalledWith(
      'T'.repeat(43),
      'SOLICITUD',
      expect.any(File),
      expect.any(Function),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('heading', { name: /Revise y envíe/ })).toBeInTheDocument();
    expect(screen.getByText(/Ana María Quispe Huamán/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar trámite' }));

    expect(await screen.findByText('EXP-2026-000001')).toBeInTheDocument();
    expect(screen.getByText('ABCD-EFGH-JKMN')).toBeInTheDocument();
    expect(screen.getByText(/Guarde esta clave/)).toBeInTheDocument();
    const [token, idem, cuerpo] = espias.presentar.mock.calls[0]!;
    expect(token).toBe('T'.repeat(43));
    expect(idem).toMatch(/^[0-9a-f-]{36}$/);
    expect(cuerpo).toMatchObject({
      ingreso: { tipoTramiteId: GRATIS.id },
      administrado: { tipoDocumento: 'DNI', numeroDocumento: '12345678', nombres: 'Ana María' },
      adjuntos: [expect.stringContaining('0193a5c2')],
    });
  });

  test('el aviso muestra la marca de texto pendiente solo si no está validado', async () => {
    montar('/tramites/presentar?tipo=' + GRATIS.id);
    expect(
      await screen.findByText('Texto pendiente de validación institucional'),
    ).toBeInTheDocument();
  });

  test('sin marca cuando el instituto ya validó el texto', async () => {
    espias.aviso.mockResolvedValue({ texto: 'Aviso validado.', pendienteValidacion: false });
    montar('/tramites/presentar?tipo=' + GRATIS.id);
    await screen.findByText('Aviso validado.');
    expect(
      screen.queryByText('Texto pendiente de validación institucional'),
    ).not.toBeInTheDocument();
  });

  test('después de pedir el código siempre avisa qué hacer si no llega', async () => {
    montar('/tramites/presentar?tipo=' + GRATIS.id);
    await llenarDatos();
    await pedirCodigoDe();
    expect(
      await screen.findByText(
        /Si el código no llega en unos minutos, revise su carpeta de correo no deseado, pida otro código más tarde o presente su trámite en ventanilla/,
      ),
    ).toBeInTheDocument();
  });

  test('un código incorrecto muestra el motivo y los intentos, y conserva los datos y los archivos', async () => {
    espias.confirmarCodigo.mockRejectedValueOnce(
      new ErrorApi(422, {
        status: 422,
        codigo: 'CODIGO_INCORRECTO',
        intentosRestantes: 4,
        detail: 'El código no es correcto.',
      }),
    );
    montar('/tramites/presentar?tipo=' + GRATIS.id);
    await llenarDatos();
    await verificar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/no es correcto/i);
    expect(alerta).toHaveTextContent(/4 intentos/);
    // Sigue en la verificación, con el correo y el código escritos.
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('ana@correo.pe');
    expect(screen.getByLabelText('Código de 6 dígitos')).toHaveValue('123456');
    // Los datos del paso anterior siguen ahí.
    await userEvent.click(screen.getByRole('button', { name: 'Atrás' }));
    expect(await screen.findByLabelText('Nombres')).toHaveValue('Ana María');
    expect(screen.getByLabelText('Número de documento')).toHaveValue('12345678');
  });

  test('con costo, el voucher es obligatorio para continuar', async () => {
    montar('/tramites/presentar?tipo=' + CON_COSTO.id);
    await llenarDatos();
    await verificar();
    await screen.findByRole('heading', { name: /Adjunte sus documentos/ });
    await userEvent.upload(screen.getByLabelText(/Solicitud o documento principal/), pdf());
    await screen.findByText('solicitud.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/voucher de pago/i);
    expect(screen.queryByRole('heading', { name: /Revise y envíe/ })).not.toBeInTheDocument();
    await userEvent.upload(screen.getByLabelText(/Voucher de pago/), pdf('voucher.pdf'));
    await screen.findByText('voucher.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('heading', { name: /Revise y envíe/ })).toBeInTheDocument();
  });

  test('un trámite gratuito no pide voucher', async () => {
    montar('/tramites/presentar?tipo=' + GRATIS.id);
    await llenarDatos();
    await verificar();
    await screen.findByRole('heading', { name: /Adjunte sus documentos/ });
    expect(screen.queryByLabelText(/Voucher de pago/)).not.toBeInTheDocument();
  });

  test('"Otro documento": pide clase y asunto, y la entidad pide razón social y RUC juntos', async () => {
    espias.presentar.mockResolvedValue({
      ...CARGO,
      condiciones: undefined,
      claseDocumento: 'OFICIO',
    });
    montar('/tramites/presentar?tipo=otro');
    await userEvent.selectOptions(await screen.findByLabelText('Clase de documento'), 'OFICIO');
    await userEvent.type(screen.getByLabelText('Asunto'), 'Oficio de la entidad');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    await userEvent.type(await screen.findByLabelText('Número de documento'), '12345678');
    await userEvent.type(screen.getByLabelText('Nombres'), 'Ana');
    await userEvent.type(screen.getByLabelText('Apellidos'), 'Quispe');
    await userEvent.click(screen.getByLabelText('Presento en nombre de una entidad'));
    await userEvent.type(screen.getByLabelText('Razón social'), 'Municipalidad Provincial');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/razón social y el RUC juntos/i);

    await userEvent.type(screen.getByLabelText('RUC'), '20123456789');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await verificar();
    await screen.findByRole('heading', { name: /Adjunte sus documentos/ });
    await userEvent.upload(
      screen.getByLabelText(/Solicitud o documento principal/),
      pdf('oficio.pdf'),
    );
    await screen.findByText('oficio.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar trámite' }));
    await screen.findByText('EXP-2026-000001');
    expect(espias.presentar.mock.calls[0]![2]).toMatchObject({
      ingreso: { claseDocumento: 'OFICIO', asunto: 'Oficio de la entidad' },
      administrado: { entidad: { razonSocial: 'Municipalidad Provincial', ruc: '20123456789' } },
    });
  });

  test('el doble clic en "Enviar trámite" no envía dos veces', async () => {
    let resolver!: (c: RegistroConClave) => void;
    espias.presentar.mockReturnValue(new Promise((r) => (resolver = r)));
    montar('/tramites/presentar?tipo=' + GRATIS.id);
    await llenarDatos();
    await verificar();
    await screen.findByRole('heading', { name: /Adjunte sus documentos/ });
    await userEvent.upload(screen.getByLabelText(/Solicitud o documento principal/), pdf());
    await screen.findByText('solicitud.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await userEvent.dblClick(await screen.findByRole('button', { name: 'Enviar trámite' }));
    expect(espias.presentar).toHaveBeenCalledTimes(1);
    resolver(CARGO);
    expect(await screen.findByText('EXP-2026-000001')).toBeInTheDocument();
  });

  test('el cargo ofrece descargar el PDF con la clave', async () => {
    espias.presentar.mockResolvedValue(CARGO);
    espias.descargarCargo.mockResolvedValue(new Blob(['%PDF-'], { type: 'application/pdf' }));
    Object.assign(URL, {
      createObjectURL: jest.fn(() => 'blob:cargo'),
      revokeObjectURL: jest.fn(),
    });
    montar('/tramites/presentar?tipo=' + GRATIS.id);
    await llenarDatos();
    await verificar();
    await screen.findByRole('heading', { name: /Adjunte sus documentos/ });
    await userEvent.upload(screen.getByLabelText(/Solicitud o documento principal/), pdf());
    await screen.findByText('solicitud.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar trámite' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Descargar cargo en PDF' }));
    await waitFor(() =>
      expect(espias.descargarCargo).toHaveBeenCalledWith(CARGO.id, 'ABCD-EFGH-JKMN'),
    );
  });
});

describe('Rechazo de archivos', () => {
  const rechazo = (motivo: string, extra: Record<string, unknown> = {}) =>
    new ErrorApi(422, { status: 422, codigo: 'ARCHIVO_RECHAZADO', motivo, ...extra });

  test.each([
    ['TIPO_NO_PERMITIDO', /solo se aceptan archivos PDF o ZIP/i],
    ['PDF_ILEGIBLE', /dañado|no se puede leer/i],
    ['PDF_PROTEGIDO', /contraseña|protección/i],
    ['PDF_CONTENIDO_ACTIVO', /imprimir como PDF/i],
    ['ZIP_DANADO', /ZIP está dañado/i],
    ['ZIP_CIFRADO', /ZIP tiene contraseña/i],
    ['ZIP_ANIDADO', /otros archivos comprimidos/i],
    ['ZIP_CONTENIDO_NO_PERMITIDO', /solo puede contener archivos PDF/i],
    ['ZIP_DEMASIADO_GRANDE', /demasiado grande|demasiados archivos/i],
  ])('%s tiene su mensaje sencillo', async (motivo, esperado) => {
    espias.subirAdjunto.mockRejectedValue(rechazo(motivo));
    render(
      <SubidaAdjuntos
        token={'T'.repeat(43)}
        conVoucher={false}
        adjuntos={[]}
        onCambio={() => undefined}
      />,
    );
    await userEvent.upload(
      screen.getByLabelText(/Solicitud o documento principal/),
      pdf('malo.pdf'),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(esperado);
    expect(screen.getByRole('alert')).toHaveTextContent('malo.pdf');
  });

  test('un motivo dentro de un ZIP nombra la entrada', async () => {
    espias.subirAdjunto.mockRejectedValue(
      rechazo('PDF_CONTENIDO_ACTIVO', { entrada: 'anexo.pdf' }),
    );
    render(
      <SubidaAdjuntos
        token={'T'.repeat(43)}
        conVoucher={false}
        adjuntos={[]}
        onCambio={() => undefined}
      />,
    );
    await userEvent.upload(screen.getByLabelText(/Solicitud o documento principal/), pdf('a.zip'));
    expect(await screen.findByRole('alert')).toHaveTextContent('anexo.pdf');
  });

  test('un 413 sin cuerpo JSON (de Caddy) muestra el mensaje de archivo muy grande', async () => {
    espias.subirAdjunto.mockRejectedValue(new ErrorApi(413, { status: 413 }));
    render(
      <SubidaAdjuntos
        token={'T'.repeat(43)}
        conVoucher={false}
        adjuntos={[]}
        onCambio={() => undefined}
      />,
    );
    await userEvent.upload(
      screen.getByLabelText(/Solicitud o documento principal/),
      pdf('grande.pdf'),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/demasiado grande/i);
  });

  test('un token vencido (401) pide verificar el correo de nuevo', async () => {
    espias.subirAdjunto.mockRejectedValue(
      new ErrorApi(401, { status: 401, codigo: 'TOKEN_INVALIDO' }),
    );
    render(
      <SubidaAdjuntos
        token={'T'.repeat(43)}
        conVoucher={false}
        adjuntos={[]}
        onCambio={() => undefined}
      />,
    );
    await userEvent.upload(screen.getByLabelText(/Solicitud o documento principal/), pdf());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /verificación venció|verifique su correo/i,
    );
  });
});
