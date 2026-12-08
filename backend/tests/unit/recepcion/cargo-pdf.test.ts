// T031 — Cargo de recepción en PDF (FR-016, FR-017, research D3): contenido, clave solo si se
// entrega, reimpresión sin clave, y nunca falla por caracteres fuera de WinAnsi.
import { PDFDocument } from '@cantoo/pdf-lib';
import type { DatosCargo } from '../../../src/modules/recepcion/domain/generador-cargo.port.js';
import {
  CargoPdf,
  lineasDelCargo,
} from '../../../src/modules/recepcion/infrastructure/cargo-pdf.js';

const datos = (cambios: Partial<DatosCargo> = {}): DatosCargo => ({
  institucion: 'IES Público Manuel Antonio Hierro Pozo',
  codigo: 'EXP-2026-000123',
  canal: 'VIRTUAL',
  recibidoEn: new Date('2026-12-02T20:15:30Z'), // 15:15:30 en Lima
  fechaPresentacion: '2026-12-02',
  tipoTramite: {
    nombre: 'Constancia de estudios',
    numeroVersion: 2,
    requisitos: ['Solicitud dirigida al Director', 'Copia del DNI'],
    costo: '15.00',
    plazoDiasHabiles: 5,
  },
  administrado: {
    nombres: 'Ana',
    apellidos: 'Quispe Huamán',
    tipoDocumento: 'DNI',
    numeroDocumento: '12345678',
  },
  documentos: [
    {
      nombre: 'solicitud.pdf',
      clase: 'SOLICITUD',
      sha256Hex: 'a1b2c3d4e5f60718293a4b5c6d7e8f90'.padEnd(64, '0'),
    },
    { nombre: 'voucher.pdf', clase: 'VOUCHER', sha256Hex: 'ff'.repeat(32) },
  ],
  sinVoucher: false,
  ...cambios,
});
const texto = (d: DatosCargo) => lineasDelCargo(d).join('\n');

describe('lineasDelCargo', () => {
  test('código, fecha y hora de Lima, fecha de presentación, canal, condiciones y documentos', () => {
    const t = texto(datos());
    for (const esperado of [
      'IES Público Manuel Antonio Hierro Pozo',
      'EXP-2026-000123',
      '02/12/2026 15:15:30',
      '02/12/2026',
      'Virtual',
      'Constancia de estudios',
      'S/ 15.00',
      '5 días hábiles',
      'Copia del DNI',
      'Ana Quispe Huamán',
      'DNI 12345678',
      'solicitud.pdf',
      'a1b2c3d4e5f6', // huella abreviada a 12 caracteres
    ]) {
      expect(t).toContain(esperado);
    }
    expect(t).not.toContain('a1b2c3d4e5f60'); // no más de 12
  });

  test('gratuito y "Recibido sin voucher"', () => {
    const t = texto(
      datos({
        tipoTramite: { ...datos().tipoTramite!, costo: '0.00' },
        sinVoucher: true,
        canal: 'PRESENCIAL',
      }),
    );
    expect(t).toContain('Gratuito');
    expect(t).toContain('Recibido sin voucher');
  });

  test('fuera del catálogo: clase y asunto, y razón social y RUC de la entidad', () => {
    const t = texto(
      datos({
        tipoTramite: undefined,
        fueraDelCatalogo: { clase: 'OFICIO', asunto: 'Invitación a ceremonia' },
        administrado: {
          ...datos().administrado,
          razonSocial: 'Municipalidad Distrital',
          ruc: '20123456789',
        },
      }),
    );
    expect(t).toContain('Oficio');
    expect(t).toContain('Invitación a ceremonia');
    expect(t).toContain('Municipalidad Distrital');
    expect(t).toContain('20123456789');
  });

  test('la clave aparece SOLO si se entrega, con el aviso de guardarla (FR-017)', () => {
    expect(texto(datos())).not.toContain('Clave de consulta');
    const conClave = texto(datos({ claveConsulta: '7K3Q-M9TX-2HDV' }));
    expect(conClave).toContain('7K3Q-M9TX-2HDV');
    expect(conClave).toMatch(/[Gg]uarde/);
  });

  test('la reimpresión lleva la leyenda y nunca la clave', () => {
    const t = texto(
      datos({ claveConsulta: '7K3Q-M9TX-2HDV', reimpresion: new Date('2026-12-05T14:00:00Z') }),
    );
    expect(t).toContain('Reimpresión del 05/12/2026');
    expect(t).not.toContain('7K3Q-M9TX-2HDV');
  });
});

describe('CargoPdf', () => {
  test('genera un PDF A4 que la biblioteca vuelve a abrir', async () => {
    const pdf = await new CargoPdf().generar(datos({ claveConsulta: '7K3Q-M9TX-2HDV' }));
    const documento = await PDFDocument.load(pdf);
    expect(documento.getPageCount()).toBeGreaterThanOrEqual(1);
    const { width, height } = documento.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
  });

  test('NO lanza con caracteres fuera de WinAnsi en todos los textos (research D3)', async () => {
    const raro = 'Łódź Ğüneş 中文 😀 Ñandú';
    const d = datos({
      administrado: {
        nombres: raro,
        apellidos: raro,
        tipoDocumento: 'PASAPORTE',
        numeroDocumento: 'X123456',
        razonSocial: raro,
        ruc: '20123456789',
      },
      tipoTramite: undefined,
      fueraDelCatalogo: { clase: 'OTRO', asunto: raro },
      documentos: [{ nombre: `${raro}.pdf`, clase: 'DOCUMENTO', sha256Hex: 'ab'.repeat(32) }],
    });
    const pdf = await new CargoPdf().generar(d);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  test('una lista larga de documentos pasa a otra página', async () => {
    const documentos = Array.from({ length: 80 }, (_, i) => ({
      nombre: `anexo-${i + 1}.pdf`,
      clase: 'DOCUMENTO' as const,
      sha256Hex: 'cd'.repeat(32),
    }));
    const pdf = await new CargoPdf().generar(datos({ documentos }));
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);
  });
});
