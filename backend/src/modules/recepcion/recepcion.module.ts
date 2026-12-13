/**
 * Raíz de composición del módulo Recepción (T057, T077; contracts/api-publica-modulos.md). Arma el
 * núcleo común a las historias 1 y 2 (registro, almacén, validación de archivos, cargo) y las
 * rutas públicas del portal (historia 1); las del personal llegan con las historias 2 y 3.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import type { ConfigRecepcion } from '../../shared/config.js';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { relojDelSistema, type Reloj } from '../../shared/reloj.js';
import type { ConsultaCatalogo, ConsultaUsuarios } from '../administracion/index.js';
import type { ModuloHistorial } from '../historial/index.js';
import type { ModuloNotificaciones } from '../notificaciones/index.js';
import { ConfirmarAdjuntoUseCase } from './application/confirmar-adjunto.use-case.js';
import { ConfirmarCodigoUseCase } from './application/confirmar-codigo.use-case.js';
import { ConsultarBandejaUseCase } from './application/consultar-bandeja.use-case.js';
import { ConsultarCargoUseCase } from './application/consultar-cargo.use-case.js';
import { ConsultarExpedienteUseCase } from './application/consultar-expediente.use-case.js';
import { DescargarDocumentoUseCase } from './application/descargar-documento.use-case.js';
import { DescargarYaAutorizadoUseCase } from './application/descargar-ya-autorizado.use-case.js';
import { GenerarCargoUseCase } from './application/generar-cargo.use-case.js';
import { LimpiarTemporalesUseCase } from './application/limpiar-temporales.use-case.js';
import { listarTiposPublicos } from './application/listar-tipos-publicos.js';
import { MarcarRevisadoUseCase } from './application/marcar-revisado.use-case.js';
import { PresentarVirtualUseCase } from './application/presentar-virtual.use-case.js';
import { RegistrarExpediente } from './application/registrar-expediente.js';
import { RegistrarPresencialUseCase } from './application/registrar-presencial.use-case.js';
import { ReenviarCargoUseCase } from './application/reenviar-cargo.use-case.js';
import { SolicitarCodigoUseCase } from './application/solicitar-codigo.use-case.js';
import { SubirAdjuntoUseCase } from './application/subir-adjunto.use-case.js';
import { ValidarTokenEnvio } from './application/validar-token-envio.js';
import { VerificarDocumentosUseCase } from './application/verificar-documentos.use-case.js';
import type { AccesoDocumentos } from './domain/acceso-documentos.port.js';
import type { FuentesDocumentosExternos } from './domain/documentos-externos.port.js';
import { CalculadoraFechaPresentacion } from './domain/fecha-presentacion.js';
import { cargarAvisoDatos } from './infrastructure/archivo-aviso-datos.js';
import { ArchivoCalendario } from './infrastructure/archivo-calendario.js';
import { Argon2HashClave } from './infrastructure/argon2-hash-clave.js';
import { CargoPdf } from './infrastructure/cargo-pdf.js';
import { CatalogoAdapter } from './infrastructure/catalogo.adapter.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { NotificacionesAdapter } from './infrastructure/notificaciones.adapter.js';
import { mensajeCargo, mensajeCodigo } from './infrastructure/plantillas-correo.js';
import { PgbossTareasRecepcion } from './infrastructure/pgboss-tareas.js';
import { PostgresAdjuntoRepository } from './infrastructure/postgres-adjunto.repository.js';
import { PostgresExpedienteRepository } from './infrastructure/postgres-expediente.repository.js';
import { PostgresVerificacionRepository } from './infrastructure/postgres-verificacion.repository.js';
import { ValidadorDocumentoArchivos } from './infrastructure/validador-documento.js';
import { VolumenAlmacenDocumentos } from './infrastructure/volumen-almacen-documentos.js';
import { crearLimitadoresPublicos } from './presentation/limites.middleware.js';
import { RecepcionController } from './presentation/recepcion.controller.js';
import { crearRutasRecepcion } from './presentation/recepcion.routes.js';
import { PublicoController } from './presentation/publico.controller.js';
import { crearRutasPublicas } from './presentation/publico.routes.js';
import {
  crearSubida,
  crearSubidaMultiple,
  type AntesDelPrimerArchivo,
} from './presentation/subida.middleware.js';

export const INSTITUCION = 'IES Público Manuel Antonio Hierro Pozo';
const MB = 1024 * 1024;

export interface DependenciasRecepcion {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  catalogo: Pick<ConsultaCatalogo, 'condicionOfrecible' | 'tiposOfrecibles'>;
  notificaciones: Pick<ModuloNotificaciones, 'programar' | 'enviosDe' | 'reenviar'>;
  /** Solo para mostrar quién revisó un ingreso (FR-026). */
  usuarios: Pick<ConsultaUsuarios, 'nombresDeUsuario'>;
  config: ConfigRecepcion;
  /** Parámetros de Argon2id (los de las contraseñas, research D5). */
  argon2: { memoriaKib: number; iteraciones: number };
  logger: Logger;
  reloj?: Reloj;
  /** Sin él, las rutas del personal quedan vacías. */
  requerirRol?: RequerirRol;
  /** Limpieza de temporales y verificación de documentos (historias 1 y 3). */
  tareas?: PgBoss;
  /** Raíz del volumen `archivos` (por defecto /datos). */
  raizArchivos?: string;
  /** Carpeta de config/ (dias-no-habiles.txt); por defecto `config/`. */
  directorioConfig?: string;
  /** Cada cuánto busca trabajos el consumidor de pg-boss, en segundos (las pruebas lo acortan). */
  sondeoTareasSegundos?: number;
  /** Regla de FR-026 de la 003 para las descargas de Mesa de Partes. Sin ella, todo se permite. */
  accesoDocumentos?: AccesoDocumentos;
  /** Documentos de otros módulos que se verifican con los de Recepción (FR-033 de 003). */
  documentosExternos: FuentesDocumentosExternos;
}

export async function crearModuloRecepcion(deps: DependenciasRecepcion) {
  const reloj = deps.reloj ?? relojDelSistema;
  const raiz = deps.raizArchivos ?? '/datos';
  const calendario = await ArchivoCalendario.cargar(
    path.join(deps.directorioConfig ?? path.resolve('config'), 'dias-no-habiles.txt'),
    deps.config.horario,
  );
  const almacen = new VolumenAlmacenDocumentos(raiz);
  const expedientes = new PostgresExpedienteRepository(deps.pool);
  const adjuntos = new PostgresAdjuntoRepository(deps.pool);
  const historial = new HistorialAdapter(deps.historial);
  const verificaciones = new PostgresVerificacionRepository(deps.pool);
  // Si el aviso falta, el módulo no arranca (FR-019): el formulario no puede pedir datos sin él.
  const aviso = await cargarAvisoDatos(
    deps.config.avisoDatos.ruta,
    deps.config.avisoDatos.validado,
  ).catch((error: unknown) => {
    deps.logger.error({ err: error }, 'No se pudo cargar el aviso de finalidad de los datos');
    throw error;
  });
  const hashClave = new Argon2HashClave(deps.argon2);
  const generadorCargo = new CargoPdf();

  const registrar = new RegistrarExpediente({
    expedientes,
    adjuntos,
    almacen,
    catalogo: new CatalogoAdapter(deps.catalogo),
    notificador: new NotificacionesAdapter(deps.notificaciones),
    historial,
    hashClave,
    generadorCargo,
    calculadora: new CalculadoraFechaPresentacion(deps.config.fechaPresentacionModo, calendario),
    mensajeCargo,
    reloj,
    uow: deps.uow,
    logger: deps.logger,
    config: {
      codigoFormato: deps.config.codigoFormato,
      envioMaximoBytes: deps.config.envioMaximoMb * MB,
      institucion: INSTITUCION,
    },
  });
  const validador = new ValidadorDocumentoArchivos({
    maximoBytes: deps.config.adjuntoMaximoMb * MB,
    zipDescomprimidoMaximoBytes: deps.config.zipDescomprimidoMaximoMb * MB,
    zipArchivosMaximo: deps.config.zipArchivosMaximo,
  });

  const notificador = new NotificacionesAdapter(deps.notificaciones);
  const verificacionCfg = {
    secreto: deps.config.secretoVerificacion,
    codigoMinutos: deps.config.verificacion.codigoMinutos,
    intentos: deps.config.verificacion.intentos,
    tokenMinutos: deps.config.verificacion.tokenMinutos,
  };
  const subirAdjunto = new SubirAdjuntoUseCase({
    adjuntos,
    almacen,
    validador,
    reloj,
    adjuntoTemporalHoras: deps.config.adjuntoTemporalHoras,
  });
  const limpiarTemporales = new LimpiarTemporalesUseCase({
    adjuntos,
    verificaciones,
    almacen,
    reloj,
    uow: deps.uow,
    logger: deps.logger,
  });
  const consultarCargo = new ConsultarCargoUseCase({
    expedientes,
    hashClave,
    generadorCargo,
    institucion: INSTITUCION,
  });
  const controlador = new PublicoController({
    aviso,
    listarTipos: listarTiposPublicos(deps.catalogo),
    solicitarCodigo: new SolicitarCodigoUseCase({
      verificaciones,
      notificador,
      historial,
      uow: deps.uow,
      reloj,
      mensajeCodigo: (d) => mensajeCodigo({ ...d, institucion: INSTITUCION }),
      config: { ...verificacionCfg, codigosPorCorreoHora: deps.config.limites.codigosCorreo },
    }),
    confirmarCodigo: new ConfirmarCodigoUseCase({
      verificaciones,
      uow: deps.uow,
      reloj,
      config: verificacionCfg,
    }),
    subirAdjunto,
    presentar: new PresentarVirtualUseCase({
      registrar,
      verificaciones,
      uow: deps.uow,
      reloj,
    }),
    consultarCargo,
  });
  const rutasPublicas = crearRutasPublicas({
    controlador,
    limites: crearLimitadoresPublicos(deps.config.limites),
    token: new ValidarTokenEnvio({ verificaciones, reloj: reloj }),
    subida: crearSubida({
      almacen,
      adjuntoMaximoMb: deps.config.adjuntoMaximoMb,
      logger: deps.logger,
    }),
  });

  const generarCargo = new GenerarCargoUseCase({
    expedientes,
    hashClave,
    generadorCargo,
    historial,
    reloj,
    institucion: INSTITUCION,
  });
  const verificarDocumentos = new VerificarDocumentosUseCase({
    expedientes,
    documentosExternos: deps.documentosExternos,
    almacen,
    historial,
    uow: deps.uow,
  });

  const accesoDocumentos = deps.accesoDocumentos ?? {
    tieneDerivacionVigente: () => Promise.resolve(true),
  };
  const marcarRevisado = new MarcarRevisadoUseCase({
    expedientes,
    historial,
    uow: deps.uow,
    reloj,
  });
  const confirmarAdjunto = new ConfirmarAdjuntoUseCase({
    adjuntos,
    almacen,
    uow: deps.uow,
    reloj,
  });
  const subidaPersonal = crearSubida({
    almacen,
    adjuntoMaximoMb: deps.config.adjuntoMaximoMb,
    logger: deps.logger,
  });
  const consultarExpediente = new ConsultarExpedienteUseCase({
    expedientes,
    notificador,
    usuarios: deps.usuarios,
    accesoDocumentos,
    historial,
    uow: deps.uow,
  });
  // Para Derivación (003; ADR-015): el acceso ya está decidido. No se entrega a ningún controlador.
  const descargarYaAutorizado = new DescargarYaAutorizadoUseCase({
    expedientes,
    almacen,
    historial,
    uow: deps.uow,
  });

  const rutasPersonal = deps.requerirRol
    ? crearRutasRecepcion({
        controlador: new RecepcionController({
          subirAdjunto,
          registrarPresencial: new RegistrarPresencialUseCase({ registrar }),
          consultarCargo,
          generarCargo,
          consultarBandeja: new ConsultarBandejaUseCase({ expedientes }),
          consultarExpediente,
          descargarDocumento: new DescargarDocumentoUseCase({
            expedientes,
            almacen,
            accesoDocumentos,
            historial,
            uow: deps.uow,
          }),
          marcarRevisado,
          reenviarCargo: new ReenviarCargoUseCase({
            expedientes,
            notificador,
            generadorCargo,
            mensajeCargo,
            reloj,
            institucion: INSTITUCION,
          }),
        }),
        requerirRol: deps.requerirRol,
        subida: subidaPersonal,
      })
    : Router();

  return {
    /** Rutas /publico/*: se montan ANTES de `autenticacion`; nunca leen la sesión (research D12). */
    rutasPublicas,
    /** Rutas /recepcion/*: después de la autenticación y del cambio obligatorio de contraseña. */
    rutas: rutasPersonal,
    /** Crea las carpetas del volumen y registra la limpieza de temporales (cada 30 min). */
    async registrarTareas(): Promise<void> {
      await almacen.prepararDirectorios();
      if (deps.tareas) {
        const tareas = new PgbossTareasRecepcion(deps.tareas, {
          ...(deps.sondeoTareasSegundos === undefined
            ? {}
            : { sondeoSegundos: deps.sondeoTareasSegundos }),
        });
        await tareas.registrarLimpieza(() => limpiarTemporales.ejecutar());
        await tareas.registrarVerificacion(deps.config.documentosVerificacionCron, () =>
          verificarDocumentos.ejecutar(),
        );
      }
    },
    /** Comando `verificar-documentos` y tarea semanal (FR-009): informa, nunca borra. */
    verificarDocumentos: () => verificarDocumentos.ejecutar(),
    /** Lo usarán Derivación (003), Observaciones (004) y Respuestas y Consulta (005). */
    expedientes: {
      obtenerResumen: (codigo: string) => expedientes.obtenerResumen(codigo),
      /** Solo para la consulta pública de Consulta (005): incluye el hash de la clave. */
      localizarPorCodigo: (codigo: string) => expedientes.localizarPorCodigo(codigo),
      obtenerResumenPorId: (id: string) => expedientes.obtenerResumenPorId(id),
      /**
       * Lo que Respuestas (005) necesita para avisar: si hay correo, sin entregarlo, y si el trámite
       * tiene costo. `null` si no existe.
       */
      datosParaRespuesta: async (id: string) => {
        const c = await expedientes.obtenerCompleto(id);
        if (!c) return null;
        return {
          id: c.id,
          codigo: c.codigo,
          correo: c.administrado.correo ?? null,
          conCosto: c.condiciones?.costo != null && Number(c.condiciones.costo) > 0,
          sinVoucher: c.sinVoucher,
        };
      },
      /**
       * 004 (ADR-026): los documentos presentados al ingresar, de solo lectura y sin registrar
       * EXPEDIENTE_CONSULTADO (la lista de FR-017 no es una consulta de datos personales).
       */
      documentosPresentados: async (id: string) => {
        const c = await expedientes.obtenerCompleto(id);
        return (c?.documentos ?? []).map((d) => ({
          id: d.id,
          clase: d.clase,
          nombreOriginal: d.nombreOriginal,
          tipoMime: d.tipoMime,
          tamanoBytes: d.tamanoBytes,
          incorporadoEn: d.incorporadoEn,
          sha256: d.sha256,
        }));
      },
      /** 004 (ADR-030): «<tipo de documento> <número>» del actor ADMINISTRADO; nada más. */
      identidadParaHistorial: async (id: string): Promise<string | null> => {
        const c = await expedientes.obtenerCompleto(id);
        return c ? `${c.administrado.tipoDocumento} ${c.administrado.numeroDocumento}` : null;
      },
      /** FR-032 de la 003; usa la transacción abierta. */
      marcarRevisadoSiFalta: (id: string, usuarioId: string) =>
        marcarRevisado.siFalta({ id, usuarioId }),
      marcarDerivado: (id: string, usuarioId: string, en: Date) =>
        expedientes.marcarDerivado(id, usuarioId, en),
      /** 005 (FR-021): una sola vez; Derivación lo invoca al archivar, en su misma transacción. */
      marcarArchivado: (id: string, usuarioId: string, en: Date) =>
        expedientes.marcarArchivado(id, usuarioId, en),
      /** Nombres de una página de la bandeja de un área: máximo 50 ids (003, research D7). */
      resumenesPorIds: (ids: string[]) => expedientes.resumenesPorIds(ids),
      /** Sin la clave; registra EXPEDIENTE_CONSULTADO con el origen (003). Usa la UoW abierta. */
      detalleParaPersonal: (
        id: string,
        contexto: { origen: 'DERIVACION'; derivacionIds: string[] },
      ) => consultarExpediente.paraPersonal(id, contexto),
    },
    /** Documentos del expediente vistos desde un área (003). No deciden el acceso. */
    documentos: {
      obtener: async (expedienteId: string, documentoId: string) => {
        const d = await expedientes.obtenerDocumento(expedienteId, documentoId);
        return d ? { id: d.id, clase: d.clase } : null;
      },
      /**
       * Quien llama YA decidió el acceso. Verifica la huella y registra DOCUMENTO_DESCARGADO (o
       * DOCUMENTO_ALTERADO) con `origen`. No es para las rutas de Recepción.
       */
      descargarYaAutorizado: (e: {
        expedienteId: string;
        documentoId: string;
        origen: 'DERIVACION';
        derivacionIds: string[];
      }) =>
        descargarYaAutorizado.ejecutar({
          expedienteId: e.expedienteId,
          documentoId: e.documentoId,
          detalle: { origen: e.origen, derivacionIds: e.derivacionIds },
        }),
    },
    /** El documento de derivación usa el mismo almacén (003, research D9). */
    archivos: {
      /** El archivo ya está en temporal/ (lo dejó `subidaPersonal`). */
      subirTemporal: (archivo: { id: string; nombreOriginal: string }, usuarioId: string) =>
        subirAdjunto.ejecutar({
          id: archivo.id,
          dueno: { tipo: 'USUARIO', id: usuarioId },
          clase: 'DOCUMENTO',
          nombreOriginal: archivo.nombreOriginal,
        }),
      confirmar: (temporalId: string, usuarioId: string) =>
        confirmarAdjunto.ejecutar(temporalId, usuarioId),
      descartar: (ruta: string) => almacen.quitarEnlace(ruta),
      /** Comprueba la huella antes de entregar; si no coincide, DocumentoAlteradoError. */
      leerVerificado: (ruta: string, sha256: Buffer) => almacen.leerVerificado(ruta, sha256),
      /**
       * 004 (ADR-025, ADR-026): subida de varios archivos de la subsanación pública. El gancho corre
       * antes de escribir el primer archivo, para autenticar sin escribir nada si no corresponde.
       */
      crearSubidaMultiple: (o: {
        maximoArchivos: number;
        envioMaximoMb: number;
        antesDelPrimerArchivo: AntesDelPrimerArchivo;
      }) =>
        crearSubidaMultiple({
          almacen,
          adjuntoMaximoMb: deps.config.adjuntoMaximoMb,
          envioMaximoMb: o.envioMaximoMb,
          maximoArchivos: o.maximoArchivos,
          antesDelPrimerArchivo: o.antesDelPrimerArchivo,
          logger: deps.logger,
        }),
      /**
       * Como `subirTemporal`, con un dueño efímero (32 bytes aleatorios de la petición, que no salen
       * del servidor): se guarda su SHA-256 como `token_envio_hash` (ADR-026).
       */
      subirTemporalDeEnvio: (archivo: { id: string; nombreOriginal: string }, dueno: Buffer) =>
        subirAdjunto.ejecutar({
          id: archivo.id,
          dueno: { tipo: 'TOKEN', tokenHash: createHash('sha256').update(dueno).digest() },
          clase: 'DOCUMENTO',
          nombreOriginal: archivo.nombreOriginal,
        }),
      confirmarDeEnvio: (temporalId: string, dueno: Buffer) =>
        confirmarAdjunto.ejecutarDeEnvio(temporalId, createHash('sha256').update(dueno).digest()),
      /** Quita el temporal de un envío rechazado (el archivo y su fila). Tolera lo que ya no esté. */
      descartarTemporalDeEnvio: async (temporalId: string): Promise<void> => {
        await almacen.borrarTemporal(temporalId).catch(() => undefined);
        await adjuntos.borrar(temporalId).catch(() => undefined);
      },
    },
    subidaPersonal,
    /** Núcleo común, para las historias 1 y 2 dentro del módulo. */
    nucleo: { registrar, validador, almacen, adjuntos, calendario, subirAdjunto },
  };
}

export type ModuloRecepcion = Awaited<ReturnType<typeof crearModuloRecepcion>>;
