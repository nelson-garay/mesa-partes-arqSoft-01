// T045 — Política de contraseñas (FR-033, research D1, NIST SP 800-63B rev. 4).
import type { HashContrasena } from '../../../src/modules/administracion/domain/hash-contrasena.port.js';
import type { ListaBloqueadas } from '../../../src/modules/administracion/domain/lista-bloqueadas.port.js';
import {
  PoliticaContrasena,
  formaComparable,
  normalizarContrasena,
} from '../../../src/modules/administracion/domain/politica-contrasena.js';
import { ContrasenaRechazadaError } from '../../../src/shared/errores.js';

// Lista en memoria: guarda las entradas ya en forma comparable, como ArchivoListaBloqueadas.
const lista: ListaBloqueadas = {
  comunes: new Set(
    ['contrasenacontrasena', '123456789012345', 'qwertyuiopasdfgh'].map(formaComparable),
  ),
  terminos: ['hierro pozo', 'Ayacucho', 'mesa de partes'].map(formaComparable),
  esComun(clave) {
    return this.comunes.has(clave);
  },
  terminosInstitucionales() {
    return this.terminos;
  },
} as ListaBloqueadas & { comunes: Set<string>; terminos: string[] };

// Hash falso y determinista: suficiente para comprobar la regla "distinta de la asignada".
const hash: HashContrasena = {
  calcular: async (c) => `hash:${normalizarContrasena(c)}`,
  verificar: async (h, c) => h === `hash:${normalizarContrasena(c)}`,
  necesitaRecalculo: () => false,
};

const politica = (minimo = 15) => new PoliticaContrasena(lista, hash, minimo);
const ctx = { nombreUsuario: 'jperez' };

describe('longitud (H1-E8)', () => {
  test('rechaza 14 caracteres y acepta 15', async () => {
    expect(await politica().evaluar('luna sol y mar', ctx)).toEqual(['MUY_CORTA']);
    expect(await politica().evaluar('luna sol y mar!', ctx)).toEqual([]);
  });

  test('el mínimo es configurable', async () => {
    expect(await politica(20).evaluar('luna sol y mar!', ctx)).toEqual(['MUY_CORTA']);
  });

  test('admite hasta 128 caracteres y rechaza 129 (FR-033)', async () => {
    expect(await politica().evaluar('a'.repeat(128), ctx)).toEqual([]);
    expect(await politica().evaluar('a'.repeat(129), ctx)).toEqual(['MUY_LARGA']);
  });

  test('cuenta caracteres, no bytes: las tildes cuentan como uno', async () => {
    expect(await politica().evaluar('canción áéíóú.', ctx)).toEqual(['MUY_CORTA']); // 14
    expect(await politica().evaluar('canción áéíóú.!', ctx)).toEqual([]); // 15
  });
});

describe('caracteres admitidos', () => {
  test('acepta espacios, tildes y eñes, sin reglas de composición', async () => {
    expect(await politica().evaluar('el niño pequeño come piña', ctx)).toEqual([]);
  });

  test('normaliza a NFKC antes de evaluar', () => {
    expect(normalizarContrasena('ｈｏｌａ')).toBe('hola');
    expect(normalizarContrasena('ﬁn')).toBe('fin');
    // NFC y NFD de "ñ" son la misma contraseña.
    expect(normalizarContrasena('ñ')).toBe(normalizarContrasena('ñ'));
  });
});

describe('lista de bloqueadas (H1-E9)', () => {
  test('rechaza una contraseña común sin importar mayúsculas ni tildes', async () => {
    expect(await politica().evaluar('ContraseñaContraseña', ctx)).toEqual(['BLOQUEADA']);
    expect(await politica().evaluar('QWERTYUIOPASDFGH', ctx)).toEqual(['BLOQUEADA']);
  });

  test('rechaza las que contienen términos del instituto, con o sin tildes, mayúsculas o espacios', async () => {
    expect(await politica().evaluar('hierropozo2026hierropozo', ctx)).toEqual(['BLOQUEADA']);
    expect(await politica().evaluar('Mi tierra es AYACÚCHO querida', ctx)).toEqual(['BLOQUEADA']);
    expect(await politica().evaluar('trabajo en MesaDePartes desde hoy', ctx)).toEqual([
      'BLOQUEADA',
    ]);
  });
});

describe('nombre de usuario (FR-033)', () => {
  test('rechaza la contraseña igual al nombre de usuario', async () => {
    expect(
      await politica().evaluar('juan.perez.2026', { nombreUsuario: 'juan.perez.2026' }),
    ).toEqual(['IGUAL_AL_USUARIO']);
  });

  test('rechaza la contraseña que contiene el nombre de usuario', async () => {
    expect(await politica().evaluar('mi clave de JPerez es larga', ctx)).toEqual([
      'IGUAL_AL_USUARIO',
    ]);
  });
});

describe('distinta de la asignada (FR-033)', () => {
  test('rechaza elegir como nueva la contraseña asignada por el administrador', async () => {
    const hashAsignada = await hash.calcular('la asignada por el admin');
    expect(await politica().evaluar('la asignada por el admin', { ...ctx, hashAsignada })).toEqual([
      'IGUAL_A_LA_ASIGNADA',
    ]);
    expect(await politica().evaluar('otra frase bien distinta', { ...ctx, hashAsignada })).toEqual(
      [],
    );
  });
});

describe('exigir', () => {
  test('lanza ContrasenaRechazadaError con todos los motivos y el mínimo', async () => {
    const error = await politica()
      .exigir('jperez', ctx)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ContrasenaRechazadaError);
    expect((error as ContrasenaRechazadaError).motivos).toEqual(['MUY_CORTA', 'IGUAL_AL_USUARIO']);
    expect((error as ContrasenaRechazadaError).minimo).toBe(15);
  });

  test('no lanza si la contraseña cumple la política', async () => {
    await expect(politica().exigir('una frase larga y segura', ctx)).resolves.toBeUndefined();
  });
});
