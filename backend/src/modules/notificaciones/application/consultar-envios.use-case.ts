/** ConsultarEnviosUseCase (T045, FR-024): el estado de los envíos de una referencia. */
import type { RepositorioEnvios } from '../domain/envio.repository.js';
import type { CausaFallo, EstadoEnvio } from '../domain/envio.js';

export interface EstadoDeEnvio {
  id: string;
  estado: EstadoEnvio;
  intentos: number;
  ultimoError: string | null;
  causa: CausaFallo | null;
  creadoEn: Date;
  enviadoEn: Date | null;
  fallidoEn: Date | null;
  incluyeClave: boolean;
  reenvioDe: string | null;
}

export class ConsultarEnviosUseCase {
  constructor(private readonly envios: RepositorioEnvios) {}

  async de(referencia: { tipo: string; id: string }): Promise<EstadoDeEnvio[]> {
    return (await this.envios.deReferencia(referencia.tipo, referencia.id)).map((e) => ({
      id: e.id,
      estado: e.estado,
      intentos: e.intentos,
      ultimoError: e.ultimoError,
      causa: e.ultimaCausa,
      creadoEn: e.creadoEn,
      enviadoEn: e.enviadoEn,
      fallidoEn: e.fallidoEn,
      incluyeClave: e.incluyeClave,
      reenvioDe: e.reenvioDe,
    }));
  }
}
