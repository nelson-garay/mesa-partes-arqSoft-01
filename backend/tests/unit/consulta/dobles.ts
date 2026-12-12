// Dobles de los puertos de Consulta para las pruebas unitarias de los casos de uso (005).
import { createHmac } from 'node:crypto';
import { AutenticadorConsulta } from '../../../src/modules/consulta/application/autenticador-consulta.js';
import type { ContadoresDeIntentos } from '../../../src/modules/consulta/domain/contadores-intentos.port.js';
import type {
  ExpedientePublico,
  ExpedientesPublicos,
} from '../../../src/modules/consulta/domain/expedientes-publicos.port.js';
import {
  PoliticaIntentos,
  type EstadoContador,
  type LimiteIntentos,
  type ResultadoReserva,
  type TipoContador,
} from '../../../src/modules/consulta/domain/politica-intentos.js';
import type {
  EventoConsulta,
  RegistroHistorial,
} from '../../../src/modules/consulta/domain/registro-historial.port.js';
import type { VerificadorClave } from '../../../src/modules/consulta/domain/verificador-clave.port.js';

export const CLAVE_BUENA = 'ABCD1234EFGH';
export const CODIGO = 'EXP-2026-000001';
export const ORIGEN = '190.12.34.56';
export const LIMITE_CODIGO: LimiteIntentos = {
  intentos: 5,
  ventanaMinutos: 15,
  bloqueoMinutos: 15,
};
export const LIMITE_ORIGEN: LimiteIntentos = {
  intentos: 20,
  ventanaMinutos: 60,
  bloqueoMinutos: 60,
};

export const expedienteDePrueba: ExpedientePublico = {
  id: '0193a5c2-0000-7000-8000-0000000000e1',
  codigo: CODIGO,
  claveHash: `hash:${CLAVE_BUENA}`,
  recibidoEn: new Date('2026-12-02T15:00:00.000Z'),
  tipoTramite: 'Constancia de estudios',
};

/** Contadores en memoria que cuentan las llamadas y aplican la misma regla que PostgreSQL. */
export class ContadoresEnMemoria implements ContadoresDeIntentos {
  readonly estados = new Map<string, EstadoContador>();
  readonly reservas: Array<{ tipo: TipoContador }> = [];
  readonly devoluciones: Array<{ tipo: TipoContador }> = [];
  ahora = new Date('2026-12-12T15:00:00.000Z');
  falloAlReservar: Error | null = null;

  private id = (tipo: TipoContador, clave: Buffer) => `${tipo}:${clave.toString('hex')}`;

  async reservar(
    tipo: TipoContador,
    clave: Buffer,
    limite: LimiteIntentos,
  ): Promise<ResultadoReserva> {
    if (this.falloAlReservar) throw this.falloAlReservar;
    this.reservas.push({ tipo });
    const k = this.id(tipo, clave);
    const r = new PoliticaIntentos(limite).reservar(this.estados.get(k) ?? null, this.ahora);
    this.estados.set(k, r.estado);
    return {
      permitido: r.permitido,
      bloqueadoHasta: r.bloqueadoHasta,
      fijoElBloqueo: r.fijoElBloqueo,
      intentos: r.intentos,
      ventanaDesde: r.ventanaDesde,
    };
  }

  async devolver(tipo: TipoContador, clave: Buffer, reserva: ResultadoReserva): Promise<void> {
    this.devoluciones.push({ tipo });
    const k = this.id(tipo, clave);
    const actual = this.estados.get(k);
    if (actual) {
      this.estados.set(
        k,
        new PoliticaIntentos(LIMITE_CODIGO).devolver(actual, reserva.ventanaDesde),
      );
    }
  }

  async limpiar(): Promise<number> {
    return 0;
  }

  intentosDe(tipo: TipoContador, clave: Buffer): number {
    return this.estados.get(this.id(tipo, clave))?.intentos ?? 0;
  }
}

export class VerificadorEspia implements VerificadorClave {
  readonly hashSimulado = 'hash:simulado';
  readonly llamadas: Array<{ hash: string; clave: string }> = [];
  async verificar(hash: string, clave: string): Promise<boolean> {
    this.llamadas.push({ hash, clave });
    return hash === `hash:${clave}`;
  }
}

export class HistorialEspia implements RegistroHistorial {
  readonly eventos: EventoConsulta[] = [];
  falla: Error | null = null;
  async registrar(evento: EventoConsulta): Promise<void> {
    if (this.falla) throw this.falla;
    this.eventos.push(evento);
  }
}

export const huellaDePrueba = (contexto: string, texto: string) =>
  createHmac('sha256', 'secreto-de-prueba').update(`${contexto}:${texto}`).digest();

export function armarAutenticador(
  existente: ExpedientePublico | null = expedienteDePrueba,
  contadores = new ContadoresEnMemoria(),
) {
  const verificador = new VerificadorEspia();
  const historial = new HistorialEspia();
  const localizados: string[] = [];
  const expedientes: ExpedientesPublicos = {
    async localizar(codigo) {
      localizados.push(codigo);
      return existente && existente.codigo === codigo ? existente : null;
    },
  };
  const autenticador = new AutenticadorConsulta({
    contadores,
    expedientes,
    verificador,
    historial,
    huella: huellaDePrueba,
    limites: { codigo: LIMITE_CODIGO, origen: LIMITE_ORIGEN },
  });
  return { autenticador, contadores, verificador, historial, localizados };
}
