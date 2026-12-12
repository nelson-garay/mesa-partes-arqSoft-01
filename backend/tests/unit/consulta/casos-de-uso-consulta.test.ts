// Casos de uso de la consulta pública con dobles (005, historia 3): el modelo devuelto es la lista
// blanca, el estado/área/recorrido salen de los hechos, y la descarga solo entrega documentos de
// respuesta del expediente consultado.
import { jest } from '@jest/globals';
import { ConsultarSeguimientoUseCase } from '../../../src/modules/consulta/application/consultar-seguimiento.use-case.js';
import { DescargarDocumentoRespuestaUseCase } from '../../../src/modules/consulta/application/descargar-documento-respuesta.use-case.js';
import { DocumentoNoVerificableError } from '../../../src/modules/consulta/domain/lectura-verificada.port.js';
import type { RespuestaParaAdministrado } from '../../../src/modules/consulta/domain/respuestas-publicas.port.js';
import type { HechosDeSeguimiento } from '../../../src/modules/consulta/domain/seguimiento-publico.port.js';
import { CLAVE_BUENA, CODIGO, ORIGEN, armarAutenticador, expedienteDePrueba } from './dobles.js';

const SECRETARIA = 'area-secretaria';
const respuesta: RespuestaParaAdministrado = {
  id: 'r1',
  areaId: SECRETARIA,
  areaNombre: 'Secretaría Académica',
  registradaEn: new Date('2026-12-05T15:00:00.000Z'),
  texto: 'Su constancia está lista.',
  documentos: [
    { id: 'd1', nombre: 'constancia.pdf', tipoMime: 'application/pdf', tamanoBytes: 10 },
  ],
};
const hechos: HechosDeSeguimiento = {
  derivaciones: [
    {
      areaDestinoId: SECRETARIA,
      finalidad: 'ATENCION',
      esDevolucion: false,
      creadaEn: new Date('2026-12-03T15:00:00.000Z'),
      recibidaEn: new Date('2026-12-04T15:00:00.000Z'),
      vigente: true,
    },
  ],
  archivo: null,
};

function armarConsulta(h: HechosDeSeguimiento = hechos, respuestas = [respuesta]) {
  const base = armarAutenticador();
  const caso = new ConsultarSeguimientoUseCase({
    autenticador: base.autenticador,
    seguimiento: { hechosDe: async () => h },
    respuestas: { deExpediente: async () => respuestas, documentoDeExpediente: async () => null },
    nombres: { nombres: async () => new Map([[SECRETARIA, 'Secretaría Académica']]) },
    historial: base.historial,
  });
  return { ...base, caso };
}

describe('ConsultarSeguimientoUseCase', () => {
  test('devuelve estado, área actual, recorrido y respuestas, y registra SEGUIMIENTO_CONSULTADO', async () => {
    const { caso, historial } = armarConsulta();
    const r = await caso.ejecutar({ codigo: CODIGO, clave: CLAVE_BUENA, origen: ORIGEN });
    expect(r.tipo).toBe('OK');
    if (r.tipo !== 'OK') return;
    expect(r.seguimiento).toMatchObject({
      codigo: CODIGO,
      estado: 'RESPONDIDO',
      estadoTexto: 'Respondido',
      areaActual: 'Secretaría Académica',
      tipoTramite: 'Constancia de estudios',
    });
    expect(r.seguimiento.recorrido.map((p) => p.texto)).toEqual([
      'Recibido en Mesa de Partes',
      'Enviado a Secretaría Académica',
      'Recibido en Secretaría Académica',
      'Respondido',
    ]);
    expect(r.seguimiento.respuestas[0]).toMatchObject({ area: 'Secretaría Académica' });
    expect(historial.eventos.map((e) => e.accion)).toEqual(['SEGUIMIENTO_CONSULTADO']);
    // Lista blanca: solo estas claves en el nivel superior.
    expect(Object.keys(r.seguimiento).sort()).toEqual(
      [
        'areaActual',
        'codigo',
        'estado',
        'estadoTexto',
        'recibidoEn',
        'recorrido',
        'respuestas',
        'tipoTramite',
      ].sort(),
    );
  });

  test('sin derivaciones: RECIBIDO en Mesa de Partes', async () => {
    const { caso } = armarConsulta({ derivaciones: [], archivo: null }, []);
    const r = await caso.ejecutar({ codigo: CODIGO, clave: CLAVE_BUENA, origen: ORIGEN });
    expect(r.tipo === 'OK' && r.seguimiento).toMatchObject({
      estado: 'RECIBIDO',
      areaActual: 'Mesa de Partes',
    });
  });

  test('clave incorrecta y bloqueo se traducen sin datos', async () => {
    const { caso } = armarConsulta();
    expect(await caso.ejecutar({ codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: ORIGEN })).toEqual({
      tipo: 'NO_AUTORIZADO',
    });
    for (let i = 0; i < 5; i++) {
      await caso.ejecutar({ codigo: CODIGO, clave: 'ZZZZ9999ZZZZ', origen: ORIGEN });
    }
    expect(await caso.ejecutar({ codigo: CODIGO, clave: CLAVE_BUENA, origen: ORIGEN })).toEqual({
      tipo: 'BLOQUEADO',
    });
  });
});

describe('DescargarDocumentoRespuestaUseCase', () => {
  const documento = {
    ruta: 'respuestas/x.pdf',
    sha256: Buffer.alloc(32, 1),
    nombre: 'constancia.pdf',
    tipoMime: 'application/pdf',
  };

  function armarDescarga(lectura: (ruta: string, sha: Buffer) => Promise<Buffer>) {
    const base = armarAutenticador();
    const documentoDeExpediente = jest.fn(async (_exp: string, id: string) =>
      id === 'd1' ? documento : null,
    );
    const caso = new DescargarDocumentoRespuestaUseCase({
      autenticador: base.autenticador,
      respuestas: { deExpediente: async () => [], documentoDeExpediente },
      lectura: { leer: lectura },
      historial: base.historial,
    });
    return { ...base, caso, documentoDeExpediente };
  }
  const entrada = (documentoId: string, clave = CLAVE_BUENA) => ({
    codigo: CODIGO,
    clave,
    origen: ORIGEN,
    documentoId,
  });

  test('entrega el documento propio y registra DOCUMENTO_RESPUESTA_DESCARGADO', async () => {
    const { caso, historial, documentoDeExpediente } = armarDescarga(async () =>
      Buffer.from('%PDF'),
    );
    const r = await caso.ejecutar(entrada('d1'));
    expect(r).toMatchObject({ tipo: 'OK', nombre: 'constancia.pdf', tipoMime: 'application/pdf' });
    expect(documentoDeExpediente).toHaveBeenCalledWith(expedienteDePrueba.id, 'd1');
    expect(historial.eventos.map((e) => e.accion)).toEqual(['DOCUMENTO_RESPUESTA_DESCARGADO']);
  });

  test('un documento ajeno o inexistente da lo mismo que una clave incorrecta y cuenta como fallo', async () => {
    const { caso, historial, contadores } = armarDescarga(async () => Buffer.from('x'));
    const ajeno = await caso.ejecutar(entrada('no-existe'));
    const mala = await caso.ejecutar(entrada('d1', 'ZZZZ9999ZZZZ'));
    expect(ajeno).toEqual({ tipo: 'NO_AUTORIZADO' });
    expect(mala).toEqual(ajeno);
    expect(historial.eventos.map((e) => e.accion)).toEqual([
      'SEGUIMIENTO_DENEGADO',
      'SEGUIMIENTO_DENEGADO',
    ]);
    expect(contadores.devoluciones).toHaveLength(0);
  });

  test('un documento alterado no se entrega y queda DOCUMENTO_ALTERADO', async () => {
    const { caso, historial } = armarDescarga(async () => {
      throw new DocumentoNoVerificableError(false);
    });
    expect(await caso.ejecutar(entrada('d1'))).toEqual({ tipo: 'ALTERADO' });
    expect(historial.eventos.map((e) => e.accion)).toEqual(['DOCUMENTO_ALTERADO']);
  });
});
