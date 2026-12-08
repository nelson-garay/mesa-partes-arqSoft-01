/** contracts/openapi.yaml › Cargo (FR-016): los datos del cargo de recepción como JSON. */
import type { ExpedienteCompleto } from '../domain/expediente.repository.js';

export function aCargoJson(c: ExpedienteCompleto) {
  return {
    id: c.id,
    codigo: c.codigo,
    canal: c.canal,
    recibidoEn: c.recibidoEn.toISOString(),
    fechaPresentacion: c.fechaPresentacion,
    ...(c.condiciones && c.condicionTipoTramiteId
      ? {
          condiciones: {
            condicionId: c.condicionTipoTramiteId,
            numeroVersion: c.condiciones.numeroVersion,
            nombreTipo: c.condiciones.nombreTipo,
            requisitos: c.condiciones.requisitos,
            costo: c.condiciones.costo,
            gratuito: Number(c.condiciones.costo) === 0,
            plazoDiasHabiles: c.condiciones.plazoDiasHabiles,
          },
        }
      : {}),
    ...(c.claseDocumento ? { claseDocumento: c.claseDocumento } : {}),
    ...(c.asunto ? { asunto: c.asunto } : {}),
    administrado: `${c.administrado.nombres} ${c.administrado.apellidos}`,
    documentos: c.documentos.map((d) => ({
      id: d.id,
      clase: d.clase,
      nombre: d.nombreOriginal,
      tipo: d.tipoMime,
      tamanoBytes: d.tamanoBytes,
      huella: d.sha256.toString('hex'),
      incorporadoEn: d.incorporadoEn.toISOString(),
    })),
    sinVoucher: c.sinVoucher,
  };
}
