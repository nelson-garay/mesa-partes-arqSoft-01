// Verificación de respuestas contra contracts/openapi.yaml (copia en openapi/openapi.yaml).
// El contrato es OpenAPI 3.1, cuyos esquemas son JSON Schema 2020-12; por eso se valida con
// Ajv 2020 (jest-openapi solo entiende OpenAPI 3.0 y rechaza `type: [string, 'null']`).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import type { Response } from 'supertest';
import { parse } from 'yaml';

const ID = 'https://mesa-partes/contrato.json';
const BASE = '/api/v1';

interface Operacion {
  responses: Record<string, { $ref?: string; content?: Record<string, unknown> }>;
}
interface Contrato {
  paths: Record<string, Record<string, Operacion>>;
  components: { responses: Record<string, { content?: Record<string, unknown> }> };
}

const contrato = parse(readFileSync(path.resolve('openapi/openapi.yaml'), 'utf8')) as Contrato;

// ajv-formats es CommonJS: en ESM su función queda en `default`.
const addFormats = ((addFormatsModulo as unknown as { default?: unknown }).default ??
  addFormatsModulo) as (ajv: Ajv2020) => void;
const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false });
addFormats(ajv);
ajv.addSchema(contrato, ID);

const escapar = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');

/** Ruta del contrato que corresponde a la ruta real (p. ej., /usuarios/{id}). */
function plantillaDe(ruta: string): string | null {
  for (const plantilla of Object.keys(contrato.paths)) {
    const patron = new RegExp(`^${plantilla.replace(/\{[^}]+\}/g, '[^/]+')}$`);
    if (patron.test(ruta)) return plantilla;
  }
  return null;
}

/**
 * Devuelve los incumplimientos del contrato (vacío si la respuesta lo cumple): la ruta, el
 * método y el código deben estar documentados, y el cuerpo debe validar contra su esquema.
 */
export function incumplimientosDelContrato(res: Response): string[] {
  const peticion = (res as unknown as { req: { method: string; path: string } }).req;
  const metodo = peticion.method.toLowerCase();
  const ruta = peticion.path.split('?')[0]!.replace(BASE, '');
  const plantilla = plantillaDe(ruta);
  if (!plantilla) return [`La ruta ${ruta} no está en el contrato`];
  const operacion = contrato.paths[plantilla]?.[metodo];
  if (!operacion) return [`${metodo.toUpperCase()} ${plantilla} no está en el contrato`];

  const codigo = String(res.status);
  const respuesta = operacion.responses[codigo];
  if (!respuesta)
    return [`${metodo.toUpperCase()} ${plantilla} no documenta la respuesta ${codigo}`];

  // La respuesta puede ser una referencia a components/responses.
  let puntero = `/paths/${escapar(plantilla)}/${metodo}/responses/${codigo}`;
  let definicion = respuesta;
  if (respuesta.$ref) {
    const nombre = respuesta.$ref.split('/').pop()!;
    puntero = `/components/responses/${escapar(nombre)}`;
    definicion = contrato.components.responses[nombre]!;
  }

  if (!definicion.content) {
    return res.text ? [`La respuesta ${codigo} no debería tener cuerpo`] : [];
  }
  const tipo = (res.headers['content-type'] ?? '').split(';')[0]!.trim();
  if (!(tipo in definicion.content)) {
    return [
      `Content-Type ${tipo} no documentado para ${codigo} (${Object.keys(definicion.content).join(', ')})`,
    ];
  }

  // Los cuerpos binarios (p. ej., el cargo en PDF) solo se comprueban por su tipo de contenido.
  if (!tipo.includes('json')) return [];

  const validar = ajv.getSchema(`${ID}#${puntero}/content/${escapar(tipo)}/schema`);
  if (!validar) return [`No se encontró el esquema de ${puntero}`];
  if (validar(res.body)) return [];
  return (validar.errors ?? []).map((e) => `${e.instancePath || '(raíz)'} ${e.message ?? ''}`);
}
