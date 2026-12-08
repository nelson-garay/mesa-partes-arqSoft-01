/**
 * RegistrarPresencialUseCase (T087; FR-008, FR-010 a FR-012, FR-014, FR-017). Registra el ingreso
 * de ventanilla sobre el registro común (T056): el correo es opcional y NUNCA queda verificado,
 * el actor de los eventos es el operador con su rol y su área, y los adjuntos solo valen si los
 * subió ese mismo operador. La fecha y la hora de recepción las pone el servidor: este caso de
 * uso no las recibe (FR-014).
 */
import type { DatosAdministrado } from '../domain/administrado.js';
import type { ObjetoDelIngreso } from '../domain/expediente.js';
import type { RegistrarExpediente, ResultadoRegistro } from './registrar-expediente.js';

/** El operador de la sesión, tal como lo entrega la capa de presentación. */
export interface OperadorEnSesion {
  id: string;
  nombreUsuario: string;
  rol: string;
  areaId: string;
  areaNombre: string;
}

export interface PedidoRegistroPresencial {
  usuario: OperadorEnSesion;
  /** Cabecera Idempotency-Key. */
  claveIdempotencia: string;
  ingreso: ObjetoDelIngreso;
  administrado: DatosAdministrado;
  adjuntoIds: string[];
}

export class RegistrarPresencialUseCase {
  constructor(private readonly deps: { registrar: Pick<RegistrarExpediente, 'ejecutar'> }) {}

  ejecutar(p: PedidoRegistroPresencial): Promise<ResultadoRegistro> {
    const u = p.usuario;
    return this.deps.registrar.ejecutar({
      canal: 'PRESENCIAL',
      claveIdempotencia: p.claveIdempotencia,
      objeto: p.ingreso,
      administrado: p.administrado,
      correoVerificado: false,
      adjuntoIds: p.adjuntoIds,
      dueno: { tipo: 'USUARIO', id: u.id },
      actor: {
        tipo: 'USUARIO',
        id: u.id,
        nombreUsuario: u.nombreUsuario,
        rol: u.rol,
        areaId: u.areaId,
        areaNombre: u.areaNombre,
      },
      registradoPor: u.id,
    });
  }
}
