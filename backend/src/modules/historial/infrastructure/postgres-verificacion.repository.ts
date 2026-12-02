/**
 * PostgresVerificacionRepository (T076): verificaciones y alertas de integridad, y la lectura del
 * historial por lotes. Usa `clienteActual()`: dentro de una transacción de la UnidadDeTrabajo,
 * sus cambios se confirman junto con el evento INTEGRIDAD_* o ALERTA_INTEGRIDAD_REVISADA.
 * data-model.md › verificacion_integridad.*, alerta_integridad.verificacion_id,
 * alerta_integridad.revisada_por, alerta_integridad.revisada_en.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ReglaNegocioError } from '../../../shared/errores.js';
import type { AlertaIntegridad } from '../domain/alerta-integridad.js';
import type {
  FinVerificacion,
  RepositorioVerificaciones,
  ResultadoRevisionAlerta,
} from '../domain/verificacion.repository.js';
import type {
  DetalleVerificacion,
  EstadoVerificacion,
  EventoAlmacenado,
  OrigenVerificacion,
  TipoHallazgo,
  VerificacionIntegridad,
} from '../domain/verificacion-integridad.js';

interface FilaVerificacion {
  id: string;
  origen: OrigenVerificacion;
  solicitada_por: string | null;
  estado: EstadoVerificacion;
  iniciada_en: Date | null;
  finalizada_en: Date | null;
  eventos_verificados: string;
  ultima_secuencia: string | null;
  primera_secuencia_afectada: string | null;
  detalle: DetalleJson;
}

/** El detalle como se guarda en jsonb (las secuencias, como números). */
interface DetalleJson {
  hallazgos?: Array<{ tipo: TipoHallazgo; primeraSecuencia: number; total: number }>;
  motivo?: DetalleVerificacion['motivo'];
}

interface FilaAlerta {
  id: string;
  verificacion_id: string;
  creada_en: Date;
  estado: 'ALTERADA' | 'ERROR';
  primera_secuencia_afectada: string | null;
  detalle: DetalleJson;
}

interface FilaEvento {
  secuencia: string;
  id: string;
  fecha_hora: Date;
  actor_tipo: string;
  actor_id: string | null;
  actor_nombre_usuario: string | null;
  actor_rol: string | null;
  actor_area_id: string | null;
  actor_area_nombre: string | null;
  accion: string;
  entidad_tipo: string;
  entidad_id: string | null;
  entidad_etiqueta: string | null;
  detalle: Record<string, unknown>;
  evento_corregido_id: string | null;
  hash_anterior: Buffer;
  hash: Buffer;
}

const COLUMNAS_ALERTA = `a.id, a.verificacion_id, a.creada_en, v.estado, v.primera_secuencia_afectada, v.detalle`;

const aBigint = (valor: string | null) => (valor === null ? null : BigInt(valor));

function detalleDesdeJson(json: DetalleJson): DetalleVerificacion {
  return {
    hallazgos: (json.hallazgos ?? []).map((h) => ({
      tipo: h.tipo,
      primeraSecuencia: BigInt(h.primeraSecuencia),
      total: h.total,
    })),
    ...(json.motivo ? { motivo: json.motivo } : {}),
  };
}

function detalleAJson(detalle: DetalleVerificacion): DetalleJson {
  return {
    hallazgos: detalle.hallazgos.map((h) => ({
      tipo: h.tipo,
      primeraSecuencia: Number(h.primeraSecuencia),
      total: h.total,
    })),
    ...(detalle.motivo ? { motivo: detalle.motivo } : {}),
  };
}

function aVerificacion(f: FilaVerificacion): VerificacionIntegridad {
  return {
    id: f.id,
    origen: f.origen,
    solicitadaPor: f.solicitada_por,
    estado: f.estado,
    iniciadaEn: f.iniciada_en,
    finalizadaEn: f.finalizada_en,
    eventosVerificados: Number(f.eventos_verificados),
    ultimaSecuencia: aBigint(f.ultima_secuencia),
    primeraSecuenciaAfectada: aBigint(f.primera_secuencia_afectada),
    detalle: detalleDesdeJson(f.detalle),
  };
}

function aAlerta(f: FilaAlerta): AlertaIntegridad {
  return {
    id: f.id,
    verificacionId: f.verificacion_id,
    creadaEn: f.creada_en,
    estado: f.estado,
    primeraSecuenciaAfectada: aBigint(f.primera_secuencia_afectada),
    hallazgos: (f.detalle.hallazgos ?? []).map((h) => h.tipo),
  };
}

function aEventoAlmacenado(f: FilaEvento): EventoAlmacenado {
  return {
    secuencia: BigInt(f.secuencia),
    id: f.id,
    fechaHora: f.fecha_hora,
    actorTipo: f.actor_tipo,
    actorId: f.actor_id,
    actorNombreUsuario: f.actor_nombre_usuario,
    actorRol: f.actor_rol,
    actorAreaId: f.actor_area_id,
    actorAreaNombre: f.actor_area_nombre,
    accion: f.accion,
    entidadTipo: f.entidad_tipo,
    entidadId: f.entidad_id,
    entidadEtiqueta: f.entidad_etiqueta,
    detalle: f.detalle,
    eventoCorregidoId: f.evento_corregido_id,
    hashAnterior: f.hash_anterior,
    hash: f.hash,
  };
}

export class PostgresVerificacionRepository implements RepositorioVerificaciones {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async crear(datos: {
    id?: string;
    origen: OrigenVerificacion;
    solicitadaPor: string | null;
  }): Promise<VerificacionIntegridad> {
    try {
      const { rows } = await this.db.query<FilaVerificacion>(
        `INSERT INTO historial.verificacion_integridad (id, origen, solicitada_por)
         VALUES (COALESCE($1::uuid, uuidv7()), $2, $3)
         RETURNING *`,
        [datos.id ?? null, datos.origen, datos.solicitadaPor],
      );
      return aVerificacion(rows[0]!);
    } catch (error) {
      // Índice único parcial verificacion_una_en_curso: una sola pendiente o en curso a la vez.
      if ((error as { constraint?: string }).constraint === 'verificacion_una_en_curso') {
        throw new ReglaNegocioError(
          'Ya hay una verificación de integridad en curso. Espere a que termine.',
          'VERIFICACION_EN_CURSO',
        );
      }
      throw error;
    }
  }

  async obtener(id: string): Promise<VerificacionIntegridad | null> {
    const { rows } = await this.db.query<FilaVerificacion>(
      'SELECT * FROM historial.verificacion_integridad WHERE id = $1',
      [id],
    );
    return rows[0] ? aVerificacion(rows[0]) : null;
  }

  async iniciar(id: string, ahora: Date): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `UPDATE historial.verificacion_integridad SET estado = 'EN_CURSO', iniciada_en = $2
        WHERE id = $1 AND estado = 'PENDIENTE'`,
      [id, ahora],
    );
    return (rowCount ?? 0) > 0;
  }

  async finalizar(id: string, fin: FinVerificacion, ahora: Date): Promise<void> {
    await this.db.query(
      `UPDATE historial.verificacion_integridad
          SET estado = $2, eventos_verificados = $3, ultima_secuencia = $4,
              primera_secuencia_afectada = $5, detalle = $6::jsonb,
              iniciada_en = COALESCE(iniciada_en, $7), finalizada_en = $7
        WHERE id = $1`,
      [
        id,
        fin.estado,
        fin.eventosVerificados,
        fin.ultimaSecuencia?.toString() ?? null,
        fin.primeraSecuenciaAfectada?.toString() ?? null,
        JSON.stringify(detalleAJson(fin.detalle)),
        ahora,
      ],
    );
  }

  async enCurso(): Promise<string[]> {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT id FROM historial.verificacion_integridad WHERE estado = 'EN_CURSO'`,
    );
    return rows.map((f) => f.id);
  }

  async crearAlerta(verificacionId: string): Promise<string> {
    const { rows } = await this.db.query<{ id: string }>(
      'INSERT INTO historial.alerta_integridad (verificacion_id) VALUES ($1) RETURNING id',
      [verificacionId],
    );
    return rows[0]!.id;
  }

  async alertasPendientes(): Promise<AlertaIntegridad[]> {
    const { rows } = await this.db.query<FilaAlerta>(
      `SELECT ${COLUMNAS_ALERTA}
         FROM historial.alerta_integridad a
         JOIN historial.verificacion_integridad v ON v.id = a.verificacion_id
        WHERE a.revisada_en IS NULL
        ORDER BY a.creada_en`,
    );
    return rows.map(aAlerta);
  }

  async revisarAlerta(
    id: string,
    usuarioId: string,
    ahora: Date,
  ): Promise<ResultadoRevisionAlerta> {
    // Solo la primera revisión cambia la fila: dos administradores a la vez no la revisan dos veces.
    const { rows } = await this.db.query<FilaAlerta>(
      `UPDATE historial.alerta_integridad a SET revisada_por = $2, revisada_en = $3
         FROM historial.verificacion_integridad v
        WHERE a.id = $1 AND a.revisada_en IS NULL AND v.id = a.verificacion_id
       RETURNING ${COLUMNAS_ALERTA}`,
      [id, usuarioId, ahora],
    );
    if (rows[0]) return { resultado: 'REVISADA', alerta: aAlerta(rows[0]) };
    const existe = await this.db.query('SELECT 1 FROM historial.alerta_integridad WHERE id = $1', [
      id,
    ]);
    return (existe.rowCount ?? 0) > 0 ? { resultado: 'YA_REVISADA' } : { resultado: 'NO_EXISTE' };
  }

  async ultimaSecuencia(): Promise<bigint | null> {
    const { rows } = await this.db.query<{ maxima: string | null }>(
      'SELECT max(secuencia) AS maxima FROM historial.evento',
    );
    return aBigint(rows[0]?.maxima ?? null);
  }

  async leerEventos(despuesDe: bigint, hasta: bigint, limite: number): Promise<EventoAlmacenado[]> {
    const { rows } = await this.db.query<FilaEvento>(
      `SELECT * FROM historial.evento
        WHERE secuencia > $1 AND secuencia <= $2
        ORDER BY secuencia
        LIMIT $3`,
      [despuesDe.toString(), hasta.toString(), limite],
    );
    return rows.map(aEventoAlmacenado);
  }

  async secuenciasExistentes(secuencias: bigint[]): Promise<Set<bigint>> {
    if (secuencias.length === 0) return new Set();
    const { rows } = await this.db.query<{ secuencia: string }>(
      'SELECT secuencia FROM historial.evento WHERE secuencia = ANY($1::bigint[])',
      [secuencias.map((s) => s.toString())],
    );
    return new Set(rows.map((f) => BigInt(f.secuencia)));
  }
}
