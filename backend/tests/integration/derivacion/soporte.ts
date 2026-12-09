// Un sistema con un operador, un tipo de trámite y un área de destino, y el registro presencial de
// ingresos (no necesita correo): lo comparten las pruebas de integración de Derivación.
import { randomUUID } from 'node:crypto';
import { iniciarBaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import {
  administradoPresencial,
  crearArea,
  derivar,
  registrarPresencial,
  sesionDe,
  subirAdjuntoPersonal,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

export interface IngresoRegistrado {
  id: string;
  codigo: string;
  /** Ids de los documentos, por clase (historia 2). */
  documentos: Record<string, string>;
}

export async function iniciarEscenario() {
  const base = await iniciarBaseDePruebas();
  const sistema = await iniciarAplicacionDePruebas(base, { AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS });
  const tipo = await crearTipoDePrueba(base, { costo: '0' });
  const operador = await sesionDe(base, sistema.app);
  const destino = await crearArea(base);
  let tipoConCosto: TipoDePrueba | null = null;

  /**
   * Registra un ingreso presencial con un DIGITALIZADO y, si se pide, el VOUCHER. Un trámite con
   * costo sin voucher queda con la constancia "recibido sin voucher" (002).
   */
  async function registrar(conCosto: boolean, conVoucher: boolean): Promise<IngresoRegistrado> {
    const clases: Array<'DIGITALIZADO' | 'VOUCHER'> = conVoucher
      ? ['DIGITALIZADO', 'VOUCHER']
      : ['DIGITALIZADO'];
    const adjuntos: string[] = [];
    for (const clase of clases) {
      adjuntos.push(
        (await subirAdjuntoPersonal(operador, clase, await pdfValido(randomUUID()))).body
          .id as string,
      );
    }
    if (conCosto) tipoConCosto ??= await crearTipoDePrueba(base, { costo: '15.50' });
    const res = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: (conCosto ? tipoConCosto! : tipo).tipoId },
      administrado: administradoPresencial(),
      adjuntos,
    });
    if (res.status !== 201) throw new Error(`El registro respondió ${res.status}`);
    const documentos: Record<string, string> = {};
    for (const d of res.body.documentos as Array<{ id: string; clase: string }>) {
      documentos[d.clase] = d.id;
    }
    return { id: res.body.id as string, codigo: res.body.codigo as string, documentos };
  }

  return {
    base,
    sistema,
    tipo,
    operador,
    destino,
    async ingreso(): Promise<string> {
      return (await registrar(false, false)).id;
    },
    /** Un ingreso de un trámite con costo, con su voucher (historia 2, FR-013). */
    ingresoConVoucher: () => registrar(true, true),
    /** Un trámite con costo recibido sin voucher: queda la constancia (FR-013). */
    ingresoSinVoucher: () => registrar(true, false),
    /** Un ingreso sin costo, con sus documentos por clase. */
    ingresoRegistrado: () => registrar(false, false),
    /** Un usuario activo de esa área (por defecto, Usuario de área). */
    personalDe: (areaId: string, rol = 'USUARIO_AREA'): Promise<SesionDePersonal> =>
      sesionDe(base, sistema.app, rol, areaId),
    /** El operador deriva el ingreso a esa área y devuelve la derivación creada. */
    async derivarA(
      expedienteId: string,
      areaId: string,
      finalidad: 'ATENCION' | 'CONOCIMIENTO' = 'ATENCION',
      extra: Record<string, unknown> = {},
    ): Promise<{ derivacionId: string; operacionId: string }> {
      const res = await derivar(operador, expedienteId, { areaId, finalidad }, extra);
      if (res.status !== 201) throw new Error(`Derivar respondió ${res.status}`);
      return {
        derivacionId: res.body.derivaciones[0].id as string,
        operacionId: res.body.operacionId as string,
      };
    },
    filas: async (sql: string, parametros: unknown[] = []) =>
      (await base.superusuario.query(sql, parametros)).rows,
    async cerrar() {
      await sistema.cerrar();
      await base.cerrar();
    },
  };
}

export type Escenario = Awaited<ReturnType<typeof iniciarEscenario>>;
