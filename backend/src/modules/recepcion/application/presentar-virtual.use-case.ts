/**
 * PresentarVirtualUseCase (T073; FR-003, FR-004, FR-005, FR-011; research D6, D8, D12). Presenta
 * el trámite por la web sobre el registro común (T056): el token de envío se consume en la MISMA
 * transacción, el correo es el VERIFICADO (no el que mande el formulario), el actor de los
 * eventos es el ADMINISTRADO (nunca el de la sesión) y el detalle de EXPEDIENTE_REGISTRADO lleva
 * la verificación que lo respaldó.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { DatosAdministrado } from '../domain/administrado.js';
import { identificacionAdministrado } from '../domain/administrado.js';
import type { ObjetoDelIngreso } from '../domain/expediente.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';
import { hashToken, tokenInvalido } from '../domain/verificacion-correo.js';
import type { RegistrarExpediente, ResultadoRegistro } from './registrar-expediente.js';

const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export interface PedidoPresentacionVirtual {
  tokenEnvio: string;
  /** Cabecera Idempotency-Key. */
  claveIdempotencia: string;
  ingreso: ObjetoDelIngreso;
  administrado: Omit<DatosAdministrado, 'correo'> & { correo?: string };
  adjuntoIds: string[];
}

export class PresentarVirtualUseCase {
  constructor(
    private readonly deps: {
      registrar: Pick<RegistrarExpediente, 'ejecutar'>;
      verificaciones: RepositorioVerificaciones;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
    },
  ) {}

  async ejecutar(p: PedidoPresentacionVirtual): Promise<ResultadoRegistro> {
    if (!FORMATO_TOKEN.test(p.tokenEnvio)) throw tokenInvalido();
    const tokenHash = hashToken(p.tokenEnvio);
    // Lectura previa, sin bloqueo: aquí solo importa que el token exista. Su vigencia y su uso
    // único se comprueban dentro de la transacción, con la fila bloqueada.
    const previa = await this.deps.verificaciones.buscarPorTokenHash(tokenHash);
    if (!previa) throw tokenInvalido();

    const administrado = { ...p.administrado, correo: previa.datos.correo };
    let verificacionId = previa.datos.id;

    return this.deps.registrar.ejecutar({
      canal: 'VIRTUAL',
      claveIdempotencia: p.claveIdempotencia,
      objeto: p.ingreso,
      administrado,
      correoVerificado: true,
      adjuntoIds: p.adjuntoIds,
      dueno: { tipo: 'TOKEN', tokenHash },
      actor: {
        tipo: 'ADMINISTRADO',
        nombreUsuario: identificacionAdministrado({
          tipoDocumento: administrado.tipoDocumento,
          numeroDocumento: administrado.numeroDocumento.trim().toUpperCase(),
        }),
      },
      detalleExtra: {
        verificacionCorreo: {
          id: previa.datos.id,
          confirmadaEn: previa.datos.confirmadaEn?.toISOString() ?? null,
        },
      },
      alComenzar: async () => {
        const ahora = this.deps.reloj.ahora();
        const verificacion = await this.deps.verificaciones.bloquearPorTokenHash(tokenHash);
        if (!verificacion?.tokenUsable(ahora)) throw tokenInvalido();
        verificacionId = verificacion.datos.id;
        await this.deps.verificaciones.consumirToken(verificacionId, ahora);
      },
      alRegistrar: (expediente) =>
        this.deps.verificaciones.anotarExpediente(verificacionId, expediente.id),
      esDelMismoDueno: async (existente) => {
        const actual = await this.deps.verificaciones.buscarPorTokenHash(tokenHash);
        return actual?.datos.expedienteId === existente.id;
      },
    });
  }
}
