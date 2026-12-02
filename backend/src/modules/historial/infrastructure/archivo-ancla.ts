/**
 * ArchivoAncla (T077, research D3): anexa `fecha|secuencia|hash` en HISTORIAL_ANCLA_RUTA
 * (volumen `archivos`, incluido en los respaldos). Nunca reescribe ni borra líneas.
 * Las escrituras pasan por una cola dentro del proceso; como dos transacciones pueden confirmar
 * casi a la vez, las líneas pueden quedar fuera de orden, y por eso la lectura indexa por secuencia.
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from 'pino';
import type { Ancla, LineaAncla } from '../domain/ancla.port.js';

export class ArchivoAncla implements Ancla {
  private cola: Promise<void> = Promise.resolve();
  private directorioListo = false;

  constructor(
    private readonly ruta: string,
    private readonly logger: Pick<Logger, 'error' | 'warn'>,
  ) {}

  anexar(linea: LineaAncla): Promise<void> {
    const texto = `${linea.fechaHora.toISOString()}|${linea.secuencia}|${linea.hash.toString('hex')}\n`;
    this.cola = this.cola
      .then(async () => {
        if (!this.directorioListo) {
          await mkdir(path.dirname(this.ruta), { recursive: true });
          this.directorioListo = true;
        }
        await appendFile(this.ruta, texto, { encoding: 'utf8', flag: 'a', mode: 0o640 });
      })
      .catch((error: unknown) => {
        // La operación ya está confirmada: se deja constancia y la siguiente verificación
        // informará el evento como SIN_ANCLA (resultado ERROR, con alerta).
        this.logger.error(
          { err: error, secuencia: linea.secuencia.toString() },
          'No se pudo escribir la línea del ancla del historial',
        );
      });
    return this.cola;
  }

  async leerPorSecuencia(): Promise<Map<bigint, LineaAncla> | null> {
    await this.cola;
    let contenido: string;
    try {
      contenido = await readFile(this.ruta, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }

    const lineas = new Map<bigint, LineaAncla>();
    for (const [i, texto] of contenido.split('\n').entries()) {
      if (texto === '') continue;
      const [fecha, secuencia, hash] = texto.split('|');
      if (
        fecha === undefined ||
        secuencia === undefined ||
        hash === undefined ||
        !/^\d+$/.test(secuencia) ||
        !/^[0-9a-f]{64}$/.test(hash)
      ) {
        this.logger.warn({ linea: i + 1 }, 'Línea mal formada en el ancla del historial');
        continue;
      }
      lineas.set(BigInt(secuencia), {
        fechaHora: new Date(fecha),
        secuencia: BigInt(secuencia),
        hash: Buffer.from(hash, 'hex'),
      });
    }
    return lineas;
  }
}
