/**
 * PrepararArchivoUseCase (T090; FR-020 a FR-022): ¿puede el usuario archivar este expediente? Solo
 * lee: no bloquea ni registra eventos. Traduce el motivo interno a los del contrato.
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type {
  MotivoNoPuedeArchivar,
  PoliticaArchivo,
  TituloArchivo,
} from '../domain/politica-archivo.js';
import type { RespuestasDelArea } from '../domain/respuestas-del-area.port.js';

export type MotivoNoPuedeArchivarContrato =
  | 'SIN_ATENCION_VIGENTE'
  | 'PENDIENTE_DE_RECEPCION'
  | 'EXPEDIENTE_DERIVADO'
  | 'EXIGE_RESPUESTA'
  | 'YA_ARCHIVADO'
  | 'ROL_SIN_PERMISO';

const CONTRATO: Record<MotivoNoPuedeArchivar, MotivoNoPuedeArchivarContrato> = {
  SIN_PERMISO_ARCHIVAR: 'ROL_SIN_PERMISO',
  SIN_ATENCION_VIGENTE: 'SIN_ATENCION_VIGENTE',
  SOLO_CONOCIMIENTO: 'SIN_ATENCION_VIGENTE',
  MESA_DE_PARTES_NO_ARCHIVA: 'EXPEDIENTE_DERIVADO',
  DERIVACION_PENDIENTE_DE_RECEPCION: 'PENDIENTE_DE_RECEPCION',
  EXPEDIENTE_ARCHIVADO: 'YA_ARCHIVADO',
  ARCHIVO_EXIGE_RESPUESTA: 'EXIGE_RESPUESTA',
};

export interface PreparacionArchivo {
  puedeArchivar: boolean;
  titulo?: TituloArchivo;
  motivoNoPuede?: MotivoNoPuedeArchivarContrato;
}

export class PrepararArchivoUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioDerivaciones, 'situacionDe'>;
      expedientes: Pick<ConsultaExpedientes, 'obtener'>;
      respuestas: RespuestasDelArea;
      politica: PoliticaArchivo;
    },
  ) {}

  async ejecutar(expedienteId: string, usuario: { rol: string; areaId: string }) {
    const { politica } = this.deps;
    const e = await this.deps.expedientes.obtener(expedienteId);
    if (!e) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const titulo = politica.titulo(usuario.rol);
    const situacion = await this.deps.repositorio.situacionDe(e.id);
    const haRespondido =
      politica.exigeRespuesta && titulo === 'AREA'
        ? await this.deps.respuestas.haRespondido(e.id, usuario.areaId)
        : false;
    const motivo = politica.motivoNoPuedeArchivar(usuario, situacion, haRespondido);
    const resultado: PreparacionArchivo = { puedeArchivar: motivo === null };
    if (titulo) resultado.titulo = titulo;
    if (motivo) resultado.motivoNoPuede = CONTRATO[motivo];
    return resultado;
  }
}
