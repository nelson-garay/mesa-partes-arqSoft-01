// Escenario y ayudas de las pruebas de integración de Observaciones (004): un ingreso derivado a un
// área que ya recibió la atención, con la sesión de su personal; y las llamadas a /observaciones/*.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CSRF } from '../soporte/aplicacion.js';
import { conSesion, type SesionDePersonal } from '../soporte/personal.js';
import { iniciarEscenarioRespuestas } from '../respuestas/soporte.js';

export const API_OBSERVACIONES = '/api/v1/observaciones';

export const prepararObservacion = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(s, request(s.app).get(`${API_OBSERVACIONES}/expedientes/${expedienteId}/preparacion`));

export function observar(
  s: SesionDePersonal,
  expedienteId: string,
  cuerpo: { motivo?: string } = {},
  idempotencia: string | null = randomUUID(),
) {
  const peticion = conSesion(
    s,
    request(s.app).post(`${API_OBSERVACIONES}/expedientes/${expedienteId}/observaciones`).set(CSRF),
  );
  if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
  return peticion.send({ motivo: 'Falta la copia legible de su DNI.', ...cuerpo });
}

export const listarObservaciones = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(
    s,
    request(s.app).get(`${API_OBSERVACIONES}/expedientes/${expedienteId}/observaciones`),
  );

/** Mismo escenario que Respuestas: ingreso en atención, recibido por la secretaría del área. */
export const iniciarEscenarioObservaciones = iniciarEscenarioRespuestas;
export type EscenarioObservaciones = Awaited<ReturnType<typeof iniciarEscenarioObservaciones>>;
