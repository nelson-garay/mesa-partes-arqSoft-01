// T082 — RegistrarPresencialUseCase (FR-008, FR-010 a FR-012, FR-014; data-model.md ›
// expediente.registrado_por, administrado.correo_verificado, documento.incorporado_por_id).
import { RegistrarPresencialUseCase } from '../../../src/modules/recepcion/application/registrar-presencial.use-case.js';
import type { DuenoAdjunto } from '../../../src/modules/recepcion/domain/adjunto.repository.js';
import { uuidv7 } from '../../../src/shared/uuid.js';
import { armarRegistro, condicionDePrueba, relojEstado, sha } from './kit-registro.js';

const OPERADOR = {
  id: uuidv7(),
  nombreUsuario: 'operador.uno',
  rol: 'OPERADOR_MESA_PARTES',
  areaId: uuidv7(),
  areaNombre: 'Mesa de Partes',
};
const administrado = {
  tipoDocumento: 'DNI' as const,
  numeroDocumento: '12345678',
  nombres: 'Ana',
  apellidos: 'Quispe',
};

function preparar(costo = '0.00') {
  const k = armarRegistro();
  const condicion = condicionDePrueba(costo);
  k.catalogo.set(condicion.tipoTramiteId, condicion);
  const caso = new RegistrarPresencialUseCase({ registrar: k.registrar });
  const dueno: DuenoAdjunto = { tipo: 'USUARIO', id: OPERADOR.id };
  const subir = async (clase: 'SOLICITUD' | 'VOUCHER' | 'DIGITALIZADO', texto: string) => {
    const contenido = Buffer.from(`%PDF-1.7 ${texto}`);
    const a = await k.adjuntos.crear({
      id: uuidv7(),
      dueno,
      clase,
      nombreOriginal: `${texto}.pdf`,
      tipoMime: 'application/pdf',
      tamanoBytes: contenido.length,
      sha256: sha(contenido),
      expiraEn: new Date(relojEstado.ahora.getTime() + 7_200_000),
    });
    k.almacen.temporales.set(a.id, contenido);
    return a.id;
  };
  const pedido = (extra: Record<string, unknown> = {}) => ({
    usuario: OPERADOR,
    claveIdempotencia: uuidv7(),
    ingreso: { tipoTramiteId: condicion.tipoTramiteId },
    administrado,
    adjuntoIds: [] as string[],
    ...extra,
  });
  return { k, caso, condicion, subir, pedido };
}

describe('RegistrarPresencialUseCase', () => {
  test('sin correo no programa ningún envío, pero entrega la clave', async () => {
    const { k, caso, subir, pedido } = preparar();
    const r = await caso.ejecutar(pedido({ adjuntoIds: [await subir('DIGITALIZADO', 'escaneo')] }));
    expect(r.repetido).toBe(false);
    if (r.repetido) return;
    expect(k.correos).toHaveLength(0);
    expect(r.envioId).toBeNull();
    expect(r.claveConsulta).toMatch(/^[0-9A-Z]{12}$|^[0-9A-Z-]{12,}$/);
    expect(k.guardados[0]!.administrado).toMatchObject({ correoVerificado: false });
  });

  test('con correo programa el cargo con la clave, sin marcar el correo como verificado', async () => {
    const { k, caso, subir, pedido } = preparar();
    const r = await caso.ejecutar(
      pedido({
        administrado: { ...administrado, correo: 'ana@correo.pe' },
        adjuntoIds: [await subir('SOLICITUD', 'solicitud')],
      }),
    );
    expect(k.correos).toHaveLength(1);
    expect(k.correos[0]).toMatchObject({
      plantilla: 'CARGO_RECEPCION',
      destinatario: 'ana@correo.pe',
      incluyeClave: true,
    });
    expect(r.repetido).toBe(false);
    expect(k.guardados[0]!.administrado).toMatchObject({
      correo: 'ana@correo.pe',
      correoVerificado: false,
    });
  });

  test('con costo y sin voucher registra sin_voucher = true y no impide el ingreso (FR-012)', async () => {
    const { k, caso, subir, pedido } = preparar('25.00');
    const r = await caso.ejecutar(pedido({ adjuntoIds: [await subir('SOLICITUD', 'solicitud')] }));
    expect(r.repetido).toBe(false);
    if (r.repetido) return;
    expect(r.sinVoucher).toBe(true);
    expect(k.guardados[0]!.nuevo.sinVoucher).toBe(true);
  });

  test('con voucher, sin_voucher = false', async () => {
    const { k, caso, subir, pedido } = preparar('25.00');
    await caso.ejecutar(
      pedido({
        adjuntoIds: [await subir('SOLICITUD', 'solicitud'), await subir('VOUCHER', 'voucher')],
      }),
    );
    expect(k.guardados[0]!.nuevo.sinVoucher).toBe(false);
  });

  test('un oficio fuera del catálogo se registra con razón social y RUC', async () => {
    const { k, caso, subir, pedido } = preparar();
    await caso.ejecutar(
      pedido({
        ingreso: { fueraDelCatalogo: { clase: 'OFICIO', asunto: 'Oficio múltiple 045' } },
        administrado: {
          ...administrado,
          razonSocial: 'Municipalidad de Huamanga',
          ruc: '20123456789',
        },
        adjuntoIds: [await subir('DIGITALIZADO', 'oficio')],
      }),
    );
    const g = k.guardados[0]!;
    expect(g.nuevo).toMatchObject({
      tipoTramiteId: null,
      claseDocumento: 'OFICIO',
      asunto: 'Oficio múltiple 045',
    });
    expect(g.administrado).toMatchObject({
      razonSocial: 'Municipalidad de Huamanga',
      ruc: '20123456789',
    });
  });

  test('el cuerpo no puede fijar recibido_en ni fecha_presentacion (FR-014)', async () => {
    const { k, caso, subir, pedido } = preparar();
    await caso.ejecutar(
      pedido({
        recibidoEn: new Date('2020-01-01T00:00:00Z'),
        fechaPresentacion: '2020-01-01',
        adjuntoIds: [await subir('SOLICITUD', 'solicitud')],
      }),
    );
    const { nuevo } = k.guardados[0]!;
    expect(nuevo.recibidoEn).toEqual(relojEstado.ahora);
    expect(nuevo.fechaPresentacion).toBe('2026-03-02');
  });

  test('registra al operador: registrado_por, actor USUARIO con rol y área y documentos incorporados por él', async () => {
    const { k, caso, subir, pedido } = preparar();
    await caso.ejecutar(pedido({ adjuntoIds: [await subir('DIGITALIZADO', 'escaneo')] }));
    expect(k.guardados[0]!.nuevo.registradoPor).toBe(OPERADOR.id);
    expect((k.guardados[0]!.nuevo as { canal: string }).canal).toBe('PRESENCIAL');
    expect(k.guardados[0]!.documentos[0]).toMatchObject({
      incorporadoPorTipo: 'USUARIO',
      incorporadoPorId: OPERADOR.id,
    });
    const registrado = k.eventos.find((e) => e.accion === 'EXPEDIENTE_REGISTRADO')!;
    expect(registrado.actor).toEqual({
      tipo: 'USUARIO',
      id: OPERADOR.id,
      nombreUsuario: 'operador.uno',
      rol: 'OPERADOR_MESA_PARTES',
      areaId: OPERADOR.areaId,
      areaNombre: 'Mesa de Partes',
    });
  });

  test('los adjuntos de otro operador no sirven', async () => {
    const { caso, subir, pedido } = preparar();
    const ajeno = await subir('SOLICITUD', 'ajeno');
    await expect(
      caso.ejecutar({
        ...pedido({ adjuntoIds: [ajeno] }),
        usuario: { ...OPERADOR, id: uuidv7() },
      }),
    ).rejects.toBeDefined();
  });

  test('un envío repetido con la misma Idempotency-Key devuelve el mismo expediente sin clave', async () => {
    const { k, caso, subir, pedido } = preparar();
    const primero = pedido({ adjuntoIds: [await subir('SOLICITUD', 'solicitud')] });
    const r1 = await caso.ejecutar(primero);
    const r2 = await caso.ejecutar(primero);
    expect(r2.repetido).toBe(true);
    expect(r2.expediente.id).toBe(r1.expediente.id);
    expect(r2.claveConsulta).toBeUndefined();
    expect(k.guardados).toHaveLength(1);
  });
});
