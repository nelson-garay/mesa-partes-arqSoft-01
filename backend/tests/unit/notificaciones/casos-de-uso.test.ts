// T022 — Casos de uso de Notificaciones con puertos en memoria (research D7, D13; FR-023, FR-024).
import { ProgramarEnvioUseCase } from '../../../src/modules/notificaciones/application/programar-envio.use-case.js';
import { EnviarCorreoUseCase } from '../../../src/modules/notificaciones/application/enviar-correo.use-case.js';
import { ReenviarUseCase } from '../../../src/modules/notificaciones/application/reenviar.use-case.js';
import type { MensajeCorreo } from '../../../src/modules/notificaciones/domain/mensaje-correo.js';
import {
  CifradorDePrueba,
  ColaDePrueba,
  CorreoDePrueba,
  EnviosEnMemoria,
  HistorialDePrueba,
  loggerDePrueba,
  relojFijo,
  uowDePrueba,
} from './dobles.js';

const mensaje = (cambios: Partial<MensajeCorreo> = {}): MensajeCorreo => ({
  plantilla: 'CARGO_RECEPCION',
  destinatario: 'ana@ejemplo.pe',
  referencia: {
    tipo: 'EXPEDIENTE',
    id: '0193a5c2-0000-7000-8000-000000000002',
    etiqueta: 'EXP-2026-000001',
  },
  asunto: 'Cargo de recepción EXP-2026-000001',
  texto: 'Su clave de consulta es 7K3Q-M9TX-2HDV',
  html: '<p>Su clave de consulta es 7K3Q-M9TX-2HDV</p>',
  adjuntos: [{ nombre: 'cargo.pdf', tipo: 'application/pdf', contenido: Buffer.from('%PDF') }],
  incluyeClave: true,
  ...cambios,
});

function preparar() {
  const envios = new EnviosEnMemoria();
  const cifrador = new CifradorDePrueba();
  const cola = new ColaDePrueba();
  const correo = new CorreoDePrueba();
  const historial = new HistorialDePrueba();
  const logger = loggerDePrueba();
  const programar = new ProgramarEnvioUseCase({
    envios,
    cifrador,
    cola,
    historial,
    uow: uowDePrueba,
    reloj: relojFijo,
  });
  const enviar = new EnviarCorreoUseCase({
    envios,
    cifrador,
    correo,
    historial,
    uow: uowDePrueba,
    reloj: relojFijo,
    logger,
  });
  const reenviar = new ReenviarUseCase({ envios, programar, historial, uow: uowDePrueba });
  return { envios, cola, correo, historial, logger, programar, enviar, reenviar };
}

const textoDe = (x: unknown) => JSON.stringify(x);

describe('ProgramarEnvio', () => {
  test('cifra con el envioId recibido como AAD, guarda PENDIENTE, encola solo el id y registra', async () => {
    const s = preparar();
    const id = '0193a5c2-0000-7000-8000-0000000000aa';
    const { envioId } = await s.programar.ejecutar(mensaje(), { envioId: id });
    expect(envioId).toBe(id);
    const envio = s.envios.filas.get(id)!;
    expect(envio.estado).toBe('PENDIENTE');
    expect(envio.contenidoCifrado!.subarray(0, id.length).toString()).toBe(id);
    expect(s.cola.encolados).toEqual([id]);
    expect(s.historial.eventos).toHaveLength(1);
    expect(s.historial.eventos[0]).toMatchObject({
      accion: 'NOTIFICACION_PROGRAMADA',
      entidad: { tipo: 'NOTIFICACION', id },
    });
    // El evento no lleva el contenido ni el correo completo.
    expect(textoDe(s.historial.eventos)).not.toContain('7K3Q-M9TX-2HDV');
    expect(textoDe(s.historial.eventos)).not.toContain('ana@ejemplo.pe');
  });

  test('sin envioId genera uno (uuid v7)', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    expect(envioId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe('EnviarCorreo', () => {
  test('envía, deja ENVIADO sin contenido y registra NOTIFICACION_ENVIADA', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    const r = await s.enviar.ejecutar(envioId, { intento: 1, ultimoIntento: false });
    expect(r.resultado).toBe('ENVIADO');
    expect(s.correo.enviados[0]).toMatchObject({
      destinatario: 'ana@ejemplo.pe',
      asunto: 'Cargo de recepción EXP-2026-000001',
    });
    expect(s.correo.enviados[0]!.adjuntos[0]!.contenido.toString()).toBe('%PDF');
    expect(s.envios.filas.get(envioId)).toMatchObject({
      estado: 'ENVIADO',
      contenidoCifrado: null,
    });
    expect(s.historial.eventos.at(-1)).toMatchObject({
      accion: 'NOTIFICACION_ENVIADA',
      actor: { tipo: 'SISTEMA' },
    });
  });

  test('rechazo del destinatario → FALLIDO definitivo al primer intento, sin reintentar', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    s.correo.errorSiguiente = Object.assign(new Error('550 no existe'), {
      code: 'EENVELOPE',
      responseCode: 550,
      command: 'RCPT TO',
      rejected: ['ana@ejemplo.pe'],
    });
    const r = await s.enviar.ejecutar(envioId, { intento: 1, ultimoIntento: false });
    expect(r).toEqual({ resultado: 'FALLIDO', causa: 'DESTINATARIO' });
    expect(s.envios.filas.get(envioId)).toMatchObject({
      estado: 'FALLIDO',
      contenidoCifrado: null,
    });
    expect(s.historial.eventos.at(-1)).toMatchObject({
      accion: 'NOTIFICACION_FALLIDA',
      detalle: { intento: 1, definitivo: true, causa: 'DESTINATARIO', codigoSmtp: 550 },
    });
  });

  test('error de configuración → sigue PENDIENTE, pide reintento y alerta en el log', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    s.correo.errorSiguiente = Object.assign(new Error('Invalid login'), {
      code: 'EAUTH',
      responseCode: 535,
    });
    const r = await s.enviar.ejecutar(envioId, { intento: 1, ultimoIntento: false });
    expect(r).toEqual({ resultado: 'REINTENTAR', causa: 'CONFIGURACION' });
    expect(s.envios.filas.get(envioId)!.estado).toBe('PENDIENTE');
    expect(s.logger.lineas).toContainEqual(
      expect.objectContaining({
        nivel: 'error',
        datos: expect.objectContaining({ alerta: 'SMTP_CONFIGURACION' }),
      }),
    );
    expect(s.historial.eventos.at(-1)).toMatchObject({
      detalle: { definitivo: false, causa: 'CONFIGURACION' },
    });
  });

  test('en el último intento un error temporal deja FALLIDO', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    s.correo.errorSiguiente = Object.assign(new Error('451'), { responseCode: 451 });
    const r = await s.enviar.ejecutar(envioId, { intento: 8, ultimoIntento: true });
    expect(r).toEqual({ resultado: 'FALLIDO', causa: 'TEMPORAL' });
  });

  test('un contenido que no se descifra queda FALLIDO con CONTENIDO_INVALIDO sin llamar al SMTP', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    const envio = s.envios.filas.get(envioId)!;
    // Contenido copiado de "otro" envío: el AAD no coincide.
    Object.assign(envio, {
      contenidoCifrado: Buffer.from('0193a5c2-0000-7000-8000-ffffffffffff|x'),
    });
    const r = await s.enviar.ejecutar(envioId, { intento: 1, ultimoIntento: false });
    expect(r).toEqual({ resultado: 'FALLIDO', causa: 'CONTENIDO_INVALIDO' });
    expect(s.correo.enviados).toHaveLength(0);
  });

  test('un envío que ya no está PENDIENTE no se vuelve a enviar', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    await s.enviar.ejecutar(envioId, { intento: 1, ultimoIntento: false });
    const r = await s.enviar.ejecutar(envioId, { intento: 2, ultimoIntento: false });
    expect(r.resultado).toBe('NADA');
    expect(s.correo.enviados).toHaveLength(1);
  });

  test('los eventos nunca llevan el contenido del correo', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    await s.enviar.ejecutar(envioId, { intento: 1, ultimoIntento: false });
    expect(textoDe(s.historial.eventos)).not.toContain('7K3Q-M9TX-2HDV');
  });
});

describe('Reenviar (FR-024)', () => {
  test('exige FALLIDO, crea un envío nuevo sin la clave y registra el pedido', async () => {
    const s = preparar();
    const { envioId } = await s.programar.ejecutar(mensaje());
    await expect(
      s.reenviar.ejecutar(envioId, mensaje({ incluyeClave: false })),
    ).rejects.toMatchObject({
      codigo: 'ENVIO_NO_FALLIDO',
    });
    s.correo.errorSiguiente = Object.assign(new Error('550'), {
      code: 'EENVELOPE',
      rejected: ['ana@ejemplo.pe'],
    });
    await s.enviar.ejecutar(envioId, { intento: 1, ultimoIntento: false });

    const nuevo = await s.reenviar.ejecutar(envioId, mensaje({ incluyeClave: true }));
    const envio = s.envios.filas.get(nuevo.envioId)!;
    expect(envio).toMatchObject({ reenvioDe: envioId, incluyeClave: false, estado: 'PENDIENTE' });
    expect(s.historial.eventos.map((e) => e.accion)).toContain('NOTIFICACION_REENVIO_SOLICITADO');
  });
});
