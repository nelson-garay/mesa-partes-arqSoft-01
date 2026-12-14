// T041 — SubsanarUseCase de Consulta (B4, B5; ADR-025): autentica con el mismo trabajo que la consulta,
// devuelve las reservas al acertar y delega; «inexistente», «clave incorrecta» y «forma inválida» dan el
// mismo DENEGADO; un archivo antes de `codigo` o `clave` es ORDEN_DE_CAMPOS_INVALIDO; un envío que falla
// deja temporal/ limpio.
import { jest } from '@jest/globals';
import {
  SubsanacionNoAutenticadaError,
  SubsanarUseCase,
} from '../../../src/modules/consulta/application/subsanar.use-case.js';
import type { Subsanaciones } from '../../../src/modules/consulta/domain/subsanaciones.port.js';
import { EnvioInvalidoError } from '../../../src/shared/errores.js';
import { CLAVE_BUENA, CODIGO, ORIGEN, armarAutenticador } from './dobles.js';

const RESULTADO = {
  tipo: 'RECIBIDA' as const,
  repetida: false,
  subsanacionId: 'sub-1',
  recibidaEn: new Date('2026-12-11T15:00:00.000Z'),
  documentos: [{ nombre: 'dni.pdf', accion: 'AGREGA' as const }],
};
const ARCHIVOS = [
  { id: 'a1', nombreOriginal: 'dni.pdf', sha256: '1'.repeat(64) },
  { id: 'a2', nombreOriginal: 'copia.pdf', sha256: '2'.repeat(64) },
];
const ENTRADA = {
  expediente: { id: 'e1', codigo: CODIGO },
  claveIdempotencia: '0192f0c0-0000-7000-8000-00000000dd01',
  declaraciones: [{ accion: 'AGREGA' as const }, { accion: 'AGREGA' as const }],
  archivos: ARCHIVOS,
};

function armar(presentar: Subsanaciones['presentar'] = async () => RESULTADO) {
  const base = armarAutenticador();
  const descartados: string[] = [];
  const subsanaciones: Subsanaciones = { presentar: jest.fn(presentar) };
  const caso = new SubsanarUseCase({
    autenticador: base.autenticador,
    subsanaciones,
    descartarTemporal: async (id) => void descartados.push(id),
  });
  return { ...base, caso, subsanaciones, descartados };
}

describe('autenticación (B4, B5)', () => {
  it('con código y clave correctos devuelve el acierto y devuelve las dos reservas', async () => {
    const { caso, contadores } = armar();
    const r = await caso.autenticarEnvio({
      campos: { codigo: CODIGO, clave: CLAVE_BUENA },
      origen: ORIGEN,
      conArchivo: true,
    });
    expect(r.tipo).toBe('ACIERTO');
    expect(contadores.reservas).toHaveLength(2);
    expect(contadores.devoluciones).toHaveLength(2);
  });

  it('inexistente, clave incorrecta y forma inválida dan el mismo DENEGADO y hacen el mismo trabajo', async () => {
    const casos = [
      { codigo: 'EXP-2026-999999', clave: CLAVE_BUENA },
      { codigo: CODIGO, clave: 'ZZZZ9999ZZZZ' },
      { codigo: 'no', clave: 'corta' },
      { codigo: 42, clave: null },
    ];
    for (const campos of casos) {
      const { caso, verificador, contadores } = armar();
      await expect(
        caso.autenticarEnvio({ campos, origen: ORIGEN, conArchivo: false }),
      ).rejects.toMatchObject({ motivo: 'DENEGADO' });
      // Argon2id siempre y los dos contadores reservados, sin devolver ninguno.
      expect(verificador.llamadas).toHaveLength(1);
      expect(contadores.reservas).toHaveLength(2);
      expect(contadores.devoluciones).toHaveLength(0);
    }
  });

  it('el sexto intento fallido queda BLOQUEADO, igual que en la consulta', async () => {
    const { caso } = armar();
    for (let i = 0; i < 5; i++) {
      await caso
        .autenticarEnvio({
          campos: { codigo: CODIGO, clave: 'ZZZZ9999ZZZZ' },
          origen: ORIGEN,
          conArchivo: false,
        })
        .catch(() => undefined);
    }
    await expect(
      caso.autenticarEnvio({
        campos: { codigo: CODIGO, clave: CLAVE_BUENA },
        origen: ORIGEN,
        conArchivo: false,
      }),
    ).rejects.toBeInstanceOf(SubsanacionNoAutenticadaError);
  });
});

describe('orden de campos (B4, ADR-025)', () => {
  it.each([
    ['sin `codigo`', { clave: CLAVE_BUENA }],
    ['sin `clave`', { codigo: CODIGO }],
    ['sin ninguno', {}],
  ])('un archivo %s es ORDEN_DE_CAMPOS_INVALIDO y no cuenta como intento', async (_n, campos) => {
    const { caso, contadores, verificador } = armar();
    await expect(
      caso.autenticarEnvio({ campos, origen: ORIGEN, conArchivo: true }),
    ).rejects.toMatchObject({ codigo: 'ORDEN_DE_CAMPOS_INVALIDO' });
    expect(
      (await caso
        .autenticarEnvio({ campos, origen: ORIGEN, conArchivo: true })
        .catch((e) => e)) instanceof EnvioInvalidoError,
    ).toBe(true);
    // No depende de las credenciales: no se reserva nada ni se verifica ninguna clave.
    expect(contadores.reservas).toHaveLength(0);
    expect(verificador.llamadas).toHaveLength(0);
  });

  it('sin archivos, la falta de campos es una credencial inválida (mismo 401 que la consulta)', async () => {
    const { caso } = armar();
    await expect(
      caso.autenticarEnvio({ campos: {}, origen: ORIGEN, conArchivo: false }),
    ).rejects.toMatchObject({ motivo: 'DENEGADO' });
  });
});

describe('delegación', () => {
  it('entrega la subsanación con un dueño efímero de 32 bytes distinto en cada petición', async () => {
    const { caso, subsanaciones } = armar();
    await caso.ejecutar(ENTRADA);
    await caso.ejecutar(ENTRADA);
    const llamadas = (subsanaciones.presentar as jest.Mock).mock.calls as Array<
      [{ duenoEfimero: Buffer }]
    >;
    expect(llamadas[0]![0].duenoEfimero).toHaveLength(32);
    expect(llamadas[0]![0].duenoEfimero.equals(llamadas[1]![0].duenoEfimero)).toBe(false);
  });

  it('si la subsanación lanza, quita todos los temporales y propaga el error', async () => {
    const { caso, descartados } = armar(async () => {
      throw new Error('regla');
    });
    await expect(caso.ejecutar(ENTRADA)).rejects.toThrow('regla');
    expect(descartados.sort()).toEqual(['a1', 'a2']);
  });

  it('si todo sale bien, no toca los temporales (ya son documentos)', async () => {
    const { caso, descartados } = armar();
    await expect(caso.ejecutar(ENTRADA)).resolves.toBe(RESULTADO);
    expect(descartados).toEqual([]);
  });
});
