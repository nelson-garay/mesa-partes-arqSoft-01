// T067 — Límite de cuerpo en Caddy (research D10): 12 MB reciben 413 de Caddy (no del backend);
// 9 MB llegan al backend; el mismo límite rige en /api/v1/recepcion/adjuntos; y una ruta que no
// es de adjuntos no tiene ese límite en Caddy.
import https from 'node:https';
import { expect, test } from '@playwright/test';

const MB = 1024 * 1024;
const LIMITE_CADDY = 11 * MB; // ADJUNTO_MAXIMO_CUERPO por defecto

// La protección CSRF global del backend exige estas dos cabeceras en todo POST (T043): sin ellas
// responde 403 antes de que importe el tamaño. Caddy corta el cuerpo ANTES del backend.
const BASE = new URL(process.env.URL_BASE ?? 'https://localhost');
const CABECERAS = { 'X-Requested-With': 'mesa-partes', Origin: BASE.origin };

interface Respuesta {
  status: number;
  tipo: string;
}

/**
 * POST con `bytes` de cuerpo. No se usa `request` de Playwright: cuando Caddy responde 413 y
 * cierra la conexión sin leer el cuerpo entero, ese cliente se queda esperando hasta agotar la
 * prueba. Aquí se toma la respuesta apenas llega y se ignoran los errores de escritura posteriores.
 */
function postear(
  ruta: string,
  cuerpo: Buffer,
  tipo: string,
  soloComienzo = false,
  cabeceras: Record<string, string> = {},
): Promise<Respuesta> {
  return new Promise((resolver, rechazar) => {
    const peticion = https.request(
      {
        host: BASE.hostname,
        port: BASE.port || 443,
        path: ruta,
        method: 'POST',
        // Una conexión nueva por petición: Caddy cierra la anterior tras el 413 y reutilizarla se cuelga.
        agent: false,
        rejectUnauthorized: false, // CA local de Caddy para "localhost"
        headers: {
          ...CABECERAS,
          ...cabeceras,
          'Content-Type': tipo,
          'Content-Length': cuerpo.length,
        },
      },
      (respuesta) => {
        respuesta.resume();
        if (soloComienzo) peticion.destroy();
        resolver({
          status: respuesta.statusCode ?? 0,
          tipo: respuesta.headers['content-type'] ?? '',
        });
      },
    );
    let respondida = false;
    peticion.on('response', () => (respondida = true));
    peticion.on('error', (error) => {
      if (!respondida) rechazar(error);
    });
    // Caddy decide por el Content-Length declarado y responde 413 sin leer el cuerpo; si el cliente
    // sigue escribiendo, el cierre de la conexión puede perder la respuesta (RST). Para los
    // cuerpos que Caddy debe rechazar basta con enviar el comienzo.
    if (soloComienzo) peticion.write(cuerpo.subarray(0, 64 * 1024));
    else peticion.end(cuerpo);
  });
}

const CRLF = String.fromCharCode(13, 10);

function multipart(bytes: number) {
  const limite = '----e2e' + Date.now();
  const cabecera = Buffer.from(
    [
      `--${limite}`,
      'Content-Disposition: form-data; name="clase"',
      '',
      'SOLICITUD',
      `--${limite}`,
      'Content-Disposition: form-data; name="archivo"; filename="relleno.pdf"',
      'Content-Type: application/pdf',
      '',
      '',
    ].join(CRLF),
  );
  const cierre = Buffer.from(`${CRLF}--${limite}--${CRLF}`);
  return {
    cuerpo: Buffer.concat([cabecera, Buffer.alloc(bytes), cierre]),
    tipo: `multipart/form-data; boundary=${limite}`,
  };
}

const subir = (ruta: string, mb: number) => {
  const { cuerpo, tipo } = multipart(mb * MB);
  return postear(ruta, cuerpo, tipo, mb * MB > LIMITE_CADDY);
};

/** Una respuesta que NO viene del backend no trae un cuerpo `application/problem+json`. */
const esDelBackend = (r: Respuesta) => r.tipo.includes('application/problem+json');

test('12 MB a /publico/adjuntos reciben 413 de Caddy, sin problem+json', async () => {
  const r = await subir('/api/v1/publico/adjuntos', 12);
  expect(r.status).toBe(413);
  expect(esDelBackend(r)).toBe(false);
});

test('9 MB a /publico/adjuntos llegan al backend (que los rechaza por falta de token)', async () => {
  const r = await subir('/api/v1/publico/adjuntos', 9);
  expect(r.status).toBe(401);
  expect(esDelBackend(r)).toBe(true);
});

test('el mismo límite rige en /recepcion/adjuntos', async () => {
  const grande = await subir('/api/v1/recepcion/adjuntos', 12);
  expect(grande.status).toBe(413);
  expect(esDelBackend(grande)).toBe(false);

  const chico = await subir('/api/v1/recepcion/adjuntos', 9);
  expect(esDelBackend(chico)).toBe(true);
});

test('una ruta que no es de adjuntos no tiene ese límite en Caddy', async () => {
  const cuerpo = Buffer.from(JSON.stringify({ correo: 'a@b.pe', relleno: 'x'.repeat(12 * MB) }));
  const r = await postear('/api/v1/publico/verificaciones-correo', cuerpo, 'application/json');
  // Responde el backend (su propio límite de JSON), no Caddy: viene con problem+json.
  expect(esDelBackend(r)).toBe(true);
});

// 005 (T051; research D3): tras Caddy, un `X-Forwarded-For` falsificado NO cambia el origen que cuenta
// la consulta. Caddy lo reemplaza por la IP real de la conexión; el backend toma esa (trust proxy = 1).
// OJO: esta prueba agota el límite por origen (20 fallos/hora) de esta máquina: va DESPUÉS de
// `consulta.spec.ts` (orden alfabético) y, para repetir la corrida, se necesita la base limpia.
test('la consulta bloquea al origen real aunque se falsifique X-Forwarded-For (005, D3)', async () => {
  const estados: number[] = [];
  for (let i = 0; i < 24; i++) {
    const r = await postear(
      '/api/v1/publico/seguimiento',
      Buffer.from(
        JSON.stringify({
          codigo: `EXP-2026-9${String(i).padStart(5, '0')}`,
          clave: 'ABCD1234EFGH',
        }),
      ),
      'application/json',
      false,
      { 'X-Forwarded-For': `10.${i}.${i}.1, 10.${i}.0.2` },
    );
    estados.push(r.status);
  }
  // Pese a cambiar el origen declarado en cada intento, el real se bloquea antes de 25 intentos.
  expect(estados).toContain(429);
  expect(estados.indexOf(429)).toBeLessThan(24);
});
