/**
 * Política de contraseñas (T053, FR-033, research D1, NIST SP 800-63B rev. 4).
 * - Longitud: mínimo configurable (15 por defecto) y máximo de 128 caracteres, contados como
 *   caracteres Unicode después de normalizar a NFKC. Sin reglas de composición.
 * - Se aceptan espacios, tildes y cualquier carácter.
 * - Se rechazan las contraseñas comunes (coincidencia exacta) y las que contienen un término
 *   del instituto, comparadas sin mayúsculas, tildes ni espacios.
 * - Se rechaza la que contiene el nombre de usuario, y la igual a la asignada por el administrador.
 * Se aplica igual a toda contraseña: la del usuario, la asignada y la del administrador inicial.
 */
import { ContrasenaRechazadaError, type MotivoRechazoContrasena } from '../../../shared/errores.js';
import type { HashContrasena } from './hash-contrasena.port.js';
import type { ListaBloqueadas } from './lista-bloqueadas.port.js';

export const LONGITUD_MAXIMA = 128;

/** La contraseña que se evalúa y se guarda (NFKC): "ñ" compuesta o descompuesta es la misma. */
export function normalizarContrasena(contrasena: string): string {
  return contrasena.normalize('NFKC');
}

/** Forma para comparar con listas y con el usuario: NFKC, minúsculas, sin tildes ni espacios. */
export function formaComparable(texto: string): string {
  return texto
    .normalize('NFKC')
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/gu, '');
}

export interface ContextoContrasena {
  nombreUsuario: string;
  /** Hash de la contraseña asignada por el administrador, si el usuario está eligiendo una nueva. */
  hashAsignada?: string | null;
}

export class PoliticaContrasena {
  constructor(
    private readonly lista: ListaBloqueadas,
    private readonly hash: HashContrasena,
    readonly minimo: number,
  ) {}

  async evaluar(
    contrasena: string,
    contexto: ContextoContrasena,
  ): Promise<MotivoRechazoContrasena[]> {
    const motivos: MotivoRechazoContrasena[] = [];
    const normalizada = normalizarContrasena(contrasena);
    const largo = [...normalizada].length;

    if (largo < this.minimo) motivos.push('MUY_CORTA');
    if (largo > LONGITUD_MAXIMA) motivos.push('MUY_LARGA');

    const comparable = formaComparable(normalizada);
    const contieneTermino = this.lista
      .terminosInstitucionales()
      .some((termino) => termino !== '' && comparable.includes(termino));
    if (this.lista.esComun(comparable) || contieneTermino) motivos.push('BLOQUEADA');

    const usuario = formaComparable(contexto.nombreUsuario);
    if (usuario !== '' && comparable.includes(usuario)) motivos.push('IGUAL_AL_USUARIO');

    // Comparar con el hash cuesta un cálculo de Argon2id: no se hace con entradas desmedidas.
    if (
      contexto.hashAsignada &&
      largo <= LONGITUD_MAXIMA &&
      (await this.hash.verificar(contexto.hashAsignada, normalizada))
    ) {
      motivos.push('IGUAL_A_LA_ASIGNADA');
    }
    return motivos;
  }

  /** Lanza ContrasenaRechazadaError con todos los motivos si la contraseña no cumple la política. */
  async exigir(contrasena: string, contexto: ContextoContrasena): Promise<void> {
    const motivos = await this.evaluar(contrasena, contexto);
    if (motivos.length > 0) {
      throw new ContrasenaRechazadaError(motivos, this.minimo);
    }
  }
}
