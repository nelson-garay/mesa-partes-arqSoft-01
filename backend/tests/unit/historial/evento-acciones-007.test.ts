// T052 — El catálogo del historial admite el evento del informe de la 007 (ADR-022; data-model §6):
// REPORTE_EXPEDIENTES_GENERADO en ACCIONES, REPORTE en TIPOS_ENTIDAD, y un evento REPORTE sin id de
// entidad es válido. No hay migración: `accion` y `entidad_tipo` son text sin CHECK (004_historial.sql).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCIONES,
  TIPOS_ENTIDAD,
  validarNuevoEvento,
  type NuevoEvento,
} from '../../../src/modules/historial/domain/evento.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const actor = {
  tipo: 'USUARIO' as const,
  id: '0193a5c2-0000-7000-8000-000000000001',
  nombreUsuario: 'operador.uno',
  rol: 'OPERADOR_MESA_PARTES',
  areaId: '0193a5c2-0000-7000-8000-00000000000a',
  areaNombre: 'Mesa de Partes',
};

const informe = (cambios: Partial<NuevoEvento> = {}): NuevoEvento => ({
  actor,
  accion: 'REPORTE_EXPEDIENTES_GENERADO',
  entidad: { tipo: 'REPORTE', etiqueta: 'Reporte de expedientes MES 2026-12' },
  detalle: {
    periodo: 'MES',
    valor: '2026-12',
    estado: null,
    areaId: null,
    formato: 'PDF',
    generadoEn: '2026-12-12T15:30:00.000Z',
  },
  ...cambios,
});

test('REPORTE_EXPEDIENTES_GENERADO está en ACCIONES', () => {
  expect(ACCIONES).toContain('REPORTE_EXPEDIENTES_GENERADO');
});

test('REPORTE está en TIPOS_ENTIDAD', () => {
  expect(TIPOS_ENTIDAD).toContain('REPORTE');
});

test('validarNuevoEvento acepta el evento del informe con entidad REPORTE sin id', () => {
  expect(() => validarNuevoEvento(informe())).not.toThrow();
});

test('sigue rechazando una acción y un tipo de entidad que no están en el catálogo', () => {
  expect(() => validarNuevoEvento(informe({ accion: 'REPORTE_INVENTADO' as never }))).toThrow(
    /Acción de historial desconocida/,
  );
  expect(() =>
    validarNuevoEvento(informe({ entidad: { tipo: 'INFORME_INVENTADO' as never } })),
  ).toThrow(/Tipo de entidad desconocido/);
});

test('no hay migración: ninguna migración restringe accion ni entidad_tipo con un CHECK', () => {
  const carpeta = path.resolve(AQUI, '../../../migrations');
  const sql = readdirSync(carpeta)
    .filter((n) => n.endsWith('.sql'))
    .map((n) => readFileSync(path.join(carpeta, n), 'utf8'))
    .join('\n');
  expect(sql).not.toMatch(/CHECK\s*\([^)]*(accion|entidad_tipo)/i);
  expect(readdirSync(carpeta).filter((n) => /reporte/i.test(n))).toEqual([]);
});
