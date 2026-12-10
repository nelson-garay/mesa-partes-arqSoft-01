/** Una derivación con los nombres de sus áreas y personas (contracts/openapi.yaml › Derivacion). */
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { Derivacion } from '../domain/derivacion.js';
import type { DocumentoDerivacion } from '../domain/derivacion.repository.js';
import type { DerivacionVista } from './derivar-expediente.command.js';

export async function vistaDeDerivaciones(
  deps: {
    areas: Pick<ConsultaAreas, 'obtener'>;
    personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
  },
  derivaciones: Derivacion[],
  documento: DocumentoDerivacion | null,
): Promise<DerivacionVista[]> {
  const ids = derivaciones.flatMap((d) => [d.responsableId, d.recibidaPor, d.cerradaPor]);
  const nombres = await deps.personal.nombresDeUsuario([
    ...new Set(ids.filter((x): x is string => x !== null)),
  ]);
  const usuario = (id: string) => nombres.get(id) ?? '';
  const area = async (id: string) => ({
    id,
    nombre: (await deps.areas.obtener(id))?.nombre ?? '',
  });

  const vistas: DerivacionVista[] = [];
  for (const d of derivaciones) {
    vistas.push({
      ...d,
      areaOrigen: await area(d.areaOrigenId),
      areaDestino: await area(d.areaDestinoId),
      responsable: { nombreUsuario: usuario(d.responsableId), rol: d.responsableRol },
      recibida:
        d.recibidaEn && d.recibidaPor ? { en: d.recibidaEn, por: usuario(d.recibidaPor) } : null,
      cerrada:
        d.cerradaEn && d.cerradaPor && d.cerradaPorDerivacionId
          ? {
              en: d.cerradaEn,
              por: usuario(d.cerradaPor),
              porDerivacionId: d.cerradaPorDerivacionId,
            }
          : null,
      documento: documento
        ? {
            nombre: documento.nombreOriginal,
            tamanoBytes: documento.tamanoBytes,
            huella: documento.sha256.toString('hex'),
          }
        : null,
    });
  }
  return vistas;
}
