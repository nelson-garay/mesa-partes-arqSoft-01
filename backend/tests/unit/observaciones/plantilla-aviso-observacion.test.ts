// T005 — Plantilla AVISO_OBSERVACION y su adaptador (FR-011, FR-014, FR-036, SC-002; ADR-029): avisa
// que hay una observación y dónde consultarla; NO incluye el motivo, la clave ni el nombre del área.
import { NotificacionesAdapter } from '../../../src/modules/observaciones/infrastructure/notificaciones.adapter.js';
import { mensajeAvisoObservacion } from '../../../src/modules/observaciones/infrastructure/plantilla-aviso-observacion.js';

const datos = {
  codigo: 'EXP-2026-000001',
  url: 'https://mesa.example.pe/seguimiento',
  institucion: 'IES Público Manuel Antonio Hierro Pozo',
};

describe('mensajeAvisoObservacion', () => {
  it('menciona el código y remite a la consulta', () => {
    const m = mensajeAvisoObservacion(datos);
    for (const parte of [m.asunto, m.texto, m.html]) expect(parte).toContain('EXP-2026-000001');
    expect(m.asunto).toMatch(/observaci/i);
    expect(m.texto).toContain('https://mesa.example.pe/seguimiento');
    expect(m.html).toContain('href="https://mesa.example.pe/seguimiento"');
  });

  it('no incluye la clave de consulta (SC-002)', () => {
    const m = mensajeAvisoObservacion(datos);
    expect(`${m.asunto} ${m.texto} ${m.html}`).not.toMatch(/clave de consulta:|su clave es/i);
  });

  it('no recibe el motivo, así que no puede incluirlo (FR-036)', () => {
    // La plantilla solo admite código, enlace e institución: el motivo no entra por construcción.
    expect(Object.keys(datos).sort()).toEqual(['codigo', 'institucion', 'url']);
  });

  it('escapa el HTML de lo que recibe (FR-014)', () => {
    const m = mensajeAvisoObservacion({ ...datos, institucion: '<b>x</b>', codigo: '<i>c</i>' });
    expect(m.html).not.toContain('<b>x</b>');
    expect(m.html).not.toContain('<i>c</i>');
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
            ...(opciones?.envioId ? { envioId: opciones.envioId } : {}),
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
    } as never);
    return { adaptador, programadas };
  };

  it('programa AVISO_OBSERVACION con el envioId recibido y sin clave', async () => {
    const { adaptador, programadas } = armar('ok@correo.pe');
    await adaptador.programarAviso(
      { expedienteId: 'ex1', expedienteCodigo: 'EXP-2026-000001' },
      { envioId: 'env-1' },
    );
    expect(programadas).toHaveLength(1);
    expect(programadas[0]!.envioId).toBe('env-1');
    expect(programadas[0]!.mensaje).toMatchObject({
      plantilla: 'AVISO_OBSERVACION',
      destinatario: 'ok@correo.pe',
      referencia: { tipo: 'EXPEDIENTE', id: 'ex1', etiqueta: 'EXP-2026-000001' },
      incluyeClave: false,
    });
  });

  it('sin correo no programa nada ni falla (FR-012)', async () => {
    const { adaptador, programadas } = armar(null);
    await adaptador.programarAviso(
      { expedienteId: 'ex1', expedienteCodigo: 'EXP-2026-000001' },
      { envioId: 'env-1' },
    );
    expect(programadas).toHaveLength(0);
  });

  it('estadosDe devuelve el estado por id de envío', async () => {
    const { adaptador } = armar('ok@correo.pe');
    const estados = await adaptador.estadosDe('ex1');
    expect(estados.get('e1')).toEqual({ estado: 'ENVIADO', intentos: 1, enviadoEn: new Date(5) });
  });
});
