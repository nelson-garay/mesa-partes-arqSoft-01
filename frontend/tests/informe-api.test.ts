// T064 (apoyo de T089) — Cliente de la descarga del informe (007): arma GET
// /api/v1/reportes/expedientes/informe con periodo y valor, y estado/areaId solo si corresponden; con un
// 503 lanza ErrorApi AUDITORIA_NO_DISPONIBLE y no guarda ningún archivo.
import { jest } from '@jest/globals';
import { ErrorApi } from '../src/api/cliente';
import { apiInforme } from '../src/api/informe';

const fetchFalso = jest.fn<typeof fetch>();
const original = globalThis.fetch;
beforeEach(() => {
  fetchFalso.mockReset();
  globalThis.fetch = fetchFalso;
  URL.createObjectURL = jest.fn(() => 'blob:falso');
  URL.revokeObjectURL = jest.fn();
});
afterAll(() => {
  globalThis.fetch = original;
});

const respuestaPdf = () =>
  ({
    ok: true,
    status: 200,
    blob: async () => new Blob(['%PDF-1.7'], { type: 'application/pdf' }),
    text: async () => '',
    headers: { get: () => null },
  }) as unknown as Response;

const respuestaProblema = (estado: number, cuerpo: unknown) =>
  ({
    ok: false,
    status: estado,
    blob: async () => new Blob([JSON.stringify(cuerpo)]),
    text: async () => JSON.stringify(cuerpo),
    headers: { get: () => null },
  }) as unknown as Response;

describe('apiInforme.descargar', () => {
  it('pide el informe con periodo y valor, sin estado ni areaId si no hay, y guarda el PDF', async () => {
    fetchFalso.mockResolvedValue(respuestaPdf());
    await apiInforme.descargar({ periodo: 'MES', valor: '2026-12' });
    const [url] = fetchFalso.mock.calls[0]!;
    const u = new URL(String(url), 'http://localhost');
    expect(u.pathname).toBe('/api/v1/reportes/expedientes/informe');
    expect(u.searchParams.get('periodo')).toBe('MES');
    expect(u.searchParams.get('valor')).toBe('2026-12');
    expect(u.searchParams.has('estado')).toBe(false);
    expect(u.searchParams.has('areaId')).toBe(false);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('envía estado y areaId cuando corresponden', async () => {
    fetchFalso.mockResolvedValue(respuestaPdf());
    await apiInforme.descargar({
      periodo: 'DIA',
      valor: '2026-12-12',
      estado: 'ARCHIVADO',
      areaId: '0193a5c2-0000-7000-8000-0000000000a1',
    });
    const u = new URL(String(fetchFalso.mock.calls[0]![0]), 'http://localhost');
    expect(u.searchParams.get('estado')).toBe('ARCHIVADO');
    expect(u.searchParams.get('areaId')).toBe('0193a5c2-0000-7000-8000-0000000000a1');
  });

  it('con un 503 lanza ErrorApi AUDITORIA_NO_DISPONIBLE y no guarda ningún archivo', async () => {
    fetchFalso.mockResolvedValue(
      respuestaProblema(503, { status: 503, codigo: 'AUDITORIA_NO_DISPONIBLE', detail: 'x' }),
    );
    const error = await apiInforme
      .descargar({ periodo: 'MES', valor: '2026-12' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect((error as ErrorApi).status).toBe(503);
    expect((error as ErrorApi).problema.codigo).toBe('AUDITORIA_NO_DISPONIBLE');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
