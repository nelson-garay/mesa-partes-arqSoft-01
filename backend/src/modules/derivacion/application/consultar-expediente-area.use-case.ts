/**
 * ConsultarExpedienteAreaUseCase (T100; FR-013, FR-026, H2-E2, ADR-015, research D5). Con una
 * derivación vigente del área: el expediente y esas derivaciones. El voucher y `sinVoucher` solo
 * con una de ATENCION. Recepción registra EXPEDIENTE_CONSULTADO con origen DERIVACION.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { NoEncontradoError } from '../../../shared/errores.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type {
  ConsultaExpedientes,
  ExpedienteParaArea,
} from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import {
  accesoDelArea,
  denegar,
  sinDerivacionVigente,
  type UsuarioEnSesion,
} from './acceso-area.js';
import type { DerivacionVista } from './derivar-expediente.command.js';
import { vistaDeArchivo, type ArchivoVista } from './archivo-vista.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export type ExpedienteVistoPorArea = Omit<ExpedienteParaArea, 'sinVoucher'> & {
  sinVoucher?: boolean;
};

export const expedienteNoEncontrado = () =>
  new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');

export class ConsultarExpedienteAreaUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<
        RepositorioDerivaciones,
        'vigentesDeArea' | 'documentoDeOperacion' | 'archivoDe'
      >;
      expedientes: Pick<ConsultaExpedientes, 'obtener' | 'detalleParaArea'>;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(c: { expedienteId: string; usuario: UsuarioEnSesion }): Promise<{
    expediente: ExpedienteVistoPorArea;
    derivacionesVigentes: DerivacionVista[];
    /** 005: el acto de archivo, o null si el expediente no está archivado. */
    archivo: ArchivoVista | null;
  }> {
    const { repositorio, expedientes } = this.deps;
    const resumen = await expedientes.obtener(c.expedienteId);
    if (!resumen) throw expedienteNoEncontrado();
    const { vigentes, acceso } = await accesoDelArea(repositorio, resumen.id, c.usuario.areaId);
    if (!acceso.datos) {
      await denegar(
        this.deps,
        { tipo: 'EXPEDIENTE', id: resumen.id, etiqueta: resumen.codigo },
        sinDerivacionVigente(),
      );
    }

    const detalle = await this.deps.uow.ejecutar(() =>
      expedientes.detalleParaArea(resumen.id, { derivacionIds: vigentes.map((d) => d.id) }),
    );
    if (!detalle) throw expedienteNoEncontrado();
    const { sinVoucher, documentos, ...resto } = detalle;
    const expediente: ExpedienteVistoPorArea = acceso.voucher
      ? { ...resto, documentos, sinVoucher }
      : { ...resto, documentos: documentos.filter((d) => d.clase !== 'VOUCHER') };

    const derivacionesVigentes: DerivacionVista[] = [];
    for (const d of vigentes) {
      const documento = await repositorio.documentoDeOperacion(d.operacionId);
      derivacionesVigentes.push(...(await vistaDeDerivaciones(this.deps, [d], documento)));
    }
    // Quien conserva el acceso lo sigue viendo, y ve que está archivado y por qué (FR-025).
    const acto = await repositorio.archivoDe(resumen.id);
    const archivo = acto ? await vistaDeArchivo(this.deps, acto) : null;
    return { expediente, derivacionesVigentes, archivo };
  }
}
