/**
 * RegistrarObservacionUseCase (HU11, RF17; ADR-027, ADR-029, ADR-030). Una sola unidad de trabajo
 * (ADR-011): toma el bloqueo por expediente por la compuerta, decide con la política ya con el estado
 * visible, guarda, registra el evento y encola el aviso. Si algo falla no queda nada. No cambia las
 * derivaciones (FR-007).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  DatosInvalidosError,
  NoEncontradoError,
} from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { CompuertaExpediente } from '../domain/compuerta-expediente.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { Notificador } from '../domain/notificador.port.js';
import { Observacion } from '../domain/observacion.js';
import type { RepositorioObservaciones } from '../domain/observacion.repository.js';
import type { PoliticaObservacion } from '../domain/politica-observacion.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { avisoDe, type AvisoVista } from './estado-aviso.js';

export interface UsuarioQueObserva {
  id: string;
  nombreUsuario: string;
  rol: string;
  areaId: string;
  areaNombre: string;
}

export interface RegistrarObservacionComando {
  expedienteId: string;
  usuario: UsuarioQueObserva;
  claveIdempotencia: string;
  motivo: string;
}

export interface ResultadoRegistrarObservacion {
  observacion: Observacion;
  aviso: AvisoVista;
  repetida: boolean;
}

export interface DependenciasRegistrarObservacion {
  compuerta: Pick<CompuertaExpediente, 'adquirir'>;
  expedientes: ConsultaExpedientes;
  repositorio: Pick<
    RepositorioObservaciones,
    'buscarPorClave' | 'vigenteDe' | 'siguienteNumero' | 'insertar'
  >;
  notificador: Pick<Notificador, 'programarAviso' | 'estadosDe'>;
  historial: RegistroHistorial;
  politica: PoliticaObservacion;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class RegistrarObservacionUseCase {
  constructor(private readonly deps: DependenciasRegistrarObservacion) {}

  async ejecutar(c: RegistrarObservacionComando): Promise<ResultadoRegistrarObservacion> {
    try {
      return await this.deps.uow.ejecutar(() => this.registrar(c));
    } catch (error) {
      if (error instanceof AccesoDenegadoError) await this.registrarDenegado(c, error);
      throw error;
    }
  }

  private async registrar(c: RegistrarObservacionComando): Promise<ResultadoRegistrarObservacion> {
    const { compuerta, expedientes, repositorio, politica, historial, notificador } = this.deps;
    // Sección crítica por expediente: lo que otra persona hizo mientras se esperaba ya es visible.
    const estado = await compuerta.adquirir(c.expedienteId, c.usuario.areaId);

    const previa = await repositorio.buscarPorClave(c.usuario.id, c.claveIdempotencia);
    if (previa) return this.repetida(previa, c);

    const expediente = await expedientes.obtener(c.expedienteId);
    if (!expediente) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const vigente = await repositorio.vigenteDe(expediente.id);
    politica.exigirPuedeObservar(c.usuario, estado, { yaHayVigente: vigente !== null });

    const observacion = Observacion.crear({
      id: uuidv7(),
      expedienteId: expediente.id,
      expedienteCodigo: expediente.codigo,
      numero: await repositorio.siguienteNumero(expediente.id),
      motivo: c.motivo,
      areaId: c.usuario.areaId,
      areaNombre: c.usuario.areaNombre,
      responsableId: c.usuario.id,
      responsableRol: c.usuario.rol,
      // El aviso se identifica antes de guardar: la observación, inmutable, conserva el envío.
      envioId: expediente.tieneCorreo ? uuidv7() : null,
      claveIdempotencia: c.claveIdempotencia,
      registradaEn: this.deps.reloj.ahora(),
    });

    await repositorio.insertar(observacion);
    await historial.registrar({
      accion: 'OBSERVACION_REGISTRADA',
      entidad: { tipo: 'EXPEDIENTE', id: expediente.id, etiqueta: expediente.codigo },
      detalle: {
        observacionId: observacion.id,
        numero: observacion.numero,
        areaId: observacion.areaId,
        motivo: observacion.motivo,
        aviso: observacion.envioId !== null,
      },
    });
    if (observacion.envioId !== null) {
      await notificador.programarAviso(
        { expedienteId: expediente.id, expedienteCodigo: expediente.codigo },
        { envioId: observacion.envioId },
      );
    }
    return { observacion, aviso: avisoDe(observacion.envioId, new Map()), repetida: false };
  }

  private async repetida(
    previa: Observacion,
    c: RegistrarObservacionComando,
  ): Promise<ResultadoRegistrarObservacion> {
    if (previa.expedienteId !== c.expedienteId) {
      throw new DatosInvalidosError('Idempotency-Key', 'Esa clave ya se usó en otra operación.');
    }
    const estados = await this.deps.notificador.estadosDe(c.expedienteId);
    return { observacion: previa, aviso: avisoDe(previa.envioId, estados), repetida: true };
  }

  /** En su propia transacción: debe quedar aunque la observación se revierta (FR-010). */
  private async registrarDenegado(c: RegistrarObservacionComando, error: AccesoDenegadoError) {
    const expediente = await this.deps.expedientes.obtener(c.expedienteId);
    if (!expediente) return;
    await this.deps.uow.ejecutar(() =>
      this.deps.historial.registrar({
        accion: 'ACCESO_DENEGADO',
        entidad: { tipo: 'EXPEDIENTE', id: expediente.id, etiqueta: expediente.codigo },
        detalle: { motivo: error.codigo },
      }),
    );
  }
}
