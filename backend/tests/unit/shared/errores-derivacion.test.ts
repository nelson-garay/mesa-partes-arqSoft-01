// T014 — Errores de la derivación (data-model.md, "Reglas de validación"; research D5): cada uno
// responde con su estado HTTP y su código estable en problem+json.
import express from 'express';
import request from 'supertest';
import {
  AreaDestinoIgualOrigenError,
  AreaInactivaError,
  AtencionYaVigenteError,
  DerivacionCambioEstadoError,
  DerivacionMultipleNoPermitidaError,
  DocumentosNoDisponiblesError,
  ExpedienteYaDerivadoError,
  MesaPartesNoDevuelveError,
  RecepcionNoConfirmadaError,
  VoucherSoloAtencionError,
} from '../../../src/shared/errores.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';

async function responder(error: Error) {
  const app = express();
  app.get('/', () => {
    throw error;
  });
  app.use(manejadorErrores());
  return request(app).get('/');
}

test.each([
  [() => new DocumentosNoDisponiblesError(), 403, 'DOCUMENTOS_NO_DISPONIBLES'],
  [() => new VoucherSoloAtencionError(), 403, 'VOUCHER_SOLO_ATENCION'],
  [() => new ExpedienteYaDerivadoError(), 409, 'EXPEDIENTE_YA_DERIVADO'],
  [() => new AreaInactivaError(), 409, 'AREA_INACTIVA'],
  [() => new AreaDestinoIgualOrigenError(), 409, 'AREA_DESTINO_IGUAL_ORIGEN'],
  [() => new RecepcionNoConfirmadaError(), 409, 'RECEPCION_NO_CONFIRMADA'],
  [() => new DerivacionMultipleNoPermitidaError(), 409, 'DERIVACION_MULTIPLE_NO_PERMITIDA'],
  [() => new AtencionYaVigenteError(), 409, 'ATENCION_YA_VIGENTE'],
  [() => new MesaPartesNoDevuelveError(), 409, 'MESA_PARTES_NO_DEVUELVE'],
])('%# responde su estado y su código', async (crear, estado, codigo) => {
  const res = await responder(crear());
  expect(res.status).toBe(estado);
  expect(res.body).toMatchObject({ status: estado, codigo });
  expect(res.body.detail.length).toBeGreaterThan(10);
});

test('DERIVACION_CAMBIO_ESTADO informa el estado actual (ProblemaDerivacion)', async () => {
  const res = await responder(new DerivacionCambioEstadoError('RECIBIDA'));
  expect(res.status).toBe(409);
  expect(res.body).toMatchObject({
    codigo: 'DERIVACION_CAMBIO_ESTADO',
    estadoActual: 'RECIBIDA',
  });
});
