// Dobles en memoria de los puertos de Notificaciones (T022).
import type { ColaEnvios } from '../../../src/modules/notificaciones/domain/cola-envios.port.js';
import type { Cifrador } from '../../../src/modules/notificaciones/domain/cifrador.port.js';
import type {
  CorreoSaliente,
  EnvioCorreo,
} from '../../../src/modules/notificaciones/domain/envio-correo.port.js';
import { Envio } from '../../../src/modules/notificaciones/domain/envio.js';
import type { RepositorioEnvios } from '../../../src/modules/notificaciones/domain/envio.repository.js';
import type {
  EventoNotificacion,
  RegistroHistorial,
} from '../../../src/modules/notificaciones/domain/registro-historial.port.js';
import type { UnidadDeTrabajo } from '../../../src/shared/db/unidad-de-trabajo.js';

export class EnviosEnMemoria implements RepositorioEnvios {
  readonly filas = new Map<string, Envio>();
  async crear(envio: Envio) {
    this.filas.set(envio.id, Envio.desdeDatos(envio.datos()));
  }
  async obtener(id: string) {
    const e = this.filas.get(id);
    return e ? Envio.desdeDatos(e.datos()) : null;
  }
  async guardar(envio: Envio) {
    this.filas.set(envio.id, Envio.desdeDatos(envio.datos()));
  }
  async deReferencia(tipo: string, id: string) {
    return [...this.filas.values()]
      .filter((e) => e.referencia.tipo === tipo && e.referencia.id === id)
      .reverse();
  }
}

/** "Cifra" anteponiendo el AAD, para que las pruebas vean qué id se usó. */
export class CifradorDePrueba implements Cifrador {
  cifrar(datos: Buffer, aad: string) {
    return Buffer.concat([Buffer.from(`${aad}|`), datos]);
  }
  descifrar(datos: Buffer, aad: string) {
    const prefijo = Buffer.from(`${aad}|`);
    if (!datos.subarray(0, prefijo.length).equals(prefijo)) throw new Error('AAD no coincide');
    return datos.subarray(prefijo.length);
  }
}

export class ColaDePrueba implements ColaEnvios {
  readonly encolados: string[] = [];
  async encolar(envioId: string) {
    this.encolados.push(envioId);
  }
}

export class CorreoDePrueba implements EnvioCorreo {
  readonly enviados: CorreoSaliente[] = [];
  errorSiguiente: Error | null = null;
  async enviar(correo: CorreoSaliente) {
    if (this.errorSiguiente) {
      const e = this.errorSiguiente;
      this.errorSiguiente = null;
      throw e;
    }
    this.enviados.push(correo);
  }
}

export class HistorialDePrueba implements RegistroHistorial {
  readonly eventos: EventoNotificacion[] = [];
  async registrar(evento: EventoNotificacion) {
    this.eventos.push(evento);
  }
}

export const uowDePrueba: UnidadDeTrabajo = {
  ejecutar: (fn) => fn(),
  despuesDeConfirmar: (accion) => void accion(),
};

export const relojFijo = { ahora: () => new Date('2026-12-02T15:00:00Z') };

export function loggerDePrueba() {
  const lineas: Array<{ nivel: string; datos: unknown; mensaje: string }> = [];
  const registrar =
    (nivel: string) =>
    (datos: unknown, mensaje = '') =>
      void lineas.push({ nivel, datos, mensaje });
  return { lineas, error: registrar('error'), warn: registrar('warn'), info: registrar('info') };
}
