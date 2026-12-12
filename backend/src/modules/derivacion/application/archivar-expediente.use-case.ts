/**
 * ArchivarExpedienteUseCase (T090; 005 research D5; FR-020 a FR-024; H4-E1 a E9). Una sola unidad de
 * trabajo bajo el bloqueo por expediente: el acto, las marcas en TODAS las derivaciones y en el
 * expediente, y el evento `EXPEDIENTE_ARCHIVADO`. Si algo falla (también el evento) no queda nada.
 * No cierra ni cambia el estado de ninguna derivación, ni toca el código, los datos presentados ni
 * las condiciones congeladas (FR-023, FR-024). Como archivar y las demás actuaciones toman el mismo
 * bloqueo, solo gana una (SC-010). Un reintento del mismo usuario con el mismo motivo devuelve el
 * archivo ya registrado (idempotente); cualquier otro intento sobre un archivado es 409.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { AccesoDenegadoError, NoEncontradoError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { ArchivoExpediente } from '../domain/archivo-expediente.js';
import { crearArchivo } from '../domain/archivo-expediente.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { PoliticaArchivo } from '../domain/politica-archivo.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RespuestasDelArea } from '../domain/respuestas-del-area.port.js';
import { denegar, type UsuarioEnSesion } from './acceso-area.js';
import { vistaDeArchivo, type ArchivoVista } from './archivo-vista.js';

export interface ResultadoArchivar {
  archivo: ArchivoVista;
  /** true si es el reintento de un archivo ya registrado por la misma persona. */
  repetida: boolean;
}

export class ArchivarExpedienteUseCase {
  constructor(
    private readonly deps: {
      repositorio: RepositorioDerivaciones;
      expedientes: Pick<ConsultaExpedientes, 'obtener' | 'marcarArchivado'>;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
      respuestas: RespuestasDelArea;
      historial: RegistroHistorial;
      politica: PoliticaArchivo;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
    },
  ) {}

  async ejecutar(c: {
    expedienteId: string;
    usuario: UsuarioEnSesion;
    motivo: string;
  }): Promise<ResultadoArchivar> {
    let expediente: { id: string; codigo: string } | null = null;
    try {
      const resultado = await this.deps.uow.ejecutar(async () => {
        const { repositorio, expedientes, politica } = this.deps;
        await repositorio.bloquearExpediente(c.expedienteId);
        // Bajo el bloqueo: lo que otra persona hizo mientras se esperaba ya está visible.
        const resumen = await expedientes.obtener(c.expedienteId);
        if (!resumen) {
          throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
        }
        expediente = { id: resumen.id, codigo: resumen.codigo };
        const situacion = await repositorio.situacionDe(resumen.id);

        const previo = situacion.archivado ? await repositorio.archivoDe(resumen.id) : null;
        if (previo && this.esReintento(previo, c)) return { archivo: previo, repetida: true };

        const haRespondido =
          politica.exigeRespuesta && politica.titulo(c.usuario.rol) === 'AREA'
            ? await this.deps.respuestas.haRespondido(resumen.id, c.usuario.areaId)
            : false;
        const { titulo, motivo } = politica.exigirArchivar(c.usuario, situacion, {
          motivo: c.motivo,
          haRespondido,
        });

        const ahora = this.deps.reloj.ahora();
        const archivo = crearArchivo({
          id: uuidv7(),
          expediente: resumen,
          titulo,
          usuario: c.usuario,
          motivo,
          en: ahora,
        });
        await repositorio.insertarArchivo(archivo);
        const marcadas = await repositorio.marcarDerivacionesArchivadas(resumen.id, ahora);
        await expedientes.marcarArchivado(resumen.id, c.usuario.id, ahora);
        await this.deps.historial.registrar({
          accion: 'EXPEDIENTE_ARCHIVADO',
          entidad: { tipo: 'EXPEDIENTE', id: resumen.id, etiqueta: resumen.codigo },
          detalle: { titulo, motivo, derivacionesMarcadas: marcadas },
        });
        return { archivo, repetida: false };
      });
      return {
        archivo: await vistaDeArchivo(this.deps, resultado.archivo),
        repetida: resultado.repetida,
      };
    } catch (error) {
      const e = expediente as { id: string; codigo: string } | null;
      // Un 403 queda en el historial (en su propia transacción) aunque se responda con el error.
      if (error instanceof AccesoDenegadoError && e) {
        await denegar(this.deps, { tipo: 'EXPEDIENTE', id: e.id, etiqueta: e.codigo }, error, {
          operacion: 'ARCHIVAR',
        });
      }
      throw error;
    }
  }

  private esReintento(previo: ArchivoExpediente, c: { usuario: UsuarioEnSesion; motivo: string }) {
    return previo.archivadoPor === c.usuario.id && previo.motivo === c.motivo.trim();
  }
}
