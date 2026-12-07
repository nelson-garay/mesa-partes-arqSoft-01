/**
 * GenerarCargoUseCase (T088; FR-016, FR-017, research D3). El personal imprime el cargo de dos
 * maneras: con la clave, justo después del registro presencial (se verifica contra
 * `expediente.clave_consulta_hash` ANTES de incluirla), o como reimpresión, que nunca lleva la
 * clave, dice que es una reimpresión, conserva la fecha y la hora de recepción y deja
 * CARGO_REIMPRESO en el historial (el actor es el usuario de la sesión).
 */
import { NoEncontradoError, RequisitoFaltanteError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioExpedientes } from '../domain/expediente.repository.js';
import type { GeneradorCargo } from '../domain/generador-cargo.port.js';
import type { HashClave } from '../domain/hash-clave.port.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { aDatosCargo, formatearClave } from './consultar-cargo.use-case.js';

const noEncontrado = () =>
  new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');

export class GenerarCargoUseCase {
  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'obtenerCompleto'>;
      hashClave: HashClave;
      generadorCargo: GeneradorCargo;
      historial: RegistroHistorial;
      reloj: Reloj;
      institucion: string;
    },
  ) {}

  /** El cargo con la clave de consulta; la clave debe ser la del expediente. */
  async conClave(id: string, claveEntregada: string): Promise<Buffer> {
    const c = await this.deps.expedientes.obtenerCompleto(id);
    if (!c) throw noEncontrado();
    if (!(await this.deps.hashClave.verificar(c.claveConsultaHash, claveEntregada))) {
      throw new RequisitoFaltanteError(
        'CLAVE_INCORRECTA',
        'La clave no corresponde a este expediente. Revise que la escribió completa.',
      );
    }
    return this.deps.generadorCargo.generar({
      ...aDatosCargo(c, this.deps.institucion),
      claveConsulta: formatearClave(claveEntregada),
    });
  }

  /** Reimpresión: sin la clave y con la leyenda; queda en el historial (FR-017, FR-020). */
  async reimprimir(id: string): Promise<Buffer> {
    const c = await this.deps.expedientes.obtenerCompleto(id);
    if (!c) throw noEncontrado();
    const ahora = this.deps.reloj.ahora();
    // El evento va primero: si no se puede registrar, no se entrega la reimpresión.
    await this.deps.historial.registrar({
      accion: 'CARGO_REIMPRESO',
      entidad: { tipo: 'EXPEDIENTE', id: c.id, etiqueta: c.codigo },
      detalle: { canal: c.canal, reimpresoEn: ahora.toISOString() },
    });
    return this.deps.generadorCargo.generar({
      ...aDatosCargo(c, this.deps.institucion),
      reimpresion: ahora,
    });
  }
}
