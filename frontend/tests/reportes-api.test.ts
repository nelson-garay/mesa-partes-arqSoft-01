// T037 — Cliente de reportes (007; contracts/openapi.yaml › Reporte): arma GET /reportes/expedientes
// con periodo y valor siempre, y estado y areaId solo cuando corresponden; traduce 400/403/404.
import { jest } from '@jest/globals';
import { ErrorApi } from '../src/api/cliente';
import { apiReportes, type Reporte } from '../src/api/reportes';

const AREA = '0193a5c2-0000-7000-8000-0000000000a1';

const reporte: Reporte = {
  periodo: { tipo: 'MES', valor: '2026-12', desde: '2026-12-01', hasta: '2027-01-01' },
  alcance: { tipo: 'GLOBAL' },
  filtros: { estado: null, areaId: null },
  total: 10,
  porEstado: { RECIBIDO: 2, EN_TRAMITE: 3, RESPONDIDO: 3, ARCHIVADO: 2 },
  pendientes: 5,
  generadoEn: '2026-12-12T10:15:00-05:00',
  avisoEstadoActual: 'Los estados son los actuales de cada expediente.',
};

// jsdom no trae `Response`: basta lo que lee el cliente (ok, status, text y headers).
const respuestaJson = (estado: number, cuerpo: unknown) =>
  ({
    ok: estado < 400,
    status: estado,
    text: async () => JSON.stringify(cuerpo),
    headers: { get: () => null },
  }) as unknown as Response;

const fetchFalso = jest.fn<typeof fetch>();
const original = globalThis.fetch;
beforeEach(() => {
  fetchFalso.mockReset();
  globalThis.fetch = fetchFalso;
});
afterAll(() => {
  globalThis.fetch = original;
});

function urlLlamada(): URL {
  const [url] = fetchFalso.mock.calls[0]!;
  return new URL(String(url), 'http://localhost');
}

describe('apiReportes.expedientes', () => {
  it('pide GET /api/v1/reportes/expedientes con periodo y valor, y sin estado ni areaId si no hay', async () => {
    fetchFalso.mockResolvedValue(respuestaJson(200, reporte));
    const r = await apiReportes.expedientes({ periodo: 'MES', valor: '2026-12' });
    expect(r).toEqual(reporte);
    const url = urlLlamada();
    expect(url.pathname).toBe('/api/v1/reportes/expedientes');
    expect(url.searchParams.get('periodo')).toBe('MES');
    expect(url.searchParams.get('valor')).toBe('2026-12');
    expect(url.searchParams.has('estado')).toBe(false);
    expect(url.searchParams.has('areaId')).toBe(false);
    expect(fetchFalso.mock.calls[0]![1]?.method).toBe('GET');
  });

  it('agrega estado y areaId solo cuando se indican', async () => {
    fetchFalso.mockResolvedValue(respuestaJson(200, reporte));
    await apiReportes.expedientes({
      periodo: 'DIA',
      valor: '2026-12-25',
      estado: 'ARCHIVADO',
      areaId: AREA,
    });
    const url = urlLlamada();
    expect(url.searchParams.get('estado')).toBe('ARCHIVADO');
    expect(url.searchParams.get('areaId')).toBe(AREA);
  });

  it('no envía un areaId ni un estado vacíos', async () => {
    fetchFalso.mockResolvedValue(respuestaJson(200, reporte));
    await apiReportes.expedientes({ periodo: 'ANIO', valor: '2026', estado: '', areaId: '' });
    const url = urlLlamada();
    expect(url.searchParams.has('estado')).toBe(false);
    expect(url.searchParams.has('areaId')).toBe(false);
  });

  it.each([
    [400, 'FILTRO_NO_PERMITIDO'],
    [403, 'ACCESO_DENEGADO'],
    [404, 'AREA_NO_ENCONTRADA'],
  ])('traduce el %i (%s) al error de la aplicación', async (status, codigo) => {
    fetchFalso.mockResolvedValue(respuestaJson(status, { type: 'x', title: 't', status, codigo }));
    const error = await apiReportes
      .expedientes({ periodo: 'ANIO', valor: '2026' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect((error as ErrorApi).status).toBe(status);
    expect((error as ErrorApi).problema.codigo).toBe(codigo);
  });
});
