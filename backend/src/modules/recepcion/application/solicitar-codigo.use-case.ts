/**
 * SolicitarCodigoUseCase (T071; FR-004, FR-022, FR-027; research D6, D8, D11). Crea la
 * verificación, programa el correo con el código (en segundo plano, por Notificaciones) y
 * registra VERIFICACION_CORREO_SOLICITADA con el actor ANONIMO y el correo enmascarado. El límite
 * de códigos por correo se cuenta en la base, bajo bloqueo, para que dos solicitudes simultáneas
 * no lo superen.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { DatosInvalidosError, DemasiadasPeticionesError } from '../../../shared/errores.js';
import { mensajeReintento } from '../../../shared/mensaje-reintento.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { Notificador } from '../domain/notificador.port.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';
import {
  enmascararCorreo,
  generarCodigo,
  VerificacionCorreo,
  type ConfigVerificacion,
} from '../domain/verificacion-correo.js';

const HORA = 3_600_000;
const FORMATO_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface DependenciasSolicitarCodigo {
  verificaciones: RepositorioVerificaciones;
  notificador: Pick<Notificador, 'programar'>;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
  mensajeCodigo: (datos: { codigo: string; minutos: number }) => {
    asunto: string;
    texto: string;
    html: string;
  };
  config: ConfigVerificacion & { codigosPorCorreoHora: number };
  generarCodigo?: () => string;
  generarId?: () => string;
}

export class SolicitarCodigoUseCase {
  constructor(private readonly deps: DependenciasSolicitarCodigo) {}

  async ejecutar(entrada: {
    correo: string;
    ip: string;
  }): Promise<{ id: string; codigoExpiraEn: Date }> {
    const correo = entrada.correo.trim().toLowerCase();
    if (correo.length > 254 || !FORMATO_CORREO.test(correo)) {
      throw new DatosInvalidosError('correo', 'Escriba un correo electrónico válido.');
    }
    const enmascarado = enmascararCorreo(correo);
    const ahora = this.deps.reloj.ahora();
    const id = (this.deps.generarId ?? uuidv7)();
    const codigo = (this.deps.generarCodigo ?? generarCodigo)();
    const verificacion = VerificacionCorreo.nueva(
      { id, correo, ip: entrada.ip, codigo, ahora },
      this.deps.config,
    );
    const contenido = this.deps.mensajeCodigo({
      codigo,
      minutos: this.deps.config.codigoMinutos,
    });

    await this.deps.uow.ejecutar(async () => {
      const limite = this.deps.config.codigosPorCorreoHora;
      const fechas = await this.deps.verificaciones.fechasDelCorreoDesde(
        correo,
        new Date(ahora.getTime() - HORA),
      );
      if (fechas.length >= limite) {
        const reintentarEn = new Date(fechas[fechas.length - limite]!.getTime() + HORA);
        throw new DemasiadasPeticionesError(
          mensajeReintento(
            `Ya se enviaron ${limite} códigos a este correo en la última hora.`,
            reintentarEn,
          ),
          reintentarEn,
        );
      }
      await this.deps.verificaciones.crear(verificacion);
      const actor = { tipo: 'ANONIMO' as const, nombreUsuario: enmascarado };
      await this.deps.notificador.programar(
        {
          plantilla: 'CODIGO_VERIFICACION',
          destinatario: correo,
          referencia: { tipo: 'VERIFICACION_CORREO', id, etiqueta: enmascarado },
          ...contenido,
          incluyeClave: false,
        },
        { actor },
      );
      await this.deps.historial.registrar({
        actor,
        accion: 'VERIFICACION_CORREO_SOLICITADA',
        entidad: { tipo: 'VERIFICACION_CORREO', id, etiqueta: enmascarado },
        detalle: {
          correo: enmascarado,
          codigoExpiraEn: verificacion.datos.codigoExpiraEn.toISOString(),
        },
      });
    });
    return { id, codigoExpiraEn: verificacion.datos.codigoExpiraEn };
  }
}
