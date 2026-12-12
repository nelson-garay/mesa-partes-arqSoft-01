/**
 * AutenticadorConsulta (T056; research D2 y D4, ADR-016, ADR-017): las credenciales de la consulta
 * pública, con el MISMO trabajo para un código inexistente, una clave incorrecta y una forma
 * inválida. Orden fijo:
 *
 *   1. interpretar la forma (relleno si es inválida; no hay camino rápido);
 *   2. reservar el origen y, si pasa, el código (sentencias autónomas, fuera de la unidad de
 *      trabajo): con el origen bloqueado, 429 sin tocar el contador del código; con el código
 *      bloqueado, se devuelve la reserva del origen;
 *   3. localizar el expediente por código;
 *   4. verificar con Argon2id SIEMPRE: contra el hash real o contra el simulado;
 *   5. devolver las reservas solo si la clave fue correcta;
 *   6. registrar el evento de la denegación (una escritura, exista o no el expediente).
 *
 * Un fallo al registrar el evento no baja los contadores: ya se confirmaron en el paso 2. Un fallo
 * de los contadores falla cerrado: no se consulta sin límite. La clave nunca se registra.
 */
import {
  cumpleFormaDeCodigo,
  interpretarCredenciales,
  type CredencialesDeConsulta,
} from '../domain/credenciales.js';
import type { ContadoresDeIntentos } from '../domain/contadores-intentos.port.js';
import type {
  ExpedientePublico,
  ExpedientesPublicos,
} from '../domain/expedientes-publicos.port.js';
import type { LimiteIntentos, ResultadoReserva } from '../domain/politica-intentos.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { VerificadorClave } from '../domain/verificador-clave.port.js';

export interface EntradaDeConsulta extends CredencialesDeConsulta {
  /** Origen ya normalizado (`normalizarOrigen`). */
  origen: string;
}

export type ResultadoDeAutenticacion =
  | { tipo: 'ACIERTO'; expediente: ExpedientePublico; origenAbreviado: string }
  | { tipo: 'DENEGADO' }
  | { tipo: 'BLOQUEADO' };

export interface DependenciasAutenticador {
  contadores: ContadoresDeIntentos;
  expedientes: ExpedientesPublicos;
  verificador: VerificadorClave;
  historial: RegistroHistorial;
  /** HMAC-SHA256 con el secreto de la aplicación y un prefijo de contexto (research D3). */
  huella: (contexto: 'consulta-origen' | 'consulta-codigo', texto: string) => Buffer;
  limites: { codigo: LimiteIntentos; origen: LimiteIntentos };
}

export const ETIQUETA_FORMA_INVALIDA = 'código con formato inválido';

export class AutenticadorConsulta {
  constructor(private readonly deps: DependenciasAutenticador) {}

  /**
   * `comprobacionAdicional` solo se evalúa con la clave ya verificada como correcta: si devuelve
   * `false` (p. ej. un documento de otro expediente) cuenta como un fallo más y no devuelve las
   * reservas, igual que una clave incorrecta (escenario 7 de la historia 3).
   */
  async autenticar(
    entrada: EntradaDeConsulta,
    comprobacionAdicional?: (expediente: ExpedientePublico) => Promise<boolean>,
  ): Promise<ResultadoDeAutenticacion> {
    const { contadores, expedientes, verificador, historial, huella, limites } = this.deps;
    const credenciales = interpretarCredenciales(entrada);
    const claveOrigen = huella('consulta-origen', entrada.origen);
    const claveCodigo = huella('consulta-codigo', credenciales.codigo);
    const origenAbreviado = claveOrigen.toString('hex').slice(0, 16);

    const reservaOrigen = await contadores.reservar('ORIGEN', claveOrigen, limites.origen);
    if (!reservaOrigen.permitido) {
      await this.registrarBloqueo(reservaOrigen, 'ORIGEN', origenAbreviado);
      return { tipo: 'BLOQUEADO' };
    }
    const reservaCodigo = await contadores.reservar('CODIGO', claveCodigo, limites.codigo);
    if (!reservaCodigo.permitido) {
      await contadores.devolver('ORIGEN', claveOrigen, reservaOrigen);
      await this.registrarBloqueo(reservaCodigo, 'CODIGO', origenAbreviado);
      return { tipo: 'BLOQUEADO' };
    }

    const expediente = await expedientes.localizar(credenciales.codigo);
    const hash = expediente?.claveHash ?? verificador.hashSimulado;
    const correcta = await verificador.verificar(hash, credenciales.clave);
    const acierto =
      credenciales.valida &&
      expediente !== null &&
      correcta &&
      (comprobacionAdicional ? await comprobacionAdicional(expediente) : true);

    if (acierto && expediente) {
      await contadores.devolver('CODIGO', claveCodigo, reservaCodigo);
      await contadores.devolver('ORIGEN', claveOrigen, reservaOrigen);
      return { tipo: 'ACIERTO', expediente, origenAbreviado };
    }

    await historial.registrar({
      accion: 'SEGUIMIENTO_DENEGADO',
      entidad: {
        tipo: 'EXPEDIENTE',
        ...(expediente ? { id: expediente.id } : {}),
        etiqueta: expediente
          ? expediente.codigo
          : credenciales.valida && cumpleFormaDeCodigo(credenciales.codigo)
            ? credenciales.codigo
            : ETIQUETA_FORMA_INVALIDA,
      },
      detalle: {
        origen: origenAbreviado,
        contadorCodigo: reservaCodigo.intentos,
        contadorOrigen: reservaOrigen.intentos,
      },
    });
    return { tipo: 'DENEGADO' };
  }

  /** Un solo SEGUIMIENTO_BLOQUEADO por bloqueo: los demás intentos bloqueados no escriben. */
  private async registrarBloqueo(
    reserva: ResultadoReserva,
    limite: 'CODIGO' | 'ORIGEN',
    origen: string,
  ): Promise<void> {
    if (!reserva.fijoElBloqueo) return;
    await this.deps.historial.registrar({
      accion: 'SEGUIMIENTO_BLOQUEADO',
      entidad: { tipo: 'EXPEDIENTE', etiqueta: 'consulta bloqueada' },
      detalle: { origen, limite, bloqueadoHasta: reserva.bloqueadoHasta?.toISOString() ?? null },
    });
  }
}
