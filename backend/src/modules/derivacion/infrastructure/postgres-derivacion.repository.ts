/**
 * PostgresDerivacionRepository (T066; research D2 y D3). Usa el cliente de la unidad de trabajo.
 * El bloqueo por expediente es un candado consultivo que se suelta al terminar la transacción.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import type {
  ArchivadoRegistrado,
  ArchivoExpediente,
  FiltrosArchivados,
} from '../domain/archivo-expediente.js';
import { Derivacion } from '../domain/derivacion.js';
import type {
  DocumentoDerivacion,
  EnviadoRegistrado,
  FiltrosBandejaArea,
  FiltrosEnviados,
  Operacion,
  OperacionRegistrada,
  RepositorioDerivaciones,
} from '../domain/derivacion.repository.js';
import type { EstadoDerivacion } from '../domain/estado-derivacion.js';
import type { Finalidad } from '../domain/finalidad.js';
import {
  SituacionExpediente,
  type DerivacionDelExpediente,
} from '../domain/situacion-expediente.js';

interface FilaDerivacion {
  id: string;
  operacion_id: string;
  expediente_id: string;
  expediente_codigo: string;
  area_origen_id: string;
  area_destino_id: string;
  area_sugerida_id: string | null;
  responsable_id: string;
  responsable_rol: string;
  creada_en: Date;
  indicaciones: string;
  finalidad: Finalidad;
  es_devolucion: boolean;
  devuelve_id: string | null;
  deriva_desde_id: string | null;
  estado: EstadoDerivacion;
  recibida_en: Date | null;
  recibida_por: string | null;
  cerrada_en: Date | null;
  cerrada_por: string | null;
  cerrada_por_derivacion_id: string | null;
}

interface FilaArchivo {
  id: string;
  expediente_id: string;
  expediente_codigo: string;
  titulo: ArchivoExpediente['titulo'];
  area_id: string;
  archivado_por: string;
  archivador_rol: string;
  motivo: string;
  archivado_en: Date;
}

const aArchivo = (f: FilaArchivo): ArchivoExpediente => ({
  id: f.id,
  expedienteId: f.expediente_id,
  expedienteCodigo: f.expediente_codigo,
  titulo: f.titulo,
  areaId: f.area_id,
  archivadoPor: f.archivado_por,
  archivadorRol: f.archivador_rol,
  motivo: f.motivo,
  archivadoEn: f.archivado_en,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Los filtros de fecha se leen en la hora de Lima, como en la bandeja de 002. */
const LIMA = 'America/Lima';

const aDerivacion = (f: FilaDerivacion): Derivacion =>
  Derivacion.desde({
    id: f.id,
    operacionId: f.operacion_id,
    expedienteId: f.expediente_id,
    expedienteCodigo: f.expediente_codigo,
    areaOrigenId: f.area_origen_id,
    areaDestinoId: f.area_destino_id,
    areaSugeridaId: f.area_sugerida_id,
    responsableId: f.responsable_id,
    responsableRol: f.responsable_rol,
    creadaEn: f.creada_en,
    indicaciones: f.indicaciones,
    finalidad: f.finalidad,
    esDevolucion: f.es_devolucion,
    devuelveId: f.devuelve_id,
    derivaDesdeId: f.deriva_desde_id,
    estado: f.estado,
    recibidaEn: f.recibida_en,
    recibidaPor: f.recibida_por,
    cerradaEn: f.cerrada_en,
    cerradaPor: f.cerrada_por,
    cerradaPorDerivacionId: f.cerrada_por_derivacion_id,
  });

export class PostgresDerivacionRepository implements RepositorioDerivaciones {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async bloquearExpediente(expedienteId: string): Promise<void> {
    await this.db.query(
      `SELECT pg_advisory_xact_lock(hashtextextended('derivacion:' || $1::text, 0))`,
      [expedienteId],
    );
  }

  async buscarOperacion(usuarioId: string, clave: string): Promise<OperacionRegistrada | null> {
    const { rows } = await this.db.query<{ id: string; tipo: Operacion['tipo']; creada_en: Date }>(
      `SELECT id, tipo, creada_en FROM derivacion.operacion
        WHERE usuario_id = $1 AND clave_idempotencia = $2`,
      [usuarioId, clave],
    );
    const o = rows[0];
    if (!o) return null;
    const { rows: filas } = await this.db.query<FilaDerivacion>(
      'SELECT * FROM derivacion.derivacion WHERE operacion_id = $1 ORDER BY creada_en, id',
      [o.id],
    );
    return {
      operacion: {
        id: o.id,
        tipo: o.tipo,
        usuarioId,
        claveIdempotencia: clave,
        creadaEn: o.creada_en,
      },
      derivaciones: filas.map(aDerivacion),
      documento: await this.documentoDeOperacion(o.id),
    };
  }

  async buscar(id: string): Promise<Derivacion | null> {
    if (!UUID.test(id)) return null;
    const { rows } = await this.db.query<FilaDerivacion>(
      'SELECT * FROM derivacion.derivacion WHERE id = $1',
      [id],
    );
    return rows[0] ? aDerivacion(rows[0]) : null;
  }

  async cambiarEstado(d: Derivacion, desde: EstadoDerivacion): Promise<boolean> {
    // Actualización condicional (research D2): si otra persona ya la cambió, no toca nada.
    const { rowCount } = await this.db.query(
      `UPDATE derivacion.derivacion
          SET estado = $3, recibida_en = $4, recibida_por = $5, cerrada_en = $6, cerrada_por = $7,
              cerrada_por_derivacion_id = $8
        WHERE id = $1 AND estado = $2`,
      [
        d.id,
        desde,
        d.estado,
        d.recibidaEn,
        d.recibidaPor,
        d.cerradaEn,
        d.cerradaPor,
        d.cerradaPorDerivacionId,
      ],
    );
    return rowCount === 1;
  }

  async bandeja(f: FiltrosBandejaArea): Promise<{ elementos: Derivacion[]; total: number }> {
    // Lo archivado no figura en la bandeja (005, FR-025): usa el índice parcial con el predicado.
    const condiciones = ['area_destino_id = $1', 'archivada_en IS NULL'];
    const valores: unknown[] = [f.areaId];
    const agregar = (sql: (n: string) => string, valor: unknown) => {
      valores.push(valor);
      condiciones.push(sql(`$${valores.length}`));
    };
    if (f.vista === 'PENDIENTES') {
      // La lista de estados deja usar el índice parcial derivacion_bandeja_vigente (research D7).
      condiciones.push(`estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')`);
      // Mesa de Partes ve además las devoluciones recibidas, de cualquier finalidad (FR-010).
      const alternativas = [
        ...(f.conocimientoConfirma ? [`estado = 'PENDIENTE_RECEPCION'`] : []),
        `finalidad = 'ATENCION'`,
        ...(f.incluirDevolucionesRecibidas ? [`(estado = 'RECIBIDA' AND es_devolucion)`] : []),
      ];
      condiciones.push(`(${alternativas.join(' OR ')})`);
    }
    if (f.estado) agregar((n) => `estado = ${n}`, f.estado);
    if (f.finalidad) agregar((n) => `finalidad = ${n}`, f.finalidad);
    if (f.desde)
      agregar((n) => `creada_en >= ((${n}::date)::timestamp AT TIME ZONE '${LIMA}')`, f.desde);
    if (f.hasta) {
      agregar((n) => `creada_en < ((${n}::date + 1)::timestamp AT TIME ZONE '${LIMA}')`, f.hasta);
    }
    if (f.codigo) {
      agregar((n) => `position(${n} IN expediente_codigo) > 0`, f.codigo.trim().toUpperCase());
    }
    const donde = condiciones.join(' AND ');
    const { rows: conteo } = await this.db.query<{ total: string }>(
      `SELECT count(*) AS total FROM derivacion.derivacion WHERE ${donde}`,
      valores,
    );
    const { rows } = await this.db.query<FilaDerivacion>(
      `SELECT * FROM derivacion.derivacion WHERE ${donde}
        ORDER BY creada_en, id
        LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
      [...valores, f.tamano, (f.pagina - 1) * f.tamano],
    );
    return { elementos: rows.map(aDerivacion), total: Number(conteo[0]?.total ?? 0) };
  }

  async enviados(f: FiltrosEnviados): Promise<{ elementos: EnviadoRegistrado[]; total: number }> {
    // Usa el índice derivacion_enviados (area_origen_id, creada_en DESC).
    const condiciones = ['d.area_origen_id = $1', 'd.archivada_en IS NULL'];
    const valores: unknown[] = [f.areaId];
    const agregar = (sql: (n: string) => string, valor: unknown) => {
      valores.push(valor);
      condiciones.push(sql(`$${valores.length}`));
    };
    if (f.estado) agregar((n) => `d.estado = ${n}`, f.estado);
    if (f.desde) {
      agregar((n) => `d.creada_en >= ((${n}::date)::timestamp AT TIME ZONE '${LIMA}')`, f.desde);
    }
    if (f.hasta) {
      agregar((n) => `d.creada_en < ((${n}::date + 1)::timestamp AT TIME ZONE '${LIMA}')`, f.hasta);
    }
    if (f.codigo) {
      agregar((n) => `position(${n} IN d.expediente_codigo) > 0`, f.codigo.trim().toUpperCase());
    }
    const donde = condiciones.join(' AND ');
    const { rows: conteo } = await this.db.query<{ total: string }>(
      `SELECT count(*) AS total FROM derivacion.derivacion d WHERE ${donde}`,
      valores,
    );
    // El motivo de una devolución está en la derivación que la cerró (cerrada_por_derivacion_id).
    const { rows } = await this.db.query<FilaDerivacion & { motivo_devolucion: string | null }>(
      `SELECT d.*, CASE WHEN d.estado = 'DEVUELTA' THEN c.indicaciones END AS motivo_devolucion
         FROM derivacion.derivacion d
         LEFT JOIN derivacion.derivacion c ON c.id = d.cerrada_por_derivacion_id
        WHERE ${donde}
        ORDER BY d.creada_en DESC, d.id DESC
        LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
      [...valores, f.tamano, (f.pagina - 1) * f.tamano],
    );
    return {
      elementos: rows.map((r) => ({
        derivacion: aDerivacion(r),
        motivoDevolucion: r.motivo_devolucion,
      })),
      total: Number(conteo[0]?.total ?? 0),
    };
  }

  async recorridoDe(expedienteId: string): Promise<Derivacion[]> {
    if (!UUID.test(expedienteId)) return [];
    const { rows } = await this.db.query<FilaDerivacion>(
      `SELECT * FROM derivacion.derivacion WHERE expediente_id = $1 ORDER BY creada_en, id`,
      [expedienteId],
    );
    return rows.map(aDerivacion);
  }

  async vigentesDeArea(expedienteId: string, areaId: string): Promise<Derivacion[]> {
    if (!UUID.test(expedienteId)) return [];
    const { rows } = await this.db.query<FilaDerivacion>(
      `SELECT * FROM derivacion.derivacion
        WHERE expediente_id = $1 AND area_destino_id = $2
          AND estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')
        ORDER BY creada_en, id`,
      [expedienteId, areaId],
    );
    return rows.map(aDerivacion);
  }

  async deOperacion(operacionId: string): Promise<Derivacion[]> {
    if (!UUID.test(operacionId)) return [];
    const { rows } = await this.db.query<FilaDerivacion>(
      'SELECT * FROM derivacion.derivacion WHERE operacion_id = $1 ORDER BY creada_en, id',
      [operacionId],
    );
    return rows.map(aDerivacion);
  }

  async documentoDeOperacion(operacionId: string): Promise<DocumentoDerivacion | null> {
    if (!UUID.test(operacionId)) return null;
    const { rows } = await this.db.query<{
      id: string;
      nombre_original: string;
      tipo_mime: string;
      tamano_bytes: string;
      sha256: Buffer;
      ruta: string;
      incorporado_en: Date;
      incorporado_por: string;
    }>('SELECT * FROM derivacion.documento_derivacion WHERE operacion_id = $1', [operacionId]);
    const d = rows[0];
    if (!d) return null;
    return {
      id: d.id,
      operacionId,
      nombreOriginal: d.nombre_original,
      tipoMime: d.tipo_mime,
      // bigint llega como texto.
      tamanoBytes: Number(d.tamano_bytes),
      sha256: d.sha256,
      ruta: d.ruta,
      incorporadoEn: d.incorporado_en,
      incorporadoPor: d.incorporado_por,
    };
  }

  async deExpediente(expedienteId: string): Promise<DerivacionDelExpediente[]> {
    const { rows } = await this.db.query<DerivacionDelExpediente>(
      `SELECT id, area_destino_id AS "areaDestinoId", finalidad, estado,
              es_devolucion AS "esDevolucion"
         FROM derivacion.derivacion WHERE expediente_id = $1 ORDER BY creada_en, id`,
      [expedienteId],
    );
    return rows;
  }

  async situacionDe(expedienteId: string): Promise<SituacionExpediente> {
    return new SituacionExpediente(
      await this.deExpediente(expedienteId),
      await this.estaArchivado(expedienteId),
    );
  }

  async estaArchivado(expedienteId: string): Promise<boolean> {
    if (!UUID.test(expedienteId)) return false;
    const { rows } = await this.db.query(
      'SELECT 1 FROM derivacion.archivo_expediente WHERE expediente_id = $1',
      [expedienteId],
    );
    return rows.length > 0;
  }

  async archivoDe(expedienteId: string): Promise<ArchivoExpediente | null> {
    if (!UUID.test(expedienteId)) return null;
    const { rows } = await this.db.query<FilaArchivo>(
      'SELECT * FROM derivacion.archivo_expediente WHERE expediente_id = $1',
      [expedienteId],
    );
    return rows[0] ? aArchivo(rows[0]) : null;
  }

  async insertarArchivo(a: ArchivoExpediente): Promise<void> {
    await this.db.query(
      `INSERT INTO derivacion.archivo_expediente
         (id, expediente_id, expediente_codigo, titulo, area_id, archivado_por, archivador_rol,
          motivo, archivado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        a.id,
        a.expedienteId,
        a.expedienteCodigo,
        a.titulo,
        a.areaId,
        a.archivadoPor,
        a.archivadorRol,
        a.motivo,
        a.archivadoEn,
      ],
    );
  }

  async marcarDerivacionesArchivadas(expedienteId: string, en: Date): Promise<number> {
    // La ÚNICA escritura sobre derivaciones registradas además del estado: solo `archivada_en`.
    const { rowCount } = await this.db.query(
      `UPDATE derivacion.derivacion SET archivada_en = $2
        WHERE expediente_id = $1 AND archivada_en IS NULL`,
      [expedienteId, en],
    );
    return rowCount ?? 0;
  }

  async archivados(
    f: FiltrosArchivados,
  ): Promise<{ elementos: ArchivadoRegistrado[]; total: number }> {
    const condiciones: string[] = [];
    const valores: unknown[] = [];
    const agregar = (sql: (n: string) => string, valor: unknown) => {
      valores.push(valor);
      condiciones.push(sql(`$${valores.length}`));
    };
    // Un área ve solo donde participó (origen o destino): los índices parciales de archivadas.
    let acceso = 'true';
    if (!f.todos) {
      valores.push(f.areaId);
      const area = `$${valores.length}`;
      condiciones.push(
        `a.expediente_id IN (
           SELECT expediente_id FROM derivacion.derivacion
            WHERE archivada_en IS NOT NULL AND area_destino_id = ${area}
           UNION
           SELECT expediente_id FROM derivacion.derivacion
            WHERE archivada_en IS NOT NULL AND area_origen_id = ${area})`,
      );
      // Conserva el acceso a datos con una derivación vigente (FR-026 de 003; sigue vigente al archivar).
      acceso = `EXISTS (SELECT 1 FROM derivacion.derivacion v
                         WHERE v.expediente_id = a.expediente_id AND v.area_destino_id = ${area}
                           AND v.estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA'))`;
    }
    if (f.desde) {
      agregar((n) => `a.archivado_en >= ((${n}::date)::timestamp AT TIME ZONE '${LIMA}')`, f.desde);
    }
    if (f.hasta) {
      agregar(
        (n) => `a.archivado_en < ((${n}::date + 1)::timestamp AT TIME ZONE '${LIMA}')`,
        f.hasta,
      );
    }
    if (f.codigo) {
      agregar((n) => `position(${n} IN a.expediente_codigo) > 0`, f.codigo.trim().toUpperCase());
    }
    const donde = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';
    const { rows: conteo } = await this.db.query<{ total: string }>(
      `SELECT count(*) AS total FROM derivacion.archivo_expediente a ${donde}`,
      valores,
    );
    const { rows } = await this.db.query<FilaArchivo & { con_acceso: boolean }>(
      `SELECT a.*, ${acceso} AS con_acceso FROM derivacion.archivo_expediente a ${donde}
        ORDER BY a.archivado_en DESC, a.id DESC
        LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
      [...valores, f.tamano, (f.pagina - 1) * f.tamano],
    );
    return {
      elementos: rows.map((r) => ({ archivo: aArchivo(r), conAcceso: r.con_acceso })),
      total: Number(conteo[0]?.total ?? 0),
    };
  }

  async crearOperacion(o: Operacion): Promise<void> {
    await this.db.query(
      `INSERT INTO derivacion.operacion (id, tipo, usuario_id, clave_idempotencia, creada_en)
       VALUES ($1, $2, $3, $4, $5)`,
      [o.id, o.tipo, o.usuarioId, o.claveIdempotencia, o.creadaEn],
    );
  }

  async insertar(d: Derivacion): Promise<void> {
    // El área del responsable es la de origen ($5).
    await this.db.query(
      `INSERT INTO derivacion.derivacion
         (id, operacion_id, expediente_id, expediente_codigo, area_origen_id, area_destino_id,
          area_sugerida_id, responsable_id, responsable_rol, responsable_area_id, creada_en,
          indicaciones, finalidad, es_devolucion, devuelve_id, deriva_desde_id, estado)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $5, $10, $11, $12, $13, $14, $15, $16)`,
      [
        d.id,
        d.operacionId,
        d.expedienteId,
        d.expedienteCodigo,
        d.areaOrigenId,
        d.areaDestinoId,
        d.areaSugeridaId,
        d.responsableId,
        d.responsableRol,
        d.creadaEn,
        d.indicaciones,
        d.finalidad,
        d.esDevolucion,
        d.devuelveId,
        d.derivaDesdeId,
        d.estado,
      ],
    );
  }

  async insertarDocumento(d: DocumentoDerivacion): Promise<void> {
    await this.db.query(
      `INSERT INTO derivacion.documento_derivacion
         (id, operacion_id, nombre_original, tipo_mime, tamano_bytes, sha256, ruta,
          incorporado_en, incorporado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        d.id,
        d.operacionId,
        d.nombreOriginal,
        d.tipoMime,
        d.tamanoBytes,
        d.sha256,
        d.ruta,
        d.incorporadoEn,
        d.incorporadoPor,
      ],
    );
  }
}
