// Escenario y ayudas de las pruebas de integración de la subsanación y de la consulta con observación
// (004, fase B): un expediente observado con su código y su clave de consulta, y la petición multipart
// `POST /publico/seguimiento/subsanacion` con el orden de campos que exige ADR-025.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CSRF, ipNueva } from '../soporte/aplicacion.js';
import {
  iniciarEscenarioConsulta,
  API_SEGUIMIENTO,
  type IngresoConClave,
} from '../consulta/soporte.js';
import { archivar, crearArea, sesionDe } from '../soporte/personal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { observar } from './soporte.js';

export const API_SUBSANACION = `${API_SEGUIMIENTO}/subsanacion`;

export interface ArchivoDeEnvio {
  nombre: string;
  contenido: Buffer;
}

export interface EnvioDeSubsanacion {
  codigo?: string;
  clave?: string;
  /** Una entrada por archivo y en su orden. Por omisión, todas AGREGA. */
  declaraciones?: Array<{ accion: 'AGREGA' | 'REEMPLAZA'; reemplazaDocumentoId?: string }> | string;
  archivos?: ArchivoDeEnvio[];
  idempotencia?: string | null;
  ip?: string;
  /** `normal`: codigo, clave, declaraciones, archivos. `archivos-primero`: un archivo antes de los campos. */
  orden?: 'normal' | 'archivos-primero';
}

/** El multipart de la subsanación, con los campos en el orden pedido. */
export function subsanar(app: Parameters<typeof request>[0], e: EnvioDeSubsanacion) {
  const archivos = e.archivos ?? [];
  const declaraciones = e.declaraciones ?? archivos.map(() => ({ accion: 'AGREGA' as const }));
  const peticion = request(app)
    .post(API_SUBSANACION)
    .set(CSRF)
    .set('X-Forwarded-For', e.ip ?? ipNueva());
  const idempotencia = e.idempotencia === undefined ? randomUUID() : e.idempotencia;
  if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
  const adjuntar = () => {
    for (const a of archivos) peticion.attach('archivos', a.contenido, a.nombre);
  };
  if (e.orden === 'archivos-primero') adjuntar();
  if (e.codigo !== undefined) peticion.field('codigo', e.codigo);
  if (e.clave !== undefined) peticion.field('clave', e.clave);
  peticion.field(
    'declaraciones',
    typeof declaraciones === 'string' ? declaraciones : JSON.stringify(declaraciones),
  );
  if (e.orden !== 'archivos-primero') adjuntar();
  return peticion;
}

export const pdfNombrado = async (nombre: string): Promise<ArchivoDeEnvio> => ({
  nombre,
  contenido: await pdfValido(`${nombre} ${randomUUID()}`),
});

/** El escenario de la consulta (005) más lo necesario para observar y subsanar. */
export async function iniciarEscenarioSubsanacion(env: Record<string, string> = {}) {
  const e = await iniciarEscenarioConsulta(env);

  /** Un expediente derivado y recibido por el área, SIN observar. */
  async function expedienteEnAtencion(): Promise<IngresoConClave> {
    const ing = await e.ingreso();
    await e.derivarYRecibir(ing.id);
    return ing;
  }

  /** Un expediente observado por el área: devuelve sus credenciales y el id de la observación. */
  async function expedienteObservado(motivo = 'Falta la copia legible de su DNI.') {
    const ing = await expedienteEnAtencion();
    const res = await observar(e.secretaria, ing.id, { motivo });
    if (res.status !== 201) throw new Error(`Observar respondió ${res.status}`);
    return { ...ing, observacionId: res.body.id as string };
  }

  /** La consulta pública del expediente (origen nuevo por llamada). */
  const consultarSeguimiento = (ing: { codigo: string; clave: string }) => e.consultar(ing);

  /** Los documentos vigentes que ve el administrado (para declarar un reemplazo). */
  async function documentosVigentes(ing: { codigo: string; clave: string }) {
    const r = await consultarSeguimiento(ing);
    return (r.body.observacion?.documentos ?? []) as Array<{
      id: string;
      nombre: string;
      clase: string;
    }>;
  }

  const enviar = (ing: { codigo: string; clave: string }, resto: EnvioDeSubsanacion = {}) =>
    subsanar(e.sistema.app, { codigo: ing.codigo, clave: ing.clave, ...resto });

  const filas = async (sql: string, parametros: unknown[] = []) =>
    (await e.base.superusuario.query(sql, parametros)).rows;

  return {
    ...e,
    filas,
    expedienteEnAtencion,
    expedienteObservado,
    consultarSeguimiento,
    documentosVigentes,
    enviar,
    archivar: (id: string) => archivar(e.secretaria, id),
    areaNueva: () => crearArea(e.base),
    /** El personal de un área (para probar a quien no tiene la derivación). */
    personalDe: (areaId: string) => sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', areaId),
  };
}

export type EscenarioSubsanacion = Awaited<ReturnType<typeof iniciarEscenarioSubsanacion>>;

/**
 * Un disparador temporal que hace fallar el INSERT en `tabla` mientras corre `fn` (simula el historial
 * o el disco caídos). Siempre lo quita al terminar.
 */
export async function conFallo<T>(
  base: { superusuario: { query: (sql: string) => Promise<unknown> } },
  tabla: string,
  condicion: string,
  fn: () => Promise<T>,
): Promise<T> {
  const nombre = `falla_${tabla.replace('.', '_')}`;
  await base.superusuario.query(`
    CREATE OR REPLACE FUNCTION public.${nombre}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF ${condicion} THEN RAISE EXCEPTION 'fallo simulado de ${tabla}'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER ${nombre} BEFORE INSERT ON ${tabla}
      FOR EACH ROW EXECUTE FUNCTION public.${nombre}();
  `);
  try {
    return await fn();
  } finally {
    await base.superusuario.query(`
      DROP TRIGGER IF EXISTS ${nombre} ON ${tabla};
      DROP FUNCTION IF EXISTS public.${nombre}();
    `);
  }
}
