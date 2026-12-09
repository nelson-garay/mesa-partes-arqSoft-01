// Un sistema con un operador, un tipo de trámite y un área de destino, y el registro presencial de
// ingresos (no necesita correo): lo comparten las pruebas de integración de Derivación.
import { randomUUID } from 'node:crypto';
import { iniciarBaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba } from '../soporte/catalogo.js';
import {
  administradoPresencial,
  crearArea,
  registrarPresencial,
  sesionDe,
  subirAdjuntoPersonal,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

export async function iniciarEscenario() {
  const base = await iniciarBaseDePruebas();
  const sistema = await iniciarAplicacionDePruebas(base, { AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS });
  const tipo = await crearTipoDePrueba(base, { costo: '0' });
  const operador = await sesionDe(base, sistema.app);
  const destino = await crearArea(base);

  return {
    base,
    sistema,
    tipo,
    operador,
    destino,
    async ingreso(): Promise<string> {
      const adj = await subirAdjuntoPersonal(
        operador,
        'DIGITALIZADO',
        await pdfValido(randomUUID()),
      );
      const res = await registrarPresencial(operador, {
        ingreso: { tipoTramiteId: tipo.tipoId },
        administrado: administradoPresencial(),
        adjuntos: [adj.body.id],
      });
      if (res.status !== 201) throw new Error(`El registro respondió ${res.status}`);
      return res.body.id as string;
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
