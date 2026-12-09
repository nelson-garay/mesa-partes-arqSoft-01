/**
 * ConsultarRecorridoUseCase (T123; FR-026, FR-027, H3-E7). Quien puede abrir el expediente ve su
 * recorrido completo: Mesa de Partes siempre, y las áreas con una derivación vigente. Un área sin
 * derivación vigente recibe solo las derivaciones en las que fue origen o destino (el registro de
 * su actuación). Los datos del documento de derivación solo van para quien aún puede ver los
 * documentos del expediente; Mesa de Partes los descarga por su propia regla (research D6).
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import { accesoDelArea, type UsuarioEnSesion } from './acceso-area.js';
import type { DerivacionVista } from './derivar-expediente.command.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export interface RecorridoExpediente {
  codigo: string;
  /** false: solo trae la actuación del área. */
  completo: boolean;
  derivaciones: DerivacionVista[];
}

export class ConsultarRecorridoUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<
        RepositorioDerivaciones,
        'recorridoDe' | 'vigentesDeArea' | 'documentoDeOperacion'
      >;
      expedientes: Pick<ConsultaExpedientes, 'obtener'>;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
    },
  ) {}

  async ejecutar(c: {
    expedienteId: string;
    usuario: UsuarioEnSesion;
  }): Promise<RecorridoExpediente> {
    const { repositorio } = this.deps;
    const resumen = await this.deps.expedientes.obtener(c.expedienteId);
    if (!resumen) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const area = c.usuario.areaId;
    const { acceso } = await accesoDelArea(repositorio, resumen.id, area);
    const completo = c.usuario.rol === 'OPERADOR_MESA_PARTES' || acceso.datos;
    const todas = await repositorio.recorridoDe(resumen.id);
    const visibles = completo
      ? todas
      : todas.filter((d) => d.areaOrigenId === area || d.areaDestinoId === area);

    const derivaciones: DerivacionVista[] = [];
    const documentos = new Map<
      string,
      Awaited<ReturnType<typeof repositorio.documentoDeOperacion>>
    >();
    for (const d of visibles) {
      if (acceso.documentos && !documentos.has(d.operacionId)) {
        documentos.set(d.operacionId, await repositorio.documentoDeOperacion(d.operacionId));
      }
      derivaciones.push(
        ...(await vistaDeDerivaciones(this.deps, [d], documentos.get(d.operacionId) ?? null)),
      );
    }
    return { codigo: resumen.codigo, completo, derivaciones };
  }
}
