// T074 — `enviarFormulario` (004, ADR-025): envía un FormData sin fijar Content-Type (el navegador
// pone la frontera), con X-Requested-With, sin cookie si es público, y convierte los errores
// problem+json y los cuerpos que no son JSON (el 413 de Caddy) en ErrorApi.
import { jest } from '@jest/globals';
import { enviarFormulario, ErrorApi } from '../src/api/cliente';

const fetchOriginal = globalThis.fetch;
const espia = jest.fn<typeof fetch>();
beforeEach(() => {
  espia.mockReset();
  globalThis.fetch = espia;
});
afterAll(() => {
  globalThis.fetch = fetchOriginal;
});

// jsdom no trae `Response`: una respuesta mínima con lo que lee el cliente.
const respuesta = (cuerpo: string, status: number) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(cuerpo),
    headers: { get: () => null },
  }) as unknown as Response;

describe('enviarFormulario', () => {
  it('envía el FormData tal cual, sin Content-Type manual y con X-Requested-With', async () => {
    espia.mockResolvedValue(respuesta('{"ok":true}', 201));
    const datos = new FormData();
    datos.append('a', '1');
    const { datos: cuerpo } = await enviarFormulario<{ ok: boolean }>('/x/y', datos, {
      cabeceras: { 'Idempotency-Key': 'k-1' },
    });
    expect(cuerpo).toEqual({ ok: true });
    const [url, init] = espia.mock.calls[0]!;
    expect(url).toBe('/api/v1/x/y');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(datos);
    const cabeceras = init?.headers as Record<string, string>;
    expect(cabeceras['X-Requested-With']).toBe('mesa-partes');
    expect(cabeceras['Idempotency-Key']).toBe('k-1');
    expect(Object.keys(cabeceras).map((c) => c.toLowerCase())).not.toContain('content-type');
  });

  it("usa credentials 'omit' si es público y 'include' si no", async () => {
    espia.mockResolvedValue(respuesta('{}', 200));
    await enviarFormulario('/x', new FormData(), { sinCredenciales: true });
    await enviarFormulario('/x', new FormData());
    expect(espia.mock.calls[0]![1]?.credentials).toBe('omit');
    expect(espia.mock.calls[1]![1]?.credentials).toBe('include');
  });

  it('convierte un problem+json en ErrorApi con su estado y su código', async () => {
    espia.mockResolvedValue(
      respuesta(JSON.stringify({ status: 409, codigo: 'SIN_OBSERVACION_VIGENTE' }), 409),
    );
    await expect(enviarFormulario('/x', new FormData())).rejects.toMatchObject({
      status: 409,
      problema: { codigo: 'SIN_OBSERVACION_VIGENTE' },
    });
  });

  it('un 413 sin cuerpo JSON (Caddy) queda como ErrorApi solo con el estado', async () => {
    espia.mockResolvedValue(respuesta('', 413));
    const error = await enviarFormulario('/x', new FormData()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect((error as ErrorApi).status).toBe(413);
    expect((error as ErrorApi).problema.codigo).toBeUndefined();
  });

  it('sin conexión lanza SIN_CONEXION', async () => {
    espia.mockRejectedValue(new TypeError('fallo de red'));
    await expect(enviarFormulario('/x', new FormData())).rejects.toMatchObject({
      status: 0,
      problema: { codigo: 'SIN_CONEXION' },
    });
  });
});
