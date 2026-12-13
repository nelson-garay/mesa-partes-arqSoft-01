// T088 (OBLIGATORIA, E; sin Docker) — `GET /reportes/expedientes/informe` con piezas falsas (007, ADR-022):
// supertest sobre un express mínimo que monta `crearRutasInforme` con el caso de uso REAL armado con una
// lectura falsa, un historial falso y un generador espía, el middleware de errores real y un `requerirRol`
// con el mismo contrato. Con el historial caído la respuesta es 503 AUDITORIA_NO_DISPONIBLE y NO hay PDF.
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { GenerarInformeUseCase } from '../../../src/modules/reportes/application/generar-informe.use-case.js';
import type { DatosDelInforme } from '../../../src/modules/reportes/domain/informe-lineas.js';
import type {
  EventoDeReporte,
  GeneradorInformeReporte,
  LecturaDeConteos,
  RegistroHistorial,
} from '../../../src/modules/reportes/domain/puertos.js';
import { crearRutasInforme } from '../../../src/modules/reportes/presentation/reportes.informe.routes.js';
import { crearRequerirRol } from '../../../src/shared/http/autorizacion.middleware.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';
import type { RolEnSesion, UsuarioEnSesion } from '../../../src/shared/http/sesion.js';

const AREA_SESION = '0193a5c2-0000-7000-8000-00000000000a';
const RUTA = '/api/v1/reportes/expedientes/informe';
const PDF = Buffer.from('%PDF-1.7 informe falso');
const MES = { periodo: 'MES', valor: '2026-12' };

interface Piezas {
  eventos: EventoDeReporte[];
  generadas: DatosDelInforme[];
  conteos: number;
  denegados: number;
}

function montar(historial: 'sano' | 'caido' | 'colgado' = 'sano') {
  const piezas: Piezas = { eventos: [], generadas: [], conteos: 0, denegados: 0 };
  const lectura: LecturaDeConteos = {
    contarPorHechos: async () => {
      piezas.conteos += 1;
      return [{ archivado: false, conRespuesta: false, conDerivacion: false, cantidad: 1 }];
    },
  };
  const registro: RegistroHistorial = {
    registrar: async (evento) => {
      piezas.eventos.push(evento);
      if (historial === 'caido') throw new Error('historial caído');
      if (historial === 'colgado') await new Promise<never>(() => undefined);
    },
  };
  const generador: GeneradorInformeReporte = {
    generar: async (datos) => {
      piezas.generadas.push(datos);
      return PDF;
    },
  };
  const casoDeUso = new GenerarInformeUseCase({
    lectura,
    reloj: { ahora: () => new Date('2026-12-12T15:30:00.000Z') },
    areas: { nombreDe: async () => null },
    historial: registro,
    generador,
    institucion: 'IES Público Manuel Antonio Hierro Pozo',
    esperaMaximaRegistroMs: 30,
  });
  const requerirRol = crearRequerirRol(async () => {
    piezas.denegados += 1;
  });
  const sesion: RequestHandler = (req, _res, next) => {
    const rol = req.header('x-rol');
    if (rol) {
      req.usuario = {
        id: '0193a5c2-0000-7000-8000-000000000001',
        nombreUsuario: 'persona',
        nombreCompleto: 'Persona de Prueba',
        rol: rol as RolEnSesion,
        areaId: AREA_SESION,
        areaNombre: 'Área de la sesión',
        debeCambiarContrasena: false,
        sesionId: 's1',
      } satisfies UsuarioEnSesion;
    }
    next();
  };
  const app = express();
  app.use('/api/v1', sesion, crearRutasInforme({ casoDeUso, requerirRol }));
  app.use(manejadorErrores());
  return { app, piezas };
}

const pedir = (
  app: express.Express,
  rol: string | null,
  consulta: Record<string, string> = MES,
) => {
  const r = request(app).get(RUTA).query(consulta).buffer(true);
  return rol ? r.set('x-rol', rol) : r;
};

describe('GET /reportes/expedientes/informe', () => {
  test.each([
    ['caído', 'caido' as const],
    ['sin responder', 'colgado' as const],
  ])(
    '(1) con el historial %s → 503 AUDITORIA_NO_DISPONIBLE, sin %PDF y el generador con cero llamadas',
    async (_n, estado) => {
      const { app, piezas } = montar(estado);
      const res = await pedir(app, 'OPERADOR_MESA_PARTES');
      expect(res.status).toBe(503);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body).toMatchObject({ status: 503, codigo: 'AUDITORIA_NO_DISPONIBLE' });
      expect(res.text).not.toContain('%PDF');
      expect(res.headers['content-disposition']).toBeUndefined();
      expect(piezas.generadas).toHaveLength(0);
      expect(piezas.eventos).toHaveLength(1);
    },
  );

  test('(2) con el historial sano → 200 application/pdf, no-store y attachment', async () => {
    const { app, piezas } = montar('sano');
    const res = await pedir(app, 'OPERADOR_MESA_PARTES');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="reporte-expedientes.pdf"',
    );
    expect(Buffer.from(res.body).subarray(0, 4).toString('latin1')).toBe('%PDF');
    expect(piezas.eventos).toHaveLength(1);
    expect(piezas.eventos[0]!.accion).toBe('REPORTE_EXPEDIENTES_GENERADO');
    expect(piezas.generadas).toHaveLength(1);
    // Primero el evento y después el PDF: el generador recibe al Operador de la sesión.
    expect(piezas.generadas[0]!.generadoPor.nombreCompleto).toBe('Persona de Prueba');
  });

  test.each(['USUARIO_AREA', 'DIRECCION_GENERAL', 'ADMINISTRADOR_SISTEMA'])(
    '(3) %s → 403 ACCESO_DENEGADO sin llamadas al historial ni al generador',
    async (rol) => {
      const { app, piezas } = montar('sano');
      const res = await pedir(app, rol);
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ codigo: 'ACCESO_DENEGADO' });
      expect(piezas.eventos).toHaveLength(0);
      expect(piezas.generadas).toHaveLength(0);
      expect(piezas.conteos).toBe(0);
      expect(piezas.denegados).toBe(1);
    },
  );

  test('sin sesión → 401 y nada se genera', async () => {
    const { app, piezas } = montar('sano');
    const res = await pedir(app, null);
    expect(res.status).toBe(401);
    expect(piezas.eventos).toHaveLength(0);
    expect(piezas.generadas).toHaveLength(0);
  });

  test('(4) filtros inválidos → 400 y SIN evento: se validan antes de registrar', async () => {
    const { app, piezas } = montar('sano');
    const invalidas: Array<Record<string, string>> = [
      { periodo: 'MES', valor: '2026-13' },
      { periodo: 'ANIO', valor: '1999' },
      { periodo: 'MES', valor: '' },
      { ...MES, desconocido: 'x' },
      { ...MES, areaId: 'no-es-uuid' },
    ];
    for (const consulta of invalidas) {
      const res = await pedir(app, 'OPERADOR_MESA_PARTES', consulta);
      expect(res.status).toBe(400);
      expect(res.body.codigo).toBe('ENTRADA_INVALIDA');
    }
    expect(piezas.eventos).toHaveLength(0);
    expect(piezas.generadas).toHaveLength(0);
  });

  test('(4b) `areaId` enviado por quien no es Operador: el rol se rechaza primero (403) y no hay evento ni PDF', async () => {
    const { app, piezas } = montar('sano');
    const res = await pedir(app, 'USUARIO_AREA', {
      ...MES,
      areaId: '0193a5c2-0000-7000-8000-00000000000b',
    });
    expect(res.status).toBe(403);
    expect(piezas.eventos).toHaveLength(0);
    expect(piezas.generadas).toHaveLength(0);
  });

  test('un área inexistente pedida por el Operador → 404 y sin evento ni PDF', async () => {
    const { app, piezas } = montar('sano');
    const res = await pedir(app, 'OPERADOR_MESA_PARTES', {
      ...MES,
      areaId: '0193a5c2-0000-7000-8000-0000000000ff',
    });
    expect(res.status).toBe(404);
    expect(res.body.codigo).toBe('AREA_NO_ENCONTRADA');
    expect(piezas.eventos).toHaveLength(0);
    expect(piezas.generadas).toHaveLength(0);
  });
});
