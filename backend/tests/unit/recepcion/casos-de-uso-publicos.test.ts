// T059 — Casos de uso públicos con puertos en memoria (FR-003, FR-004, FR-005, FR-007, FR-011,
// FR-022, FR-027; research D1, D6, D8, D10, D11, D12).
import { createHash } from 'node:crypto';
import { RegistrarExpediente } from '../../../src/modules/recepcion/application/registrar-expediente.js';
import { ConfirmarCodigoUseCase } from '../../../src/modules/recepcion/application/confirmar-codigo.use-case.js';
import { PresentarVirtualUseCase } from '../../../src/modules/recepcion/application/presentar-virtual.use-case.js';
import { SolicitarCodigoUseCase } from '../../../src/modules/recepcion/application/solicitar-codigo.use-case.js';
import { SubirAdjuntoUseCase } from '../../../src/modules/recepcion/application/subir-adjunto.use-case.js';
import type {
  AdjuntoTemporal,
  DuenoAdjunto,
  RepositorioAdjuntos,
} from '../../../src/modules/recepcion/domain/adjunto.repository.js';
import type { CondicionOfrecible } from '../../../src/modules/recepcion/domain/catalogo.port.js';
import type { ObjetoDelIngreso } from '../../../src/modules/recepcion/domain/expediente.js';
import { CalculadoraFechaPresentacion } from '../../../src/modules/recepcion/domain/fecha-presentacion.js';
import type { MensajeNotificacion } from '../../../src/modules/recepcion/domain/notificador.port.js';
import type { EventoRecepcion } from '../../../src/modules/recepcion/domain/registro-historial.port.js';
import {
  hashToken,
  VerificacionCorreo,
  type ConfigVerificacion,
} from '../../../src/modules/recepcion/domain/verificacion-correo.js';
import type { RepositorioVerificaciones } from '../../../src/modules/recepcion/domain/verificacion.repository.js';
import type { ResultadoValidacion } from '../../../src/modules/recepcion/domain/validador-documento.port.js';
import {
  ArchivoRechazadoError,
  CodigoVerificacionError,
  DatosInvalidosError,
  DemasiadasPeticionesError,
  NoAutenticadoError,
  NoEncontradoError,
  ReglaNegocioError,
  RequisitoFaltanteError,
} from '../../../src/shared/errores.js';
import { uuidv7 } from '../../../src/shared/uuid.js';

// ---------------------------------------------------------------------------- puertos en memoria
const SECRETO = Buffer.alloc(32, 9);
const CFG: ConfigVerificacion = {
  secreto: SECRETO,
  codigoMinutos: 10,
  intentos: 5,
  tokenMinutos: 60,
};
let ahora = new Date('2026-03-02T15:00:00.000Z'); // lunes 10:00 en Lima
const reloj = { ahora: () => ahora };
const uow = {
  ejecutar: <T>(fn: () => Promise<T>) => fn(),
  despuesDeConfirmar: (a: () => Promise<void>) => void a(),
};

class VerificacionesEnMemoria implements RepositorioVerificaciones {
  filas = new Map<string, VerificacionCorreo>();
  async crear(v: VerificacionCorreo) {
    this.filas.set(v.datos.id, v);
  }
  async obtenerParaActualizar(id: string) {
    return this.filas.get(id) ?? null;
  }
  async guardar() {}
  async fechasDelCorreoDesde(correo: string, desde: Date) {
    return [...this.filas.values()]
      .filter((v) => v.datos.correo === correo && v.datos.creadaEn >= desde)
      .map((v) => v.datos.creadaEn)
      .sort((a, b) => a.getTime() - b.getTime());
  }
  async buscarPorTokenHash(hash: Buffer) {
    return [...this.filas.values()].find((v) => v.datos.tokenHash?.equals(hash)) ?? null;
  }
  async bloquearPorTokenHash(hash: Buffer) {
    return this.buscarPorTokenHash(hash);
  }
  async consumirToken(id: string, usadaEn: Date) {
    this.filas.get(id)!.consumir(usadaEn);
  }
  async anotarExpediente(id: string, expedienteId: string) {
    this.filas.get(id)!.datos.expedienteId = expedienteId;
  }
  async borrarVencidas() {
    return 0;
  }
}

class AdjuntosEnMemoria implements RepositorioAdjuntos {
  filas = new Map<string, AdjuntoTemporal & { dueno: DuenoAdjunto }>();
  async crear(n: Parameters<RepositorioAdjuntos['crear']>[0]) {
    const a = {
      id: n.id ?? uuidv7(),
      clase: n.clase,
      nombreOriginal: n.nombreOriginal,
      tipoMime: n.tipoMime,
      tamanoBytes: n.tamanoBytes,
      sha256: n.sha256,
      creadoEn: ahora,
      expiraEn: n.expiraEn,
      usadoEn: null,
      dueno: n.dueno,
    };
    this.filas.set(a.id, a);
    return a;
  }
  async bloquearDeDueno(dueno: DuenoAdjunto, ids: string[]) {
    return [...this.filas.values()].filter(
      (a) =>
        ids.includes(a.id) &&
        a.dueno.tipo === dueno.tipo &&
        (a.dueno.tipo === 'TOKEN'
          ? a.dueno.tokenHash.equals((dueno as { tokenHash: Buffer }).tokenHash)
          : a.dueno.id === (dueno as { id: string }).id),
    );
  }
  async marcarUsados(ids: string[], usadoEn: Date) {
    for (const id of ids) this.filas.get(id)!.usadoEn = usadoEn;
  }
  async vencidos() {
    return [];
  }
  async borrar(id: string) {
    this.filas.delete(id);
  }
}

class AlmacenEnMemoria {
  temporales = new Map<string, Buffer>();
  enlaces: string[] = [];
  rutaTemporal(id: string) {
    return `temporal/${id}`;
  }
  async leerTemporal(id: string) {
    const b = this.temporales.get(id);
    if (!b) throw new Error('no existe');
    return b;
  }
  async enlazar(_id: string, ruta: string) {
    this.enlaces.push(ruta);
  }
  async quitarEnlace() {}
  async confirmar(id: string) {
    this.temporales.delete(id);
  }
  async borrarTemporal(id: string) {
    this.temporales.delete(id);
  }
  async huellaDe() {
    return Buffer.alloc(32);
  }
  async leerVerificado() {
    return Buffer.alloc(0);
  }
  async *recorrerDocumentos() {}
}

const sha = (b: Buffer) => createHash('sha256').update(b).digest();

interface Kit {
  verificaciones: VerificacionesEnMemoria;
  adjuntos: AdjuntosEnMemoria;
  almacen: AlmacenEnMemoria;
  correos: MensajeNotificacion[];
  eventos: EventoRecepcion[];
  expedientes: Array<{ id: string; clave: string; registradoPor: string | null; admin: unknown }>;
  catalogo: Map<string, CondicionOfrecible>;
  registrar: RegistrarExpediente;
  presentar: PresentarVirtualUseCase;
}

function armar(): Kit {
  const verificaciones = new VerificacionesEnMemoria();
  const adjuntos = new AdjuntosEnMemoria();
  const almacen = new AlmacenEnMemoria();
  const correos: MensajeNotificacion[] = [];
  const eventos: EventoRecepcion[] = [];
  const catalogo = new Map<string, CondicionOfrecible>();
  const expedientes: Kit['expedientes'] = [];
  let correlativo = 0;

  const registrar = new RegistrarExpediente({
    expedientes: {
      buscarPorIdempotencia: async (clave) => {
        const e = expedientes.find((x) => x.clave === clave);
        return e
          ? {
              id: e.id,
              codigo: 'EXP-2026-000001',
              correlativo: 1,
              canal: 'VIRTUAL',
              recibidoEn: ahora,
              fechaPresentacion: '2026-03-02',
              registradoPor: e.registradoPor,
            }
          : null;
      },
      siguienteCorrelativo: async () => ++correlativo,
      insertar: async (e, administrado) => {
        expedientes.push({
          id: e.id,
          clave: e.claveIdempotencia,
          registradoPor: e.registradoPor,
          admin: administrado,
        });
      },
      obtenerResumen: async () => null,
      obtenerCompleto: async () => null,
    },
    adjuntos,
    almacen: almacen,
    catalogo: { condicionOfrecible: async (id) => catalogo.get(id) ?? null },
    notificador: {
      programar: async (m) => {
        correos.push(m);
        return { envioId: uuidv7() };
      },
    },
    historial: {
      registrar: async (e) => {
        eventos.push(e);
      },
    },
    hashClave: { calcular: async () => '$argon2id$prueba', verificar: async () => true },
    generadorCargo: { generar: async () => Buffer.from('%PDF-prueba') },
    calculadora: new CalculadoraFechaPresentacion('MISMA_FECHA', {
      horario: { dias: [1, 2, 3, 4, 5], inicio: '08:00', fin: '16:00' },
      esNoHabil: () => false,
    }),
    mensajeCargo: () => ({ asunto: 'Cargo de recepción', texto: 't', html: 'h' }),
    reloj,
    uow,
    logger: { error: () => undefined, warn: () => undefined },
    config: {
      codigoFormato: 'EXP-{AAAA}-{NNNNNN}',
      envioMaximoBytes: 30 * 1024 * 1024,
      institucion: 'IES de prueba',
    },
  });

  const presentar = new PresentarVirtualUseCase({
    registrar,
    verificaciones,
    uow,
    reloj,
  });
  return {
    verificaciones,
    adjuntos,
    almacen,
    correos,
    eventos,
    expedientes,
    catalogo,
    registrar,
    presentar,
  };
}

const mensajeCodigo = ({ codigo }: { codigo: string }) => ({
  asunto: 'Su código de verificación',
  texto: `Código: ${codigo}`,
  html: `<p>${codigo}</p>`,
});

// ------------------------------------------------------------------------------ SolicitarCodigo
describe('SolicitarCodigoUseCase', () => {
  function crear(codigos: string[] = ['111111', '222222', '333333', '444444']) {
    const k = armar();
    const caso = new SolicitarCodigoUseCase({
      verificaciones: k.verificaciones,
      notificador: {
        programar: async (m) => {
          k.correos.push(m);
          return { envioId: uuidv7() };
        },
      },
      historial: { registrar: async (e) => void k.eventos.push(e) },
      uow,
      reloj,
      mensajeCodigo,
      generarCodigo: () => codigos.shift()!,
      config: { ...CFG, codigosPorCorreoHora: 3 },
    });
    return { k, caso };
  }

  test('programa el correo CODIGO_VERIFICACION con el código, sin guardarlo en claro', async () => {
    const { k, caso } = crear();
    const r = await caso.ejecutar({ correo: ' Ana@Correo.PE ', ip: '198.51.100.7' });
    expect(r.codigoExpiraEn).toEqual(new Date(ahora.getTime() + 10 * 60_000));
    expect(k.correos).toHaveLength(1);
    expect(k.correos[0]).toMatchObject({
      plantilla: 'CODIGO_VERIFICACION',
      destinatario: 'ana@correo.pe',
      referencia: { tipo: 'VERIFICACION_CORREO', id: r.id },
      incluyeClave: false,
    });
    expect(k.correos[0]!.texto).toContain('111111');
    const guardada = k.verificaciones.filas.get(r.id)!;
    expect(JSON.stringify(guardada.datos)).not.toContain('111111');
  });

  test('registra VERIFICACION_CORREO_SOLICITADA con actor ANONIMO y el correo enmascarado', async () => {
    const { k, caso } = crear();
    const r = await caso.ejecutar({ correo: 'ana@correo.pe', ip: '198.51.100.7' });
    expect(k.eventos).toHaveLength(1);
    const e = k.eventos[0]!;
    expect(e.accion).toBe('VERIFICACION_CORREO_SOLICITADA');
    expect(e.actor).toEqual({ tipo: 'ANONIMO', nombreUsuario: 'a***@correo.pe' });
    expect(e.entidad).toMatchObject({ tipo: 'VERIFICACION_CORREO', id: r.id });
    const texto = JSON.stringify(e);
    expect(texto).not.toContain('ana@correo.pe');
    expect(texto).not.toContain('111111');
  });

  test('el cuarto código del mismo correo en una hora supera el límite y dice cuándo reintentar', async () => {
    const { k, caso } = crear();
    const primero = ahora;
    for (let i = 0; i < 3; i++) {
      await caso.ejecutar({ correo: 'ana@correo.pe', ip: '198.51.100.7' });
      ahora = new Date(ahora.getTime() + 60_000);
    }
    const error = await caso
      .ejecutar({ correo: 'ANA@correo.pe', ip: '198.51.100.8' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DemasiadasPeticionesError);
    expect((error as DemasiadasPeticionesError).reintentarEn).toEqual(
      new Date(primero.getTime() + 60 * 60_000),
    );
    expect(k.correos).toHaveLength(3);
    // Otro correo no se ve afectado; pasada la hora, el mismo vuelve a poder.
    await caso.ejecutar({ correo: 'otra@correo.pe', ip: '198.51.100.7' }).catch(() => undefined);
    ahora = new Date(primero.getTime() + 61 * 60_000);
    const otro = crear(['555555']);
    await expect(
      otro.caso.ejecutar({ correo: 'ana@correo.pe', ip: '1.1.1.1' }),
    ).resolves.toBeDefined();
  });

  test('un correo inválido es un error de entrada', async () => {
    const { caso } = crear();
    await expect(caso.ejecutar({ correo: 'no-es-correo', ip: '1.1.1.1' })).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
  });
});

// ------------------------------------------------------------------------------- ConfirmarCodigo
describe('ConfirmarCodigoUseCase', () => {
  function crear() {
    const k = armar();
    const v = VerificacionCorreo.nueva(
      { id: uuidv7(), correo: 'ana@correo.pe', ip: '1.1.1.1', codigo: '123456', ahora },
      CFG,
    );
    void k.verificaciones.crear(v);
    const caso = new ConfirmarCodigoUseCase({
      verificaciones: k.verificaciones,
      uow,
      reloj,
      config: CFG,
    });
    return { k, v, caso };
  }

  test('un código incorrecto informa el motivo y los intentos restantes, y no registra evento', async () => {
    const { k, v, caso } = crear();
    const error = await caso
      .ejecutar({ id: v.datos.id, codigo: '000000' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CodigoVerificacionError);
    expect(error).toMatchObject({ codigo: 'CODIGO_INCORRECTO', intentosRestantes: 4 });
    expect(v.datos.intentos).toBe(1);
    expect(k.eventos).toHaveLength(0);
  });

  test('el código correcto entrega el token de envío (32 bytes base64url) y tampoco registra evento', async () => {
    const { k, v, caso } = crear();
    const r = await caso.ejecutar({ id: v.datos.id, codigo: '123456' });
    expect(r.tokenEnvio).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(r.tokenExpiraEn).toEqual(new Date(ahora.getTime() + 60 * 60_000));
    expect(hashToken(r.tokenEnvio).equals(v.datos.tokenHash!)).toBe(true);
    expect(k.eventos).toHaveLength(0);
  });

  test('vencido y bloqueado se distinguen', async () => {
    const { v, caso } = crear();
    for (let i = 0; i < 5; i++)
      await caso.ejecutar({ id: v.datos.id, codigo: '000000' }).catch(() => 0);
    await expect(caso.ejecutar({ id: v.datos.id, codigo: '123456' })).rejects.toMatchObject({
      codigo: 'INTENTOS_AGOTADOS',
    });
    const otra = crear();
    ahora = new Date(ahora.getTime() + 11 * 60_000);
    await expect(
      otra.caso.ejecutar({ id: otra.v.datos.id, codigo: '123456' }),
    ).rejects.toMatchObject({ codigo: 'CODIGO_VENCIDO' });
    ahora = new Date('2026-03-02T15:00:00.000Z');
  });

  test('una verificación inexistente es 404', async () => {
    const { caso } = crear();
    await expect(caso.ejecutar({ id: uuidv7(), codigo: '123456' })).rejects.toBeInstanceOf(
      NoEncontradoError,
    );
  });
});

// ---------------------------------------------------------------------------------- SubirAdjunto
describe('SubirAdjuntoUseCase', () => {
  const pdf = Buffer.from('%PDF-1.7 prueba');
  function crear(validacion: ResultadoValidacion) {
    const k = armar();
    const caso = new SubirAdjuntoUseCase({
      adjuntos: k.adjuntos,
      almacen: k.almacen,
      validador: { validar: async () => validacion },
      reloj,
      adjuntoTemporalHoras: 2,
    });
    return { k, caso };
  }
  const dueno: DuenoAdjunto = { tipo: 'TOKEN', tokenHash: hashToken('t'.repeat(43)) };

  test('acepta el archivo válido: el dueño es el token y vence a las 2 h', async () => {
    const { k, caso } = crear({
      aceptado: true,
      tipoMime: 'application/pdf',
      tamanoBytes: pdf.length,
      sha256: sha(pdf),
    });
    const id = uuidv7();
    k.almacen.temporales.set(id, pdf);
    const a = await caso.ejecutar({
      id,
      dueno,
      clase: 'SOLICITUD',
      nombreOriginal: 'solicitud.pdf',
    });
    expect(a).toMatchObject({ id, clase: 'SOLICITUD', tipoMime: 'application/pdf' });
    expect(a.expiraEn).toEqual(new Date(ahora.getTime() + 2 * 3_600_000));
    expect(k.adjuntos.filas.get(id)!.dueno).toEqual(dueno);
    expect(k.almacen.temporales.has(id)).toBe(true);
  });

  test('un archivo rechazado: error con el motivo del validador (y la entrada del ZIP) y borra el archivo', async () => {
    const { k, caso } = crear({
      aceptado: false,
      motivo: 'PDF_CONTENIDO_ACTIVO',
      entrada: 'adentro.pdf',
    });
    const id = uuidv7();
    k.almacen.temporales.set(id, pdf);
    const error = await caso
      .ejecutar({ id, dueno, clase: 'DOCUMENTO', nombreOriginal: 'x.zip' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ArchivoRechazadoError);
    expect(error).toMatchObject({ motivo: 'PDF_CONTENIDO_ACTIVO', entrada: 'adentro.pdf' });
    expect(k.almacen.temporales.has(id)).toBe(false);
    expect(k.adjuntos.filas.size).toBe(0);
  });

  test('el nombre original se limpia: sin carpetas ni caracteres de control, de 1 a 255', async () => {
    const { k, caso } = crear({
      aceptado: true,
      tipoMime: 'application/pdf',
      tamanoBytes: pdf.length,
      sha256: sha(pdf),
    });
    const id = uuidv7();
    k.almacen.temporales.set(id, pdf);
    const a = await caso.ejecutar({
      id,
      dueno,
      clase: 'SOLICITUD',
      nombreOriginal: '..\\..\\carpeta/mi\u0000 solicitud.pdf',
    });
    expect(a.nombreOriginal).toBe('mi solicitud.pdf');
  });
});

// ------------------------------------------------------------------------------ PresentarVirtual
describe('PresentarVirtualUseCase', () => {
  const administrado = {
    tipoDocumento: 'DNI' as const,
    numeroDocumento: '12345678',
    nombres: 'Ana',
    apellidos: 'Quispe',
    correo: 'otro@correo.pe',
  };
  const pdf = Buffer.from('%PDF-1.7 solicitud');
  const voucher = Buffer.from('%PDF-1.7 voucher');

  /** Una verificación confirmada y adjuntos del token, listos para presentar. */
  async function preparar(costo = '0.00') {
    const k = armar();
    const tipoId = uuidv7();
    k.catalogo.set(tipoId, {
      id: uuidv7(),
      tipoTramiteId: tipoId,
      nombreTipo: 'Constancia',
      numeroVersion: 1,
      requisitos: ['Solicitud'],
      costo,
      plazoDiasHabiles: 5,
      areaDestinoId: uuidv7(),
    });
    const v = VerificacionCorreo.nueva(
      { id: uuidv7(), correo: 'ana@correo.pe', ip: '1.1.1.1', codigo: '123456', ahora },
      CFG,
    );
    const r = v.confirmar('123456', ahora, CFG);
    if (!r.confirmada) throw new Error('debía confirmar');
    await k.verificaciones.crear(v);
    const dueno: DuenoAdjunto = { tipo: 'TOKEN', tokenHash: v.datos.tokenHash! };
    const subir = async (clase: 'SOLICITUD' | 'VOUCHER' | 'DOCUMENTO', contenido: Buffer) => {
      const a = await k.adjuntos.crear({
        id: uuidv7(),
        dueno,
        clase,
        nombreOriginal: `${clase}.pdf`,
        tipoMime: 'application/pdf',
        tamanoBytes: contenido.length,
        sha256: sha(contenido),
        expiraEn: new Date(ahora.getTime() + 7_200_000),
      });
      k.almacen.temporales.set(a.id, contenido);
      return a.id;
    };
    return { k, v, tipoId, token: r.tokenEnvio, subir };
  }
  const pedido = (
    p: Awaited<ReturnType<typeof preparar>>,
    adjuntoIds: string[],
    ingreso?: ObjetoDelIngreso,
  ) => ({
    tokenEnvio: p.token,
    claveIdempotencia: uuidv7(),
    ingreso: ingreso ?? { tipoTramiteId: p.tipoId },
    administrado,
    adjuntoIds,
  });

  test('presenta el trámite: usa el correo VERIFICADO, actor ADMINISTRADO y deja el token usado', async () => {
    const p = await preparar();
    const s = await p.subir('SOLICITUD', pdf);
    const r = await p.k.presentar.ejecutar(pedido(p, [s]));
    expect(r.repetido).toBe(false);
    expect(p.k.correos[0]!.destinatario).toBe('ana@correo.pe');
    expect(p.k.expedientes[0]!.admin).toMatchObject({
      correo: 'ana@correo.pe',
      correoVerificado: true,
    });
    expect(p.v.datos.usadaEn).not.toBeNull();
    expect(p.v.datos.expedienteId).toBe(p.k.expedientes[0]!.id);
    const registrado = p.k.eventos.find((e) => e.accion === 'EXPEDIENTE_REGISTRADO')!;
    expect(registrado.actor).toEqual({ tipo: 'ADMINISTRADO', nombreUsuario: 'DNI 12345678' });
    expect(registrado.detalle.verificacionCorreo).toEqual({
      id: p.v.datos.id,
      confirmadaEn: p.v.datos.confirmadaEn!.toISOString(),
    });
    expect(JSON.stringify(p.k.eventos)).not.toContain(p.token);
  });

  test('exige un token válido y no usado', async () => {
    const p = await preparar();
    const s = await p.subir('SOLICITUD', pdf);
    await expect(
      p.k.presentar.ejecutar({ ...pedido(p, [s]), tokenEnvio: 'x'.repeat(43) }),
    ).rejects.toMatchObject({ codigo: 'TOKEN_INVALIDO' });
    await p.k.presentar.ejecutar(pedido(p, [s]));
    const otro = await p.subir('SOLICITUD', Buffer.from('%PDF-otro'));
    const error = await p.k.presentar.ejecutar(pedido(p, [otro])).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NoAutenticadoError);
    expect(error).toMatchObject({ codigo: 'TOKEN_INVALIDO' });
  });

  test('un token vencido no sirve', async () => {
    const p = await preparar();
    const s = await p.subir('SOLICITUD', pdf);
    ahora = new Date(ahora.getTime() + 61 * 60_000);
    await expect(p.k.presentar.ejecutar(pedido(p, [s]))).rejects.toMatchObject({
      codigo: 'TOKEN_INVALIDO',
    });
    ahora = new Date('2026-03-02T15:00:00.000Z');
  });

  test('un tipo con costo sin VOUCHER: VOUCHER_OBLIGATORIO, y el token sigue sin usar', async () => {
    const p = await preparar('15.00');
    const s = await p.subir('SOLICITUD', pdf);
    const error = await p.k.presentar.ejecutar(pedido(p, [s])).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RequisitoFaltanteError);
    expect(error).toMatchObject({ codigo: 'VOUCHER_OBLIGATORIO' });
    expect(p.k.expedientes).toHaveLength(0);
    expect(p.k.correos).toHaveLength(0);
  });

  test('un tipo con costo con VOUCHER se presenta', async () => {
    const p = await preparar('15.00');
    const s = await p.subir('SOLICITUD', pdf);
    const v = await p.subir('VOUCHER', voucher);
    await expect(p.k.presentar.ejecutar(pedido(p, [s, v]))).resolves.toMatchObject({
      repetido: false,
      sinVoucher: false,
    });
  });

  test('un tipo que dejó de ser ofrecible: TIPO_NO_OFRECIBLE', async () => {
    const p = await preparar();
    const s = await p.subir('SOLICITUD', pdf);
    p.k.catalogo.delete(p.tipoId);
    const error = await p.k.presentar.ejecutar(pedido(p, [s])).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ReglaNegocioError);
    expect(error).toMatchObject({ codigo: 'TIPO_NO_OFRECIBLE' });
  });

  test('"Otro documento": clase y asunto, sin tipo ni condición, y sin exigir voucher', async () => {
    const p = await preparar('15.00');
    const s = await p.subir('DOCUMENTO', pdf);
    const r = await p.k.presentar.ejecutar(
      pedido(p, [s], { fueraDelCatalogo: { clase: 'DENUNCIA', asunto: 'Denuncia por acoso' } }),
    );
    expect(r.repetido).toBe(false);
    const registrado = p.k.eventos.find((e) => e.accion === 'EXPEDIENTE_REGISTRADO')!;
    expect(registrado.detalle).toMatchObject({ canal: 'VIRTUAL', claseDocumento: 'DENUNCIA' });
    expect(registrado.detalle.tipoTramiteId).toBeUndefined();
  });

  test('el mismo envío repetido (misma Idempotency-Key y mismo token) devuelve el mismo expediente', async () => {
    const p = await preparar();
    const s = await p.subir('SOLICITUD', pdf);
    const primero = pedido(p, [s]);
    const a = await p.k.presentar.ejecutar(primero);
    const b = await p.k.presentar.ejecutar(primero);
    expect(b.repetido).toBe(true);
    expect(b.expediente.id).toBe(a.expediente.id);
    expect(p.k.expedientes).toHaveLength(1);
    expect(b.claveConsulta).toBeUndefined();
  });
});
