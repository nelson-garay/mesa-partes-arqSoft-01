// T069 — VerificarIntegridadUseCase con repositorios y ancla en memoria (research D3, FR-029):
// HUELLA_INVALIDA, SECUENCIA_FALTANTE y NO_COINCIDE_CON_ANCLA ⇒ ALTERADA con la primera secuencia
// afectada; SIN_ANCLA (un evento sin línea o el ancla ausente) ⇒ ERROR, nunca CORRECTA; recorrido
// en lotes de 5 000; alerta si es ALTERADA o ERROR; evento INTEGRIDAD_* con el resultado.
// También SolicitarVerificacionUseCase (409, encolado) y RevisarAlertaUseCase.
import { RevisarAlertaUseCase } from '../../../src/modules/historial/application/revisar-alerta.use-case.js';
import { SolicitarVerificacionUseCase } from '../../../src/modules/historial/application/solicitar-verificacion.use-case.js';
import { VerificarIntegridadUseCase } from '../../../src/modules/historial/application/verificar-integridad.use-case.js';
import { calcularHuella } from '../../../src/modules/historial/domain/huella.js';
import type { EventoAlmacenado } from '../../../src/modules/historial/domain/verificacion-integridad.js';
import { NoEncontradoError, ReglaNegocioError } from '../../../src/shared/errores.js';
import { RelojFijo, UowEnMemoria } from '../administracion/dobles.js';
import {
  AnclaEnMemoria,
  EventosRegistrados,
  PlanificadorEnMemoria,
  VerificacionesEnMemoria,
  anclaDe,
  cadena,
  contenido,
  encadenar,
  logSilencioso,
} from './dobles.js';

function preparar(
  eventos: EventoAlmacenado[],
  ancla = anclaDe(eventos) as ReturnType<typeof anclaDe> | null,
) {
  const verificaciones = new VerificacionesEnMemoria(eventos);
  const anclaEnMemoria = new AnclaEnMemoria(ancla);
  const historial = new EventosRegistrados();
  const reloj = new RelojFijo();
  const verificar = new VerificarIntegridadUseCase({
    verificaciones,
    ancla: anclaEnMemoria,
    historial,
    uow: new UowEnMemoria(),
    reloj,
    logger: logSilencioso,
  });
  return { verificaciones, ancla: anclaEnMemoria, historial, reloj, verificar };
}

async function verificarUna(p: ReturnType<typeof preparar>) {
  const { id } = await p.verificaciones.crear({ origen: 'PROGRAMADA', solicitadaPor: null });
  const v = await p.verificar.ejecutar(id);
  if (!v) throw new Error('La verificación no quedó registrada');
  return v;
}

const tipos = (v: { detalle: { hallazgos: Array<{ tipo: string }> } }) =>
  v.detalle.hallazgos.map((h) => h.tipo).sort();

describe('VerificarIntegridadUseCase', () => {
  test('una cadena intacta con su ancla completa es CORRECTA y no crea alerta', async () => {
    const p = preparar(cadena(8));
    const v = await verificarUna(p);
    expect(v.estado).toBe('CORRECTA');
    expect(v.eventosVerificados).toBe(8);
    expect(v.ultimaSecuencia).toBe(8n);
    expect(v.primeraSecuenciaAfectada).toBeNull();
    expect(v.detalle.hallazgos).toEqual([]);
    expect(p.verificaciones.alertas).toHaveLength(0);
    expect(p.historial.acciones()).toEqual(['INTEGRIDAD_VERIFICADA']);
  });

  test('recorre el historial en lotes de 5 000 eventos', async () => {
    const p = preparar(cadena(12_001));
    const v = await verificarUna(p);
    expect(v.estado).toBe('CORRECTA');
    expect(v.eventosVerificados).toBe(12_001);
    expect(p.verificaciones.lotes.map(([, , limite]) => limite)).toEqual([5000, 5000, 5000]);
    expect(p.verificaciones.lotes.map(([desde]) => desde)).toEqual([0n, 5000n, 10_000n]);
  });

  test('un evento alterado sin recalcular la huella da HUELLA_INVALIDA en esa secuencia', async () => {
    const eventos = cadena(6);
    const ancla = anclaDe(eventos);
    eventos[2] = { ...eventos[2]!, detalle: { n: 3, alterado: true } };
    const p = preparar(eventos, ancla);
    const v = await verificarUna(p);
    expect(v.estado).toBe('ALTERADA');
    expect(v.primeraSecuenciaAfectada).toBe(3n);
    expect(tipos(v)).toEqual(['HUELLA_INVALIDA']);
    expect(v.detalle.hallazgos[0]).toEqual({
      tipo: 'HUELLA_INVALIDA',
      primeraSecuencia: 3n,
      total: 1,
    });
  });

  test('un evento alterado con TODA la cadena recalculada solo lo detecta el ancla', async () => {
    const originales = cadena(6);
    const ancla = anclaDe(originales);
    const recalculada = encadenar(
      originales.map((e, i) =>
        i === 3 ? contenido(e.secuencia, { alterado: true }) : contenido(e.secuencia),
      ),
    );
    const p = preparar(recalculada, ancla);
    const v = await verificarUna(p);
    expect(v.estado).toBe('ALTERADA');
    expect(v.primeraSecuenciaAfectada).toBe(4n);
    expect(tipos(v)).toEqual(['NO_COINCIDE_CON_ANCLA']);
  });

  test('un evento borrado en medio da SECUENCIA_FALTANTE y NO_COINCIDE_CON_ANCLA', async () => {
    const eventos = cadena(6);
    const ancla = anclaDe(eventos);
    const p = preparar(
      eventos.filter((e) => e.secuencia !== 3n),
      ancla,
    );
    const v = await verificarUna(p);
    expect(v.estado).toBe('ALTERADA');
    expect(v.primeraSecuenciaAfectada).toBe(3n);
    expect(tipos(v)).toEqual(
      expect.arrayContaining(['SECUENCIA_FALTANTE', 'NO_COINCIDE_CON_ANCLA']),
    );
  });

  test('borrar los últimos eventos lo detecta el ancla, que tiene secuencias que ya no existen', async () => {
    const eventos = cadena(6);
    const p = preparar(eventos.slice(0, 4), anclaDe(eventos));
    const v = await verificarUna(p);
    expect(v.estado).toBe('ALTERADA');
    expect(v.primeraSecuenciaAfectada).toBe(5n);
    expect(tipos(v)).toEqual(['NO_COINCIDE_CON_ANCLA']);
  });

  test('una inserción en medio, renumerando y recalculando la cadena, se detecta en su secuencia', async () => {
    const originales = cadena(5);
    const ancla = anclaDe(originales);
    const conInsertado = [
      ...originales.slice(0, 2).map((e) => contenido(e.secuencia)),
      contenido(3n, { insertado: true }),
      ...originales.slice(2).map((e) => contenido(e.secuencia + 1n)),
    ];
    const p = preparar(encadenar(conInsertado), ancla);
    const v = await verificarUna(p);
    expect(v.estado).toBe('ALTERADA');
    expect(v.primeraSecuenciaAfectada).toBe(3n);
    expect(tipos(v)).toContain('NO_COINCIDE_CON_ANCLA');
  });

  test('un evento sin su línea en el ancla da SIN_ANCLA y ERROR, nunca CORRECTA', async () => {
    const eventos = cadena(5);
    const ancla = anclaDe(eventos);
    ancla.delete(4n);
    const p = preparar(eventos, ancla);
    const v = await verificarUna(p);
    expect(v.estado).toBe('ERROR');
    expect(v.primeraSecuenciaAfectada).toBeNull();
    expect(v.detalle.hallazgos).toEqual([{ tipo: 'SIN_ANCLA', primeraSecuencia: 4n, total: 1 }]);
    expect(p.historial.acciones()).toEqual(['INTEGRIDAD_ERROR']);
  });

  test('sin ancla (archivo ausente) el resultado es ERROR con el motivo ANCLA_AUSENTE', async () => {
    const p = preparar(cadena(3), null);
    const v = await verificarUna(p);
    expect(v.estado).toBe('ERROR');
    expect(v.detalle.motivo).toBe('ANCLA_AUSENTE');
    expect(tipos(v)).toEqual(['SIN_ANCLA']);
    expect(p.verificaciones.alertas).toHaveLength(1);
  });

  test('una alteración prevalece sobre la falta de ancla: ALTERADA', async () => {
    const eventos = cadena(5);
    const ancla = anclaDe(eventos);
    ancla.delete(5n);
    eventos[1] = { ...eventos[1]!, accion: 'AREA_EDITADA' };
    const p = preparar(eventos, ancla);
    const v = await verificarUna(p);
    expect(v.estado).toBe('ALTERADA');
    expect(v.primeraSecuenciaAfectada).toBe(2n);
    expect(tipos(v)).toEqual(['HUELLA_INVALIDA', 'SIN_ANCLA']);
  });

  test('si la verificación falla a mitad de camino el resultado es ERROR (FALLO_INTERNO), con alerta', async () => {
    const p = preparar(cadena(3));
    p.verificaciones.falloAlLeer = new Error('se cayó la conexión');
    const v = await verificarUna(p);
    expect(v.estado).toBe('ERROR');
    expect(v.detalle.motivo).toBe('FALLO_INTERNO');
    expect(p.verificaciones.alertas).toHaveLength(1);
    expect(p.historial.acciones()).toEqual(['INTEGRIDAD_ERROR']);
  });

  test('ALTERADA crea una alerta y registra INTEGRIDAD_ALTERADA del actor SISTEMA', async () => {
    const eventos = cadena(4);
    const ancla = anclaDe(eventos);
    eventos[0] = { ...eventos[0]!, hash: calcularHuella(Buffer.alloc(32, 1), eventos[0]!) };
    const p = preparar(eventos, ancla);
    const v = await verificarUna(p);
    expect(v.estado).toBe('ALTERADA');
    expect(p.verificaciones.alertas).toEqual([
      expect.objectContaining({ verificacionId: v.id, revisadaEn: null }),
    ]);
    const [evento] = p.historial.eventos;
    expect(evento).toMatchObject({
      actor: { tipo: 'SISTEMA' },
      accion: 'INTEGRIDAD_ALTERADA',
      entidad: { tipo: 'HISTORIAL', id: v.id },
      detalle: {
        verificacionId: v.id,
        origen: 'PROGRAMADA',
        eventosVerificados: 4,
        primeraSecuenciaAfectada: 1,
      },
    });
  });

  test('una verificación que ya no está PENDIENTE no se vuelve a ejecutar', async () => {
    const p = preparar(cadena(2));
    const { id } = await p.verificaciones.crear({ origen: 'PROGRAMADA', solicitadaPor: null });
    await p.verificar.ejecutar(id);
    await p.verificar.ejecutar(id);
    expect(p.historial.acciones()).toEqual(['INTEGRIDAD_VERIFICADA']);
  });

  test('la verificación programada crea su registro y la ejecuta; si hay otra en curso, no hace nada', async () => {
    const p = preparar(cadena(2));
    const v = await p.verificar.ejecutarProgramada('0193a5c2-0000-7000-8000-00000000abcd');
    expect(v).toMatchObject({
      id: '0193a5c2-0000-7000-8000-00000000abcd',
      origen: 'PROGRAMADA',
      estado: 'CORRECTA',
    });

    await p.verificaciones.crear({ origen: 'MANUAL', solicitadaPor: 'admin' });
    expect(await p.verificar.ejecutarProgramada()).toBeNull();
  });

  test('al arrancar, las verificaciones que quedaron EN_CURSO terminan en ERROR (INTERRUMPIDA)', async () => {
    const p = preparar(cadena(2));
    const { id } = await p.verificaciones.crear({ origen: 'PROGRAMADA', solicitadaPor: null });
    await p.verificaciones.iniciar(id, new Date());
    expect(await p.verificar.recuperarInterrumpidas()).toBe(1);
    const v = await p.verificaciones.obtener(id);
    expect(v).toMatchObject({ estado: 'ERROR', detalle: { motivo: 'INTERRUMPIDA' } });
    expect(p.verificaciones.alertas).toHaveLength(1);
    expect(p.historial.acciones()).toEqual(['INTEGRIDAD_ERROR']);
  });
});

describe('SolicitarVerificacionUseCase', () => {
  function prepararSolicitud() {
    const base = preparar(cadena(2));
    const planificador = new PlanificadorEnMemoria();
    const solicitar = new SolicitarVerificacionUseCase({
      verificaciones: base.verificaciones,
      planificador,
      verificar: base.verificar,
    });
    return { ...base, planificador, solicitar };
  }

  test('crea una verificación MANUAL PENDIENTE y la encola', async () => {
    const p = prepararSolicitud();
    const v = await p.solicitar.ejecutar({ usuarioId: 'admin-1' });
    expect(v).toMatchObject({ origen: 'MANUAL', solicitadaPor: 'admin-1', estado: 'PENDIENTE' });
    expect(p.planificador.encoladas).toEqual([v.id]);
  });

  test('responde 409 (VERIFICACION_EN_CURSO) si ya hay una pendiente o en curso', async () => {
    const p = prepararSolicitud();
    await p.solicitar.ejecutar({ usuarioId: 'admin-1' });
    await expect(p.solicitar.ejecutar({ usuarioId: 'admin-2' })).rejects.toMatchObject({
      constructor: ReglaNegocioError,
      codigo: 'VERIFICACION_EN_CURSO',
    });
  });

  test('si no se puede encolar, la verificación termina en ERROR y no bloquea las siguientes', async () => {
    const p = prepararSolicitud();
    p.planificador.fallo = new Error('pg-boss no responde');
    await expect(p.solicitar.ejecutar({ usuarioId: 'admin-1' })).rejects.toThrow(
      'pg-boss no responde',
    );
    const [v] = [...p.verificaciones.verificaciones.values()];
    expect(v).toMatchObject({ estado: 'ERROR', detalle: { motivo: 'NO_SE_PUDO_ENCOLAR' } });
    expect(p.historial.acciones()).toEqual(['INTEGRIDAD_ERROR']);

    p.planificador.fallo = null;
    await expect(p.solicitar.ejecutar({ usuarioId: 'admin-1' })).resolves.toMatchObject({
      estado: 'PENDIENTE',
    });
  });
});

describe('RevisarAlertaUseCase', () => {
  const admin = {
    tipo: 'USUARIO' as const,
    id: 'admin-1',
    nombreUsuario: 'admin.ti',
    rol: 'ADMINISTRADOR_SISTEMA',
    areaId: 'area-ti',
    areaNombre: 'TI',
  };

  async function conAlerta() {
    const eventos = cadena(3);
    const ancla = anclaDe(eventos);
    ancla.delete(2n);
    const p = preparar(eventos, ancla);
    await verificarUna(p);
    const revisar = new RevisarAlertaUseCase({
      verificaciones: p.verificaciones,
      historial: p.historial,
      uow: new UowEnMemoria(),
      reloj: p.reloj,
    });
    return { ...p, revisar, alertaId: p.verificaciones.alertas[0]!.id };
  }

  test('marca la alerta como revisada y registra ALERTA_INTEGRIDAD_REVISADA', async () => {
    const p = await conAlerta();
    await p.revisar.ejecutar({ alertaId: p.alertaId, actor: admin });
    expect(await p.verificaciones.alertasPendientes()).toEqual([]);
    expect(p.verificaciones.alertas[0]).toMatchObject({ revisadaPor: 'admin-1' });
    expect(p.historial.eventos.at(-1)).toMatchObject({
      actor: admin,
      accion: 'ALERTA_INTEGRIDAD_REVISADA',
      entidad: { tipo: 'HISTORIAL', id: p.alertaId },
      detalle: { estado: 'ERROR', hallazgos: ['SIN_ANCLA'] },
    });
  });

  test('una alerta ya revisada no genera otro evento', async () => {
    const p = await conAlerta();
    await p.revisar.ejecutar({ alertaId: p.alertaId, actor: admin });
    await p.revisar.ejecutar({ alertaId: p.alertaId, actor: admin });
    expect(p.historial.acciones().filter((a) => a === 'ALERTA_INTEGRIDAD_REVISADA')).toHaveLength(
      1,
    );
  });

  test('una alerta inexistente responde 404', async () => {
    const p = await conAlerta();
    await expect(
      p.revisar.ejecutar({ alertaId: '0193a5c2-0000-7000-8000-0000000fffff', actor: admin }),
    ).rejects.toBeInstanceOf(NoEncontradoError);
  });
});
