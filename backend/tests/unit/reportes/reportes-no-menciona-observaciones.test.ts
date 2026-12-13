// T051 — Reportes no cambia (R5, ADR-031): dependency-cruiser no ve el SQL ajeno, así que esta prueba
// lee los archivos de `src/modules/reportes/` y falla si aparece el esquema `observaciones` o el texto
// `observad` en SQL o código. «Observado» es una condición, no un estado: el reporte no la cuenta.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const RAIZ = path.resolve('src/modules/reportes');

async function archivos(carpeta: string): Promise<string[]> {
  const salida: string[] = [];
  for (const e of await readdir(carpeta, { withFileTypes: true })) {
    const ruta = path.join(carpeta, e.name);
    if (e.isDirectory()) salida.push(...(await archivos(ruta)));
    else if (/\.(ts|sql|json)$/.test(e.name)) salida.push(ruta);
  }
  return salida;
}

describe('src/modules/reportes no menciona las observaciones', () => {
  it('no lee el esquema `observaciones` ni habla de «observado»', async () => {
    const lista = await archivos(RAIZ);
    expect(lista.length).toBeGreaterThan(5);
    const ofensores: string[] = [];
    for (const ruta of lista) {
      const texto = await readFile(ruta, 'utf8');
      if (/observaciones\.|observad|subsanaci/i.test(texto))
        ofensores.push(path.relative(RAIZ, ruta));
    }
    expect(ofensores).toEqual([]);
  });

  it('no importa del módulo observaciones', async () => {
    for (const ruta of await archivos(RAIZ)) {
      expect(await readFile(ruta, 'utf8')).not.toMatch(
        /modules\/observaciones|\.\.\/observaciones/,
      );
    }
  });
});
