/**
 * Lecturas públicas del cargo (T076; FR-016, FR-017, research D3, D8): los datos del cargo de un
 * expediente recién presentado (respuesta 200 de un envío repetido) y el PDF que incluye la clave,
 * para quien la conoce. Un expediente inexistente y una clave incorrecta responden IGUAL (404 con
 * el mismo cuerpo): no se revela cuál falló, y en ambos casos se hace el mismo trabajo de hash.
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import { normalizarClave } from '../domain/clave-consulta.js';
import type {
  ExpedienteCompleto,
  RepositorioExpedientes,
} from '../domain/expediente.repository.js';
import type { DatosCargo, GeneradorCargo } from '../domain/generador-cargo.port.js';
import type { HashClave } from '../domain/hash-clave.port.js';

export const aDatosCargo = (c: ExpedienteCompleto, institucion: string): DatosCargo => ({
  institucion,
  codigo: c.codigo,
  canal: c.canal,
  recibidoEn: c.recibidoEn,
  fechaPresentacion: c.fechaPresentacion,
  ...(c.condiciones
    ? {
        tipoTramite: {
          nombre: c.condiciones.nombreTipo,
          numeroVersion: c.condiciones.numeroVersion,
          requisitos: c.condiciones.requisitos,
          costo: c.condiciones.costo,
          plazoDiasHabiles: c.condiciones.plazoDiasHabiles,
        },
      }
    : {}),
  ...(c.claseDocumento && c.asunto
    ? { fueraDelCatalogo: { clase: c.claseDocumento, asunto: c.asunto } }
    : {}),
  administrado: c.administrado,
  documentos: c.documentos.map((d) => ({
    nombre: d.nombreOriginal,
    clase: d.clase,
    sha256Hex: d.sha256.toString('hex'),
  })),
  sinVoucher: c.sinVoucher,
});

/** XXXX-XXXX-XXXX, como se entregó. */
export const formatearClave = (clave: string) =>
  normalizarClave(clave).replace(/^(.{4})(.{4})(.{4})$/, '$1-$2-$3');

export class ConsultarCargoUseCase {
  private hashFalso: Promise<string> | null = null;

  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'obtenerCompleto'>;
      hashClave: HashClave;
      generadorCargo: GeneradorCargo;
      institucion: string;
    },
  ) {}

  /** Los datos del cargo; el expediente debe existir (lo llama quien acaba de presentarlo). */
  async datos(id: string): Promise<ExpedienteCompleto> {
    const c = await this.deps.expedientes.obtenerCompleto(id);
    if (!c)
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    return c;
  }

  /** El PDF del cargo con la clave, si la clave corresponde (research D3). */
  async pdfConClave(id: string, claveEntregada: string): Promise<Buffer> {
    const c = await this.deps.expedientes.obtenerCompleto(id);
    // Mismo trabajo (una verificación Argon2id) exista o no el expediente.
    let correcta = false;
    if (c) correcta = await this.deps.hashClave.verificar(c.claveConsultaHash, claveEntregada);
    else await this.deps.hashClave.verificar(await this.hashDeRelleno(), claveEntregada);
    if (!c || !correcta) {
      throw new NoEncontradoError(
        'No se encontró un cargo con esos datos. Revise el código y la clave.',
        'CARGO_NO_ENCONTRADO',
      );
    }
    return this.deps.generadorCargo.generar({
      ...aDatosCargo(c, this.deps.institucion),
      claveConsulta: formatearClave(claveEntregada),
    });
  }

  private hashDeRelleno(): Promise<string> {
    this.hashFalso ??= this.deps.hashClave.calcular('0000-0000-0000');
    return this.hashFalso;
  }
}
