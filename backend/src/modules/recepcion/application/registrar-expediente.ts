/**
 * Registro común a los dos canales (T056). Orden del registro (research D4): el correlativo
 * serializa a todos los registros del año desde que se toma hasta el commit, así que se toma LO
 * MÁS TARDE POSIBLE y todo lo lento va fuera de ese tramo.
 *
 * 1. Antes de abrir la transacción: normalizar datos, generar la clave y su hash Argon2id (el paso
 *    más lento), los ids del expediente y del envío, y la fecha de presentación.
 * 2. Dentro, antes del correlativo: idempotencia, consumo del token (si lo hay), condición
 *    ofrecible con FOR SHARE, adjuntos con FOR UPDATE, reglas y enlaces de los archivos.
 * 3. El correlativo, seguido de inmediato por los INSERT del expediente, del administrado y de
 *    los documentos.
 * 4. El PDF del cargo (si falla, no aborta), el correo cifrado y los eventos del historial.
 * 5. Commit. Después: borrar los temporales.
 * Si la transacción falla, se quitan los enlaces creados (mejor esfuerzo; si no se puede, el
 * archivo queda huérfano y lo reporta la verificación semanal, research D2).
 */
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { ReglaNegocioError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type {
  AdjuntoTemporal,
  DuenoAdjunto,
  RepositorioAdjuntos,
} from '../domain/adjunto.repository.js';
import {
  identificacionAdministrado,
  normalizarAdministrado,
  type DatosAdministrado,
} from '../domain/administrado.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import type { Catalogo, CondicionOfrecible } from '../domain/catalogo.port.js';
import { generarClaveConsulta } from '../domain/clave-consulta.js';
import { formatearCodigo } from '../domain/codigo-expediente.js';
import { rutaDocumento, type NuevoDocumento } from '../domain/documento.js';
import {
  validarObjetoDelIngreso,
  type NuevoExpediente,
  type ObjetoDelIngreso,
} from '../domain/expediente.js';
import type {
  ExpedienteRegistrado,
  RepositorioExpedientes,
} from '../domain/expediente.repository.js';
import {
  anioEnLima,
  type CalculadoraFechaPresentacion,
  type CanalIngreso,
} from '../domain/fecha-presentacion.js';
import type { DatosCargo, GeneradorCargo } from '../domain/generador-cargo.port.js';
import type { HashClave } from '../domain/hash-clave.port.js';
import type { Notificador } from '../domain/notificador.port.js';
import { evaluarAdjuntos } from '../domain/reglas-adjuntos.js';
import type { ActorRecepcion, RegistroHistorial } from '../domain/registro-historial.port.js';

export interface SolicitudRegistro {
  canal: CanalIngreso;
  /** Cabecera Idempotency-Key (research D8). */
  claveIdempotencia: string;
  objeto: ObjetoDelIngreso;
  administrado: DatosAdministrado;
  /** true en el canal virtual (FR-004). */
  correoVerificado: boolean;
  adjuntoIds: string[];
  dueno: DuenoAdjunto;
  /** Actor de los eventos: ADMINISTRADO (virtual) o el operador (presencial). */
  actor: ActorRecepcion;
  /** El operador que registra (solo presencial). */
  registradoPor?: string;
  /** Se ejecuta dentro de la transacción antes de todo lo demás (p. ej., consumir el token). */
  alComenzar?: () => Promise<void>;
  /** Se ejecuta dentro de la transacción, justo después de insertar el expediente (p. ej., anotarlo en el token). */
  alRegistrar?: (expediente: ExpedienteRegistrado) => Promise<void>;
  /** Un envío repetido con la misma clave solo devuelve el expediente si es del mismo dueño. */
  esDelMismoDueno?: (existente: ExpedienteRegistrado) => Promise<boolean>;
  /** Detalle extra de EXPEDIENTE_REGISTRADO (p. ej., verificacionCorreo, research D6). */
  detalleExtra?: Record<string, unknown>;
}

export interface DocumentoRegistrado {
  id: string;
  clase: NuevoDocumento['clase'];
  nombreOriginal: string;
  tipoMime: NuevoDocumento['tipoMime'];
  tamanoBytes: number;
  sha256: string;
}

export type ResultadoRegistro =
  | {
      repetido: false;
      expediente: ExpedienteRegistrado;
      documentos: DocumentoRegistrado[];
      /** Se entrega UNA sola vez (FR-017). */
      claveConsulta: string;
      /** El PDF del cargo con la clave, o null si no se pudo generar (research D3). */
      cargoPdf: Buffer | null;
      sinVoucher: boolean;
      envioId: string | null;
      datosCargo: DatosCargo;
    }
  | {
      repetido: true;
      expediente: ExpedienteRegistrado;
      claveConsulta?: undefined;
      cargoPdf?: undefined;
    };

export interface DependenciasRegistro {
  expedientes: Pick<
    RepositorioExpedientes,
    | 'buscarPorIdempotencia'
    | 'siguienteCorrelativo'
    | 'insertar'
    | 'obtenerResumen'
    | 'obtenerCompleto'
  >;
  adjuntos: RepositorioAdjuntos;
  almacen: AlmacenDocumentos;
  catalogo: Catalogo;
  notificador: Pick<Notificador, 'programar'>;
  historial: RegistroHistorial;
  hashClave: HashClave;
  generadorCargo: GeneradorCargo;
  calculadora: CalculadoraFechaPresentacion;
  mensajeCargo: (
    datos: DatosCargo,
    opciones: { conPdf: boolean },
  ) => {
    asunto: string;
    texto: string;
    html: string;
  };
  reloj: Reloj;
  uow: UnidadDeTrabajo;
  logger: Pick<Logger, 'error' | 'warn'>;
  config: { codigoFormato: string; envioMaximoBytes: number; institucion: string };
}

const esIdempotenciaRepetida = (error: unknown) =>
  (error as { constraint?: string }).constraint === 'expediente_idempotencia_unica';

export class RegistrarExpediente {
  constructor(private readonly deps: DependenciasRegistro) {}

  async ejecutar(s: SolicitudRegistro): Promise<ResultadoRegistro> {
    // ---- 1. Fuera de la transacción ------------------------------------------------------
    validarObjetoDelIngreso(s.objeto);
    const administrado = normalizarAdministrado(s.administrado);
    const claveConsulta = generarClaveConsulta();
    const claveConsultaHash = await this.deps.hashClave.calcular(claveConsulta);
    const expedienteId = uuidv7();
    const envioId = administrado.correo ? uuidv7() : null;
    const recibidoEn = this.deps.reloj.ahora();
    const fecha = this.deps.calculadora.calcular(recibidoEn, s.canal);
    const enlazados: string[] = [];

    try {
      return await this.deps.uow.ejecutar(async () => {
        // ---- 2. Antes del correlativo ------------------------------------------------------
        const existente = await this.deps.expedientes.buscarPorIdempotencia(s.claveIdempotencia);
        if (existente) return this.repetido(existente, s);
        await s.alComenzar?.();

        let condicion: CondicionOfrecible | null = null;
        if (s.objeto.tipoTramiteId) {
          condicion = await this.deps.catalogo.condicionOfrecible(s.objeto.tipoTramiteId);
          if (!condicion) {
            throw new ReglaNegocioError(
              'El tipo de trámite ya no se ofrece. Elija un tipo vigente.',
              'TIPO_NO_OFRECIBLE',
            );
          }
        }

        const adjuntos = await this.deps.adjuntos.bloquearDeDueno(s.dueno, [
          ...new Set(s.adjuntoIds),
        ]);
        const disponibles = adjuntos.filter((a) => a.usadoEn === null && a.expiraEn > recibidoEn);
        if (disponibles.length !== new Set(s.adjuntoIds).size) {
          throw new ReglaNegocioError(
            'Algún adjunto ya no está disponible (venció, ya se usó o no es suyo). Vuelva a adjuntarlo.',
            'ADJUNTO_NO_DISPONIBLE',
          );
        }
        const evaluacion = evaluarAdjuntos({
          canal: s.canal,
          conCosto: condicion !== null && Number(condicion.costo) > 0,
          fueraDelCatalogo: s.objeto.fueraDelCatalogo !== undefined,
          adjuntos: disponibles,
          envioMaximoBytes: this.deps.config.envioMaximoBytes,
        });

        const documentos = evaluacion.unicos.map((a) => this.nuevoDocumento(a, recibidoEn, s));
        for (const [i, d] of documentos.entries()) {
          await this.deps.almacen.enlazar(evaluacion.unicos[i]!.id, d.ruta);
          enlazados.push(d.ruta);
        }

        // ---- 3. Correlativo e INSERT -----------------------------------------------------
        const anio = anioEnLima(recibidoEn);
        const correlativo = await this.deps.expedientes.siguienteCorrelativo(anio);
        const codigo = formatearCodigo(this.deps.config.codigoFormato, anio, correlativo);
        const expediente: NuevoExpediente = {
          id: expedienteId,
          codigo,
          anio,
          correlativo,
          canal: s.canal,
          recibidoEn,
          fechaPresentacion: fecha.fecha,
          reglaFechaPresentacion: fecha.regla,
          tipoTramiteId: condicion?.tipoTramiteId ?? null,
          condicionTipoTramiteId: condicion?.id ?? null,
          condiciones: condicion
            ? {
                nombreTipo: condicion.nombreTipo,
                numeroVersion: condicion.numeroVersion,
                requisitos: condicion.requisitos,
                costo: condicion.costo,
                plazoDiasHabiles: condicion.plazoDiasHabiles,
                areaDestinoId: condicion.areaDestinoId,
              }
            : null,
          claseDocumento: s.objeto.fueraDelCatalogo?.clase ?? null,
          asunto: s.objeto.fueraDelCatalogo?.asunto.trim() ?? null,
          sinVoucher: evaluacion.sinVoucher,
          claveConsultaHash,
          claveIdempotencia: s.claveIdempotencia,
          registradoPor: s.canal === 'PRESENCIAL' ? (s.registradoPor ?? null) : null,
        };
        await this.deps.expedientes.insertar(
          expediente,
          { ...administrado, correoVerificado: s.correoVerificado },
          documentos,
        );
        await this.deps.adjuntos.marcarUsados(
          disponibles.map((a) => a.id),
          recibidoEn,
        );
        await s.alRegistrar?.({
          id: expedienteId,
          codigo,
          correlativo,
          canal: s.canal,
          recibidoEn,
          fechaPresentacion: fecha.fecha,
          registradoPor: expediente.registradoPor,
        });

        // ---- 4. Cargo, correo y eventos ----------------------------------------------------
        const datosCargo: DatosCargo = {
          institucion: this.deps.config.institucion,
          codigo,
          canal: s.canal,
          recibidoEn,
          fechaPresentacion: fecha.fecha,
          ...(condicion
            ? {
                tipoTramite: {
                  nombre: condicion.nombreTipo,
                  numeroVersion: condicion.numeroVersion,
                  requisitos: condicion.requisitos,
                  costo: condicion.costo,
                  plazoDiasHabiles: condicion.plazoDiasHabiles,
                },
              }
            : {}),
          ...(s.objeto.fueraDelCatalogo
            ? {
                fueraDelCatalogo: {
                  clase: s.objeto.fueraDelCatalogo.clase,
                  asunto: s.objeto.fueraDelCatalogo.asunto.trim(),
                },
              }
            : {}),
          administrado: {
            nombres: administrado.nombres,
            apellidos: administrado.apellidos,
            tipoDocumento: administrado.tipoDocumento,
            numeroDocumento: administrado.numeroDocumento,
            ...(administrado.razonSocial
              ? { razonSocial: administrado.razonSocial, ruc: administrado.ruc! }
              : {}),
          },
          documentos: documentos.map((d) => ({
            nombre: d.nombreOriginal,
            clase: d.clase,
            sha256Hex: d.sha256.toString('hex'),
          })),
          sinVoucher: evaluacion.sinVoucher,
        };
        const cargoPdf = await this.generarCargo({ ...datosCargo, claveConsulta }, codigo);

        if (administrado.correo && envioId) {
          const contenido = this.deps.mensajeCargo(
            { ...datosCargo, claveConsulta },
            { conPdf: cargoPdf !== null },
          );
          await this.deps.notificador.programar(
            {
              plantilla: 'CARGO_RECEPCION',
              destinatario: administrado.correo,
              referencia: { tipo: 'EXPEDIENTE', id: expedienteId, etiqueta: codigo },
              ...contenido,
              adjuntos: cargoPdf
                ? [{ nombre: `cargo-${codigo}.pdf`, tipo: 'application/pdf', contenido: cargoPdf }]
                : [],
              incluyeClave: true,
            },
            { envioId, actor: s.actor },
          );
        }

        const entidad = { tipo: 'EXPEDIENTE' as const, id: expedienteId, etiqueta: codigo };
        await this.deps.historial.registrar({
          actor: s.actor,
          accion: 'EXPEDIENTE_REGISTRADO',
          entidad,
          detalle: {
            canal: s.canal,
            administrado: identificacionAdministrado(administrado),
            ...(condicion
              ? {
                  tipoTramiteId: condicion.tipoTramiteId,
                  condicionTipoTramiteId: condicion.id,
                  numeroVersion: condicion.numeroVersion,
                }
              : { claseDocumento: s.objeto.fueraDelCatalogo?.clase }),
            fechaPresentacion: fecha.fecha,
            reglaFechaPresentacion: fecha.regla,
            documentos: documentos.map((d) => ({
              id: d.id,
              clase: d.clase,
              huella: d.sha256.toString('hex'),
            })),
            sinVoucher: evaluacion.sinVoucher,
            correoProgramado: envioId !== null,
            cargoPdf: cargoPdf ? 'GENERADO' : 'NO_GENERADO',
            ...(s.detalleExtra ?? {}),
          },
        });
        for (const d of documentos) {
          await this.deps.historial.registrar({
            actor: s.actor,
            accion: 'DOCUMENTO_INCORPORADO',
            entidad,
            detalle: {
              documentoId: d.id,
              clase: d.clase,
              nombre: d.nombreOriginal,
              tipo: d.tipoMime,
              tamanoBytes: d.tamanoBytes,
              huella: d.sha256.toString('hex'),
            },
          });
        }

        // ---- 5. Después de confirmar: los temporales -----------------------------------------
        const confirmados = evaluacion.unicos.map((a, i) => ({
          id: a.id,
          ruta: documentos[i]!.ruta,
        }));
        const duplicados = evaluacion.duplicados.map((a) => a.id);
        this.deps.uow.despuesDeConfirmar(async () => {
          for (const c of confirmados) await this.deps.almacen.confirmar(c.id, c.ruta);
          for (const id of duplicados) await this.deps.almacen.borrarTemporal(id);
        });

        return {
          repetido: false as const,
          expediente: {
            id: expedienteId,
            codigo,
            correlativo,
            canal: s.canal,
            recibidoEn,
            fechaPresentacion: fecha.fecha,
            registradoPor: expediente.registradoPor,
          },
          documentos: documentos.map((d) => ({
            id: d.id,
            clase: d.clase,
            nombreOriginal: d.nombreOriginal,
            tipoMime: d.tipoMime,
            tamanoBytes: d.tamanoBytes,
            sha256: d.sha256.toString('hex'),
          })),
          claveConsulta,
          cargoPdf,
          sinVoucher: evaluacion.sinVoucher,
          envioId,
          datosCargo,
        };
      });
    } catch (error) {
      for (const ruta of enlazados) {
        await this.deps.almacen
          .quitarEnlace(ruta)
          .catch((e: unknown) =>
            this.deps.logger.error(
              { err: e, ruta },
              'No se pudo quitar el enlace de un registro revertido: queda huérfano',
            ),
          );
      }
      // Dos envíos simultáneos con la misma clave: el segundo devuelve el del primero.
      if (esIdempotenciaRepetida(error)) {
        const existente = await this.deps.expedientes.buscarPorIdempotencia(s.claveIdempotencia);
        if (existente) return this.repetido(existente, s);
      }
      throw error;
    }
  }

  private async repetido(
    existente: ExpedienteRegistrado,
    s: SolicitudRegistro,
  ): Promise<ResultadoRegistro> {
    const mismoDueno = s.esDelMismoDueno
      ? await s.esDelMismoDueno(existente)
      : s.dueno.tipo === 'USUARIO' && existente.registradoPor === s.dueno.id;
    if (!mismoDueno) {
      throw new ReglaNegocioError(
        'Esa clave de idempotencia ya se usó en otro registro.',
        'IDEMPOTENCIA_CONFLICTO',
      );
    }
    return { repetido: true, expediente: existente };
  }

  private nuevoDocumento(
    a: AdjuntoTemporal,
    incorporadoEn: Date,
    s: SolicitudRegistro,
  ): NuevoDocumento {
    const id = uuidv7();
    return {
      id,
      clase: a.clase,
      nombreOriginal: a.nombreOriginal,
      tipoMime: a.tipoMime,
      tamanoBytes: a.tamanoBytes,
      sha256: a.sha256,
      ruta: rutaDocumento(id, incorporadoEn),
      incorporadoEn,
      incorporadoPorTipo: s.canal === 'PRESENCIAL' ? 'USUARIO' : 'ADMINISTRADO',
      incorporadoPorId: s.canal === 'PRESENCIAL' ? (s.registradoPor ?? null) : null,
    };
  }

  private async generarCargo(datos: DatosCargo, codigo: string): Promise<Buffer | null> {
    try {
      return await this.deps.generadorCargo.generar(datos);
    } catch (error) {
      // El registro nunca falla por el cargo (research D3): se registra sin PDF.
      this.deps.logger.error({ err: error, codigo }, 'No se pudo generar el PDF del cargo');
      return null;
    }
  }
}
