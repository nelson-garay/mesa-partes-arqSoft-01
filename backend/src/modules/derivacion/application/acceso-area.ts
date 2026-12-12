/**
 * Lo común a las consultas de un área (historia 2; ADR-015, research D5 y D12): el usuario en
 * sesión, el acceso que le dan sus derivaciones vigentes y el registro de una denegación.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { AccesoDenegadoError } from '../../../shared/errores.js';
import { calcularAcceso, type AccesoBase } from '../domain/acceso.js';
import type { Derivacion } from '../domain/derivacion.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export interface UsuarioEnSesion {
  id: string;
  nombreUsuario: string;
  rol: string;
  areaId: string;
}

export interface EntidadExpediente {
  tipo: 'EXPEDIENTE';
  id: string;
  etiqueta: string;
}

export const entidadDe = (d: Pick<Derivacion, 'expedienteId' | 'expedienteCodigo'>) => ({
  tipo: 'EXPEDIENTE' as const,
  id: d.expedienteId,
  etiqueta: d.expedienteCodigo,
});

/** Las derivaciones vigentes del área y lo que permiten (la regla única de `calcularAcceso`). */
export async function accesoDelArea(
  repositorio: Pick<RepositorioDerivaciones, 'vigentesDeArea'>,
  expedienteId: string,
  areaId: string,
): Promise<{ vigentes: Derivacion[]; acceso: AccesoBase }> {
  const vigentes = await repositorio.vigentesDeArea(expedienteId, areaId);
  return { vigentes, acceso: calcularAcceso(vigentes.map((d) => d.finalidad)) };
}

export const sinDerivacionVigente = () =>
  new AccesoDenegadoError(
    'Su área no tiene una derivación vigente de este expediente.',
    'SIN_DERIVACION_VIGENTE',
  );

/**
 * Registra ACCESO_DENEGADO en su propia transacción (queda aunque se responda con el error) y
 * lanza el error.
 */
export async function denegar(
  deps: { historial: RegistroHistorial; uow: UnidadDeTrabajo },
  entidad: EntidadExpediente,
  error: AccesoDenegadoError,
  detalle: Record<string, unknown> = {},
): Promise<never> {
  await deps.uow.ejecutar(() =>
    deps.historial.registrar({
      accion: 'ACCESO_DENEGADO',
      entidad,
      detalle: { motivo: error.codigo, ...detalle },
    }),
  );
  throw error;
}
