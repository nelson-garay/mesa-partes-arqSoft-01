// Siembra por SQL para las pruebas de integración de `reportes` (007): expedientes con una fecha de
// ingreso exacta y los tres hechos (archivo, respuesta, derivación) que cuenta el reporte. Se usa solo
// donde hace falta controlar `recibido_en` o las combinaciones de hechos; la prueba de equivalencia con
// el seguimiento (T017) NO la usa: crea todo con los casos de uso reales.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { insertarDerivacion } from '../soporte/derivaciones.js';

const HASH_CLAVE = '$argon2id$v=19$m=19456,t=2,p=1$c2FsZGVwcnVlYmE$aGFzaGRlcHJ1ZWJh';

export interface DerivacionSembrada {
  origen?: string;
  destino?: string;
  /** Pone la marca `archivada_en` (el expediente fue archivado). */
  archivada?: boolean;
}

export interface Siembra {
  /** Instante exacto de ingreso (cadena con desfase, p. ej. `2032-05-10T23:30:00-05:00`). */
  recibidoEn: string;
  archivado?: boolean;
  conRespuesta?: boolean;
  derivaciones?: DerivacionSembrada[];
}

let correlativo = 0;

/** Inserta un expediente con sus hechos y devuelve su id. Usa el superusuario (preparación de datos). */
export async function sembrarExpediente(
  superusuario: pg.Pool,
  siembra: Siembra,
): Promise<{ id: string; codigo: string }> {
  correlativo += 1;
  const codigo = `EXP-2026-${String(correlativo).padStart(6, '0')}`;
  const { rows } = await superusuario.query<{ id: string }>(
    `INSERT INTO recepcion.expediente
       (codigo, anio, correlativo, canal, recibido_en, fecha_presentacion, regla_fecha_presentacion,
        tipo_tramite_id, condicion_tipo_tramite_id, condiciones, sin_voucher, clave_consulta_hash,
        clave_idempotencia, registrado_por)
     VALUES ($1, 2026, $2, 'PRESENCIAL', $3, '2026-12-02', 'MISMA_FECHA', $4, $5,
             '{"nombreTipo":"Constancia","numeroVersion":1,"requisitos":[],"costo":0}'::jsonb,
             true, $6, $7, $8)
     RETURNING id`,
    [
      codigo,
      correlativo,
      siembra.recibidoEn,
      randomUUID(),
      randomUUID(),
      HASH_CLAVE,
      randomUUID(),
      randomUUID(),
    ],
  );
  const id = rows[0]!.id;

  for (const d of siembra.derivaciones ?? []) {
    const origen = d.origen ?? randomUUID();
    const derivacionId = await insertarDerivacion(superusuario, {
      expediente_id: id,
      expediente_codigo: codigo,
      area_origen_id: origen,
      area_destino_id: d.destino ?? randomUUID(),
    });
    if (d.archivada) {
      await superusuario.query(
        'UPDATE derivacion.derivacion SET archivada_en = now() WHERE id = $1',
        [derivacionId],
      );
    }
  }

  if (siembra.conRespuesta) {
    await superusuario.query(
      `INSERT INTO respuestas.respuesta
         (expediente_id, expediente_codigo, area_id, area_nombre, responsable_id, responsable_rol,
          texto, clave_idempotencia)
       VALUES ($1, $2, $3, 'Área de prueba', $4, 'USUARIO_AREA', 'Atendido.', $5)`,
      [id, codigo, randomUUID(), randomUUID(), randomUUID()],
    );
  }

  if (siembra.archivado) {
    await superusuario.query(
      `INSERT INTO derivacion.archivo_expediente
         (expediente_id, expediente_codigo, titulo, area_id, archivado_por, archivador_rol, motivo)
       VALUES ($1, $2, 'MESA_DE_PARTES', $3, $4, 'OPERADOR_MESA_PARTES', 'Concluido.')`,
      [id, codigo, randomUUID(), randomUUID()],
    );
  }
  return { id, codigo };
}

/** Las 8 combinaciones de hechos, en el orden de la matriz del dominio. */
export const COMBINACIONES = [
  { archivado: false, conRespuesta: false, conDerivacion: false, estado: 'RECIBIDO' },
  { archivado: false, conRespuesta: false, conDerivacion: true, estado: 'EN_TRAMITE' },
  { archivado: false, conRespuesta: true, conDerivacion: false, estado: 'RESPONDIDO' },
  { archivado: false, conRespuesta: true, conDerivacion: true, estado: 'RESPONDIDO' },
  { archivado: true, conRespuesta: false, conDerivacion: false, estado: 'ARCHIVADO' },
  { archivado: true, conRespuesta: false, conDerivacion: true, estado: 'ARCHIVADO' },
  { archivado: true, conRespuesta: true, conDerivacion: false, estado: 'ARCHIVADO' },
  { archivado: true, conRespuesta: true, conDerivacion: true, estado: 'ARCHIVADO' },
] as const;

/** Siembra un expediente con esa combinación de hechos (la derivación, si la hay, ya archivada si procede). */
export function sembrarCombinacion(
  superusuario: pg.Pool,
  recibidoEn: string,
  c: (typeof COMBINACIONES)[number],
  derivaciones: DerivacionSembrada[] = [{ archivada: c.archivado }],
) {
  return sembrarExpediente(superusuario, {
    recibidoEn,
    archivado: c.archivado,
    conRespuesta: c.conRespuesta,
    derivaciones: c.conDerivacion ? derivaciones : [],
  });
}
