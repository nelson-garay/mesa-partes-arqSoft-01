// T028 — Plantilla AVISO_RESPUESTA y su adaptador (FR-006, D12): avisa, no incluye el contenido
// de la respuesta ni la clave de consulta, y sin correo no programa nada.
import { NotificacionesAdapter } from '../../../src/modules/respuestas/infrastructure/notificaciones.adapter.js';
import { mensajeAvisoRespuesta } from '../../../src/modules/respuestas/infrastructure/plantilla-aviso-respuesta.js';

const datos = {
  codigo: 'EXP-2026-000001',
  url: 'https://mesa.example.pe/seguimiento',
  institucion: 'IES Público Manuel Antonio Hierro Pozo',
};

describe('mensajeAvisoRespuesta', () => {
  it('menciona el código y el enlace de consulta', () => {
    const m = mensajeAvisoRespuesta(datos);
    for (const parte of [m.asunto, m.texto, m.html]) expect(parte).toContain('EXP-2026-000001');
    expect(m.texto).toContain('https://mesa.example.pe/seguimiento');
    expect(m.html).toContain('href="https://mesa.example.pe/seguimiento"');
  });

  it('no incluye la clave de consulta ni nada de la respuesta', () => {
    const m = mensajeAvisoRespuesta(datos);
    expect(`${m.asunto} ${m.texto} ${m.html}`).not.toMatch(
      /clave de consulta:|su clave es|adjunt/i,
    );
  });

  it('escapa el HTML de lo que recibe', () => {
    const m = mensajeAvisoRespuesta({ ...datos, institucion: '<b>x</b>' });
    expect(m.html).not.toContain('<b>x</b>');
    expect(m.html).toContain('&lt;b&gt;');
  });
});

describe('NotificacionesAdapter', () => {
  const armar = (correo: string | null) => {
    const programadas: Array<{ mensaje: Record<string, unknown>; envioId?: string }> = [];
    const adaptador = new NotificacionesAdapter({
      notificaciones: {
        programar: async (mensaje: object, opciones?: { envioId?: string }) => {
          programadas.push({
            mensaje: mensaje as Record<string, unknown>,
            envioId: opciones?.envioId,
          });
          return { envioId: opciones?.envioId ?? 'x' };
        },
        enviosDe: async () => [
          {
            id: 'e1',
            estado: 'ENVIADO',
            intentos: 1,
            ultimoError: null,
            causa: null,
            creadoEn: new Date(0),
            enviadoEn: new Date(5),
            fallidoEn: null,
            incluyeClave: false,
            reenvioDe: null,
          },
        ],
      },
      expedientes: {
        datosParaRespuesta: async (id: string) => ({
          id,
          codigo: 'EXP-2026-000001',
          correo,
          conCosto: false,
          sinVoucher: false,
        }),
      },
      avisoUrl: datos.url,
      institucion: datos.institucion,
    });
    return { adaptador, programadas };
  };

  it('programa la plantilla AVISO_RESPUESTA sin clave y con el envioId dado', async () => {
    const { adaptador, programadas } = armar('persona@example.pe');
    await adaptador.programarAviso(
      { expedienteId: 'ex1', expedienteCodigo: 'EXP-2026-000001' },
      { envioId: 'envio-1' },
    );
    expect(programadas).toHaveLength(1);
    expect(programadas[0]).toMatchObject({
      envioId: 'envio-1',
      mensaje: {
        plantilla: 'AVISO_RESPUESTA',
        destinatario: 'persona@example.pe',
        incluyeClave: false,
        referencia: { tipo: 'EXPEDIENTE', id: 'ex1', etiqueta: 'EXP-2026-000001' },
      },
    });
    expect(programadas[0]!.mensaje.adjuntos).toBeUndefined();
  });

  it('sin correo no programa nada', async () => {
    const { adaptador, programadas } = armar(null);
    await adaptador.programarAviso(
      { expedienteId: 'ex1', expedienteCodigo: 'EXP-2026-000001' },
      { envioId: 'envio-1' },
    );
    expect(programadas).toEqual([]);
  });

  it('estadosDe devuelve el estado de cada envío por su id', async () => {
    const { adaptador } = armar('persona@example.pe');
    const estados = await adaptador.estadosDe('ex1');
    expect(estados.get('e1')).toEqual({ estado: 'ENVIADO', intentos: 1, enviadoEn: new Date(5) });
  });
});
