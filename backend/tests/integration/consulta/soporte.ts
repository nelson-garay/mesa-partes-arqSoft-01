// Escenario de las pruebas de la consulta pública (005, historia 3): un sistema con un operador, un
// área de destino con su personal y expedientes presenciales con su código y su clave de consulta.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarAplicacionDePruebas, CSRF, ipNueva } from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import {
  administradoPresencial,
  comoBuffer,
  confirmarRecepcion,
  crearArea,
  derivar,
  registrarPresencial,
  responder,
  sesionDe,
  subirAdjuntoPersonal,
  subirAdjuntoRespuesta,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

export const API_SEGUIMIENTO = '/api/v1/publico/seguimiento';

export interface Credenciales {
  codigo: string;
  clave: string;
}

export interface IngresoConClave extends Credenciales {
  id: string;
}

export async function iniciarEscenarioConsulta(env: Record<string, string> = {}) {
  const base: BaseDePruebas = await iniciarBaseDePruebas();
  // Con pg-boss: registrar un ingreso con correo encola el aviso (Notificaciones lo exige).
  const sistema = await iniciarAplicacionDePruebas(
    base,
    { AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS, ...env },
    { tareas: true },
  );
  const tipo: TipoDePrueba = await crearTipoDePrueba(base, { costo: '0' });
  const operador = await sesionDe(base, sistema.app);
  const destino = await crearArea(base);
  const secretaria = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);

  /** Un ingreso presencial: devuelve el código y la clave que recibe el administrado. */
  async function ingreso(extra: object = {}): Promise<IngresoConClave> {
    const adjunto = await subirAdjuntoPersonal(
      operador,
      'DIGITALIZADO',
      await pdfValido(randomUUID()),
    );
    const res = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoPresencial(extra),
      adjuntos: [adjunto.body.id],
    });
    if (res.status !== 201) throw new Error(`El registro respondió ${res.status}`);
    return {
      id: res.body.id as string,
      codigo: res.body.codigo as string,
      clave: res.body.claveConsulta as string,
    };
  }

  /** Lo deriva al área (atención) y confirma la recepción. */
  async function derivarYRecibir(expedienteId: string, indicaciones = 'Atender.') {
    const der = await derivar(operador, expedienteId, { areaId: destino, indicaciones });
    if (der.status !== 201) throw new Error(`Derivar respondió ${der.status}`);
    const derivacionId = der.body.derivaciones[0].id as string;
    await confirmarRecepcion(secretaria, derivacionId);
    return derivacionId;
  }

  /** Una respuesta del área con un PDF; devuelve el id del documento de la respuesta. */
  async function responderConDocumento(expedienteId: string, texto = 'Su trámite fue atendido.') {
    const adjunto = await subirAdjuntoRespuesta(secretaria, await pdfValido(randomUUID()));
    const res = await responder(secretaria, expedienteId, { texto, adjuntos: [adjunto.body.id] });
    if (res.status !== 201) throw new Error(`Responder respondió ${res.status}`);
    return {
      respuestaId: res.body.id as string,
      documentoId: res.body.documentos[0].id as string,
    };
  }

  /** Una consulta desde un origen propio (sin interferir con los límites de otras pruebas). */
  const consultar = (c: { codigo?: unknown; clave?: unknown }, ip = ipNueva()) =>
    request(sistema.app).post(API_SEGUIMIENTO).set(CSRF).set('X-Forwarded-For', ip).send(c);

  const descargar = (
    documentoId: string,
    c: { codigo?: unknown; clave?: unknown },
    ip = ipNueva(),
  ) =>
    comoBuffer(
      request(sistema.app)
        .post(`${API_SEGUIMIENTO}/documentos/${documentoId}`)
        .set(CSRF)
        .set('X-Forwarded-For', ip)
        .send(c),
    );

  const eventos = async (accion: string) =>
    (
      await base.superusuario.query(
        'SELECT * FROM historial.evento WHERE accion = $1 ORDER BY secuencia',
        [accion],
      )
    ).rows;

  return {
    base,
    sistema,
    tipo,
    operador,
    destino,
    secretaria,
    ingreso,
    derivarYRecibir,
    responderConDocumento,
    consultar,
    descargar,
    eventos,
    async cerrar() {
      await sistema.cerrar();
      await base.cerrar();
    },
  };
}

export type EscenarioConsulta = Awaited<ReturnType<typeof iniciarEscenarioConsulta>>;
