/**
 * SubsanarUseCase (HU12, ADR-025): autentica con las credenciales de la consulta (`AutenticadorConsulta`,
 * el mismo trabajo y los mismos contadores que la consulta) y delega la subsanación al puerto
 * `Subsanaciones`. La autenticación corre UNA vez por petición, antes de escribir el primer archivo;
 * con `ACIERTO` ya devolvió las reservas de intentos, así que nada posterior cuenta como intento de
 * clave (FR-035). Un `DENEGADO` o `BLOQUEADO` es idéntico a la consulta (SC-007).
 */
import { randomBytes } from 'node:crypto';
import { EnvioInvalidoError } from '../../../shared/errores.js';
import type {
  ArchivoRecibido,
  DeclaracionDeDocumento,
  ResultadoSubsanacion,
  Subsanaciones,
} from '../domain/subsanaciones.port.js';
import type {
  AutenticadorConsulta,
  EntradaDeConsulta,
  ResultadoDeAutenticacion,
} from './autenticador-consulta.js';

export class SubsanarUseCase {
  constructor(
    private readonly deps: {
      autenticador: Pick<AutenticadorConsulta, 'autenticar'>;
      subsanaciones: Subsanaciones;
      /** Quita un temporal (archivo y fila); tolera lo que ya no esté. */
      descartarTemporal: (id: string) => Promise<void>;
    },
  ) {}

  autenticar(entrada: EntradaDeConsulta): Promise<ResultadoDeAutenticacion> {
    return this.deps.autenticador.autenticar(entrada);
  }

  /**
   * Lo que corre antes del primer archivo (ADR-025). `campos` son los campos de texto leídos hasta ahora.
   * Con un archivo de por medio, `codigo` y `clave` deben haber llegado antes (error de forma, que no
   * depende de las credenciales); sin archivos, cualquier valor se autentica como en la consulta.
   * Devuelve el acierto; con `DENEGADO` o `BLOQUEADO` lanza `SubsanacionNoAutenticadaError`.
   */
  async autenticarEnvio(e: {
    campos: { codigo?: unknown; clave?: unknown };
    origen: string;
    conArchivo: boolean;
  }): Promise<Extract<ResultadoDeAutenticacion, { tipo: 'ACIERTO' }>> {
    const { campos, origen, conArchivo } = e;
    if (conArchivo && (typeof campos.codigo !== 'string' || typeof campos.clave !== 'string')) {
      throw new EnvioInvalidoError(
        'ORDEN_DE_CAMPOS_INVALIDO',
        'Envíe primero "codigo" y "clave", y después los archivos.',
      );
    }
    const resultado = await this.autenticar({ codigo: campos.codigo, clave: campos.clave, origen });
    if (resultado.tipo !== 'ACIERTO') throw new SubsanacionNoAutenticadaError(resultado.tipo);
    return resultado;
  }

  async ejecutar(e: {
    expediente: { id: string; codigo: string };
    claveIdempotencia: string;
    declaraciones: DeclaracionDeDocumento[];
    archivos: ArchivoRecibido[];
  }): Promise<ResultadoSubsanacion> {
    try {
      return await this.deps.subsanaciones.presentar({ ...e, duenoEfimero: randomBytes(32) });
    } catch (error) {
      await this.descartar(e.archivos);
      throw error;
    }
  }

  /** Un envío rechazado deja temporal/ limpio (ADR-026, punto 6). */
  async descartar(archivos: ArchivoRecibido[]): Promise<void> {
    await Promise.all(
      archivos.map((a) => this.deps.descartarTemporal(a.id).catch(() => undefined)),
    );
  }
}

/**
 * Corta la lectura del envío cuando las credenciales no sirven (ADR-025): se lanza desde el gancho que
 * corre antes del primer archivo, así que no se escribe nada. La ruta lo convierte en el mismo 401 o
 * 429 de la consulta. No es un error del sistema: no llega al manejador de errores.
 */
export class SubsanacionNoAutenticadaError extends Error {
  constructor(readonly motivo: 'DENEGADO' | 'BLOQUEADO') {
    super(motivo);
  }
}
