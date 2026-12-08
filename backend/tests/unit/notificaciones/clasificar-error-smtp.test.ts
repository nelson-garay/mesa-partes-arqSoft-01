// T019 — Clasificación de los errores SMTP (research D7): solo el rechazo del destinatario es
// definitivo; autenticación y conexión se reintentan con alerta; el resto, temporal.
import { clasificarErrorSmtp } from '../../../src/modules/notificaciones/domain/clasificar-error-smtp.js';

const error = (datos: Record<string, unknown>) => Object.assign(new Error('smtp'), datos);

describe('clasificarErrorSmtp', () => {
  test.each([
    [{ code: 'EENVELOPE', responseCode: 550, command: 'RCPT TO', rejected: ['x@y.pe'] }],
    [{ code: 'EENVELOPE', responseCode: 553, command: 'RCPT TO', rejected: ['x@y.pe'] }],
    [{ responseCode: 550, command: 'RCPT TO' }],
    [{ code: 'EENVELOPE', rejected: ['x@y.pe'] }],
  ])('rechazo del destinatario → DESTINATARIO (%o)', (datos) => {
    expect(clasificarErrorSmtp(error(datos))).toBe('DESTINATARIO');
  });

  test.each([
    [{ code: 'EAUTH', responseCode: 535 }],
    [{ responseCode: 535, command: 'AUTH PLAIN' }],
    [{ responseCode: 534 }],
    [{ code: 'ECONNECTION' }],
    [{ code: 'ECONNREFUSED' }],
    [{ code: 'ETIMEDOUT' }],
    [{ code: 'ESOCKET' }],
    [{ code: 'EDNS' }],
    [{ code: 'ETLS' }],
    [{ code: 'ECONFIG' }],
  ])('autenticación o configuración → CONFIGURACION (%o)', (datos) => {
    expect(clasificarErrorSmtp(error(datos))).toBe('CONFIGURACION');
  });

  test.each([
    [{ responseCode: 421 }],
    [{ responseCode: 450, command: 'RCPT TO' }],
    [{ responseCode: 451 }],
    [{ responseCode: 452 }],
    [{ responseCode: 554, command: 'DATA' }],
    [{ responseCode: 552, command: 'DATA' }],
    [{}],
  ])('temporal o desconocido → TEMPORAL (%o)', (datos) => {
    expect(clasificarErrorSmtp(error(datos))).toBe('TEMPORAL');
  });

  test('algo que no es un Error también es TEMPORAL', () => {
    expect(clasificarErrorSmtp('falló')).toBe('TEMPORAL');
    expect(clasificarErrorSmtp(undefined)).toBe('TEMPORAL');
  });
});
