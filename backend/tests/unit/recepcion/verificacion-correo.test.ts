// T058 — VerificacionCorreo (FR-004, research D6; data-model.md › verificacion_correo.codigo_hmac,
// verificacion_correo.codigo_expira_en, verificacion_correo.intentos,
// verificacion_correo.confirmada_en, verificacion_correo.token_hash,
// verificacion_correo.token_expira_en, verificacion_correo.usada_en).
import { createHash, createHmac } from 'node:crypto';
import {
  generarCodigo,
  hashToken,
  hmacCodigo,
  VerificacionCorreo,
  type ConfigVerificacion,
} from '../../../src/modules/recepcion/domain/verificacion-correo.js';
import { NoAutenticadoError } from '../../../src/shared/errores.js';

const SECRETO = Buffer.alloc(32, 7);
const CFG: ConfigVerificacion = {
  secreto: SECRETO,
  codigoMinutos: 10,
  intentos: 5,
  tokenMinutos: 60,
};
const ID = '0193a5c2-0000-7000-8000-000000000001';
const T0 = new Date('2026-03-02T15:00:00.000Z');
const min = (m: number) => new Date(T0.getTime() + m * 60_000);

const nueva = (codigo = '123456') =>
  VerificacionCorreo.nueva(
    { id: ID, correo: 'Ana@Correo.PE', ip: '198.51.100.7', codigo, ahora: T0 },
    CFG,
  );

describe('VerificacionCorreo', () => {
  test('el código de 6 dígitos se guarda como HMAC-SHA256(secreto, id ‖ código), no en claro', () => {
    const v = nueva('123456');
    const esperado = createHmac('sha256', SECRETO).update(`${ID}123456`).digest();
    expect(v.datos.codigoHmac.equals(esperado)).toBe(true);
    expect(hmacCodigo(SECRETO, ID, '123456').equals(esperado)).toBe(true);
    expect(JSON.stringify(v.datos)).not.toContain('123456');
    expect(v.datos.correo).toBe('ana@correo.pe');
  });

  test('generarCodigo da siempre 6 dígitos, con ceros a la izquierda', () => {
    expect(generarCodigo(() => 42)).toBe('000042');
    for (let i = 0; i < 50; i++) expect(generarCodigo()).toMatch(/^\d{6}$/);
  });

  test('vence a los 10 minutos (configurable)', () => {
    const v = nueva();
    expect(v.datos.codigoExpiraEn).toEqual(min(10));
    expect(v.confirmar('123456', min(10), CFG)).toMatchObject({ confirmada: true });
    const tarde = nueva();
    expect(tarde.confirmar('123456', new Date(min(10).getTime() + 1), CFG)).toEqual({
      confirmada: false,
      motivo: 'CODIGO_VENCIDO',
      intentosRestantes: 5,
    });
  });

  test('código incorrecto: cuenta el intento y informa los restantes; el correcto no los reinicia', () => {
    const v = nueva();
    expect(v.confirmar('000000', min(1), CFG)).toEqual({
      confirmada: false,
      motivo: 'CODIGO_INCORRECTO',
      intentosRestantes: 4,
    });
    expect(v.datos.intentos).toBe(1);
    expect(v.confirmar('123456', min(2), CFG)).toMatchObject({ confirmada: true });
  });

  test('al quinto fallo queda bloqueada, incluso con el código correcto', () => {
    const v = nueva();
    for (let i = 1; i <= 4; i++) {
      expect(v.confirmar('000000', min(1), CFG)).toMatchObject({ motivo: 'CODIGO_INCORRECTO' });
    }
    expect(v.confirmar('000000', min(1), CFG)).toEqual({
      confirmada: false,
      motivo: 'INTENTOS_AGOTADOS',
      intentosRestantes: 0,
    });
    expect(v.confirmar('123456', min(2), CFG)).toMatchObject({
      confirmada: false,
      motivo: 'INTENTOS_AGOTADOS',
    });
    expect(v.datos.confirmadaEn).toBeNull();
    expect(v.datos.tokenHash).toBeNull();
  });

  test('al confirmar emite un token de 32 bytes en base64url y guarda solo su SHA-256, vigente 60 min', () => {
    const v = nueva();
    const r = v.confirmar('123456', min(3), CFG);
    if (!r.confirmada) throw new Error('debía confirmar');
    expect(r.tokenEnvio).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(r.tokenEnvio, 'base64url')).toHaveLength(32);
    expect(r.tokenExpiraEn).toEqual(min(63));
    expect(v.datos.confirmadaEn).toEqual(min(3));
    expect(
      v.datos.tokenHash!.equals(
        createHash('sha256').update(Buffer.from(r.tokenEnvio, 'base64url')).digest(),
      ),
    ).toBe(true);
    expect(hashToken(r.tokenEnvio).equals(v.datos.tokenHash!)).toBe(true);
    expect(JSON.stringify(v.datos)).not.toContain(r.tokenEnvio);
  });

  test('un código ya confirmado no se confirma otra vez ni emite otro token', () => {
    const v = nueva();
    v.confirmar('123456', min(1), CFG);
    expect(v.confirmar('123456', min(2), CFG)).toMatchObject({ confirmada: false });
  });

  test('el token se consume una sola vez y vence a los 60 minutos', () => {
    const v = nueva();
    v.confirmar('123456', min(1), CFG);
    expect(v.tokenUsable(min(30))).toBe(true);
    expect(v.tokenUsable(min(62))).toBe(false);
    v.consumir(min(30));
    expect(v.datos.usadaEn).toEqual(min(30));
    expect(v.tokenUsable(min(31))).toBe(false);
    expect(() => v.consumir(min(31))).toThrow(NoAutenticadoError);
    try {
      v.consumir(min(31));
    } catch (e) {
      expect((e as NoAutenticadoError).codigo).toBe('TOKEN_INVALIDO');
    }
  });

  test('sin confirmar no hay token utilizable', () => {
    const v = nueva();
    expect(v.tokenUsable(min(1))).toBe(false);
    expect(() => v.consumir(min(1))).toThrow(NoAutenticadoError);
  });
});
