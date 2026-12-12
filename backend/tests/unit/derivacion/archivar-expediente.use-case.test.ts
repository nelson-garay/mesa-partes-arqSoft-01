// T090/T091 — ArchivarExpedienteUseCase, PrepararArchivoUseCase y la comprobación de archivado en
// derivar, confirmar y devolver (005, RN-04). Dobles en memoria: la transacción y la concurrencia
// reales se prueban contra Postgres (integration/derivacion/archivar-expediente.test.ts y
// concurrencia-archivo.test.ts).
import { ArchivarExpedienteUseCase } from '../../../src/modules/derivacion/application/archivar-expediente.use-case.js';
import { ConfirmarRecepcionUseCase } from '../../../src/modules/derivacion/application/confirmar-recepcion.use-case.js';
import { DerivarExpedienteUseCase } from '../../../src/modules/derivacion/application/derivar-expediente.use-case.js';
import { DevolverDerivacionUseCase } from '../../../src/modules/derivacion/application/devolver-derivacion.use-case.js';
import { PrepararArchivoUseCase } from '../../../src/modules/derivacion/application/preparar-archivo.use-case.js';
import { PoliticaArchivo } from '../../../src/modules/derivacion/domain/politica-archivo.js';
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import {
  armarPuertos,
  derivacionRegistrada,
  EXPEDIENTE,
  OPERADOR,
  reloj,
  SECRETARIA,
  SECRETARIO,
  uow,
} from './dobles.js';

const RECIBIDA = {
  id: '0192f0c0-0000-7000-8000-0000000000b1',
  estado: 'RECIBIDA' as const,
  recibidaEn: new Date('2026-03-03T09:00:00Z'),
  recibidaPor: SECRETARIO.id,
};
const MOTIVO = 'Trámite concluido.';

function armar(exigeRespuesta = false, haRespondido = false) {
  const p = armarPuertos({ derivadoEn: new Date('2026-03-02T15:00:00Z') });
  p.derivaciones.push(derivacionRegistrada(RECIBIDA));
  const respuestas = { haRespondido: async () => haRespondido };
  const politica = new PoliticaArchivo({ exigeRespuesta });
  const archivar = new ArchivarExpedienteUseCase({ ...p, respuestas, politica, uow, reloj });
  const preparar = new PrepararArchivoUseCase({ ...p, respuestas, politica });
  return { ...p, archivar, preparar };
}
const orden = (extra: Record<string, unknown> = {}) => ({
  expedienteId: EXPEDIENTE,
  usuario: SECRETARIO,
  motivo: MOTIVO,
  ...extra,
});

describe('ArchivarExpedienteUseCase', () => {
  it('archiva en un solo paso: acto, marcas en las derivaciones, marca en el expediente y evento', async () => {
    const p = armar();
    const r = await p.archivar.ejecutar(orden());
    expect(r.repetida).toBe(false);
    expect(r.archivo).toMatchObject({
      titulo: 'AREA',
      motivo: MOTIVO,
      area: 'Secretaría Académica',
    });
    expect(p.pasos.filter((x) => /archiv|bloquear/i.test(x))).toEqual([
      'bloquear',
      'insertarArchivo',
      'marcarDerivacionesArchivadas',
      'marcarArchivado',
    ]);
    expect(p.eventos).toHaveLength(1);
    expect(p.eventos[0]).toMatchObject({
      accion: 'EXPEDIENTE_ARCHIVADO',
      detalle: { titulo: 'AREA', motivo: MOTIVO, derivacionesMarcadas: 1 },
    });
  });

  it('no cambia el estado de ninguna derivación', async () => {
    const p = armar();
    await p.archivar.ejecutar(orden());
    expect(p.derivaciones.map((d) => d.estado)).toEqual(['RECIBIDA']);
    expect(p.pasos.some((x) => x.startsWith('cambiarEstado'))).toBe(false);
  });

  it('un reintento de la misma persona con el mismo motivo devuelve el archivo sin repetir nada', async () => {
    const p = armar();
    await p.archivar.ejecutar(orden());
    const pasos = p.pasos.length;
    const r = await p.archivar.ejecutar(orden());
    expect(r.repetida).toBe(true);
    expect(p.pasos.slice(pasos).filter((x) => x !== 'bloquear')).toEqual([]);
    expect(p.eventos).toHaveLength(1);
  });

  it('archivar sobre un expediente ya archivado por otra persona o con otro motivo es 409', async () => {
    const p = armar();
    await p.archivar.ejecutar(orden());
    await expect(p.archivar.ejecutar(orden({ motivo: 'Otro motivo.' }))).rejects.toMatchObject({
      codigo: 'EXPEDIENTE_ARCHIVADO',
    });
    expect(p.eventos).toHaveLength(1);
  });

  it('sin atención vigente es 403 y queda ACCESO_DENEGADO sin crear registros', async () => {
    const p = armar();
    const otra = { ...SECRETARIO, areaId: OPERADOR.areaId, rol: 'USUARIO_AREA' };
    await expect(p.archivar.ejecutar(orden({ usuario: otra }))).rejects.toMatchObject({
      codigo: 'SIN_ATENCION_VIGENTE',
    });
    expect(p.pasos).not.toContain('insertarArchivo');
    expect(p.eventos.map((e) => e.accion)).toEqual(['ACCESO_DENEGADO']);
  });

  it('con «haber respondido antes» activa y sin respuesta, se niega sin crear registros', async () => {
    const p = armar(true, false);
    await expect(p.archivar.ejecutar(orden())).rejects.toMatchObject({
      codigo: 'ARCHIVO_EXIGE_RESPUESTA',
    });
    expect(p.pasos).not.toContain('insertarArchivo');
    expect(p.eventos).toHaveLength(0);
  });

  it('con la regla activa y una respuesta previa, archiva', async () => {
    const p = armar(true, true);
    expect((await p.archivar.ejecutar(orden())).archivo.titulo).toBe('AREA');
  });

  it('un expediente inexistente es 404', async () => {
    const p = armar();
    await expect(
      p.archivar.ejecutar(orden({ expedienteId: '0192f0c0-0000-7000-8000-0000000000ff' })),
    ).rejects.toMatchObject({ codigo: 'EXPEDIENTE_NO_ENCONTRADO' });
  });

  it('el motivo vacío no archiva (H4-E9)', async () => {
    const p = armar();
    await expect(p.archivar.ejecutar(orden({ motivo: '   ' }))).rejects.toMatchObject({
      codigo: 'ENTRADA_INVALIDA',
    });
    expect(p.pasos).not.toContain('insertarArchivo');
  });
});

describe('PrepararArchivoUseCase', () => {
  it('con atención recibida puede archivar y no registra eventos', async () => {
    const p = armar();
    expect(await p.preparar.ejecutar(EXPEDIENTE, SECRETARIO)).toEqual({
      puedeArchivar: true,
      titulo: 'AREA',
    });
    expect(p.eventos).toHaveLength(0);
  });

  it('traduce el motivo a los del contrato', async () => {
    const p = armar();
    expect(await p.preparar.ejecutar(EXPEDIENTE, OPERADOR)).toMatchObject({
      puedeArchivar: false,
      motivoNoPuede: 'EXPEDIENTE_DERIVADO',
    });
    await p.archivar.ejecutar(orden());
    expect(await p.preparar.ejecutar(EXPEDIENTE, SECRETARIO)).toMatchObject({
      motivoNoPuede: 'YA_ARCHIVADO',
    });
    await expect(
      armar(true, false).preparar.ejecutar(EXPEDIENTE, SECRETARIO),
    ).resolves.toMatchObject({ motivoNoPuede: 'EXIGE_RESPUESTA' });
  });
});

describe('RN-04: un expediente archivado es de solo lectura (derivar, confirmar y devolver)', () => {
  const POLITICA_DERIVACION = {
    conocimientoConfirma: true,
    conocimientoDeriva: false,
    atencionSimultanea: false,
    clasesComunicacion: ['OFICIO', 'DOCUMENTO_EXTERNO'],
    exigeDocumentosCompletos: false,
  };
  const CLAVE = '0192f0c0-0000-7000-8000-00000000dd01';

  it('devolver responde 409 EXPEDIENTE_ARCHIVADO y no crea registros', async () => {
    const p = armar();
    await p.archivar.ejecutar(orden());
    const pasos = p.pasos.length;
    const caso = new DevolverDerivacionUseCase({ ...p, uow, reloj });
    await expect(
      caso.ejecutar({
        derivacionId: RECIBIDA.id,
        usuario: SECRETARIO,
        claveIdempotencia: CLAVE,
        motivo: 'No corresponde.',
      }),
    ).rejects.toMatchObject({ codigo: 'EXPEDIENTE_ARCHIVADO' });
    expect(p.pasos.slice(pasos).filter((x) => x === 'insertar')).toEqual([]);
    expect(p.operaciones).toHaveLength(0);
  });

  it('confirmar la recepción de una derivación pendiente de un archivado responde 409', async () => {
    const p = armarPuertos({ derivadoEn: new Date('2026-03-02T15:00:00Z') });
    p.derivaciones.push(derivacionRegistrada({ id: RECIBIDA.id }));
    Object.assign(p.archivado, { archivo: { expedienteId: EXPEDIENTE } });
    const caso = new ConfirmarRecepcionUseCase({ ...p, uow, reloj });
    await expect(
      caso.ejecutar({ derivacionId: RECIBIDA.id, usuario: SECRETARIO }),
    ).rejects.toMatchObject({ codigo: 'EXPEDIENTE_ARCHIVADO' });
    expect(p.derivaciones[0]!.estado).toBe('PENDIENTE_RECEPCION');
    expect(p.eventos).toHaveLength(0);
  });

  it('derivar un expediente archivado antes de derivarse responde 409', async () => {
    const p = armarPuertos();
    Object.assign(p.archivado, { archivo: { expedienteId: EXPEDIENTE } });
    const caso = new DerivarExpedienteUseCase({
      ...p,
      politica: new PoliticaDerivacion(),
      configuracion: POLITICA_DERIVACION,
      uow,
      reloj,
    });
    await expect(
      caso.ejecutar({
        expedienteId: EXPEDIENTE,
        usuario: OPERADOR,
        claveIdempotencia: CLAVE,
        destinos: [{ areaId: SECRETARIA, finalidad: 'ATENCION', indicaciones: 'Atender.' }],
      }),
    ).rejects.toMatchObject({ codigo: 'EXPEDIENTE_ARCHIVADO' });
    expect(p.derivaciones).toHaveLength(0);
    expect(p.pasos).not.toContain('marcarDerivado');
  });
});
