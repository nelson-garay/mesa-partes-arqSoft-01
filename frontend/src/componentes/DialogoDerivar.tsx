/**
 * Diálogo para derivar (T079, T120; 003, historias 1 y 3; FR-001 a FR-005). Sirve al ingreso (Mesa
 * de Partes) y a un área que deriva lo que recibió: la preparación dice desde cuál. El área sugerida viene
 * preseleccionada y se puede cambiar. El aviso de área sin personal activo no impide derivar
 * (propuesta, pendiente de validación). La clave de idempotencia es una por diálogo, de modo que
 * repetir la confirmación no deriva dos veces.
 */
import { useEffect, useId, useState, type SyntheticEvent } from 'react';
import { apiDerivacion, type Finalidad, type Preparacion } from '../api/derivacion';
import { NOMBRES_DE_FINALIDAD } from '../etiquetas-derivacion';
import { nuevaClave } from './clave-idempotencia';
import MensajeError from './MensajeError';

export interface PropiedadesDialogoDerivar {
  expedienteId: string;
  alDerivar: (nombreArea: string) => void;
  alCerrar: () => void;
}

const MOTIVOS: Record<string, string> = {
  EXPEDIENTE_YA_DERIVADO: 'El expediente ya fue derivado.',
  SIN_PERMISO_DERIVAR: 'Su área o su rol no permiten derivar este expediente.',
  RECEPCION_NO_CONFIRMADA: 'Confirme la recepción antes de derivar el expediente.',
};

export default function DialogoDerivar({
  expedienteId,
  alDerivar,
  alCerrar,
}: PropiedadesDialogoDerivar) {
  const [preparacion, setPreparacion] = useState<Preparacion | null>(null);
  const [areaId, setAreaId] = useState('');
  const [finalidad, setFinalidad] = useState<Finalidad | ''>('');
  const [indicaciones, setIndicaciones] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [clave] = useState(nuevaClave);
  const [error, setError] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState(false);
  const idTitulo = useId();

  useEffect(() => {
    let vigente = true;
    apiDerivacion.preparacion(expedienteId).then(
      (p) => {
        if (!vigente) return;
        setPreparacion(p);
        setAreaId(p.areaSugerida?.id ?? '');
      },
      (e: unknown) => {
        if (vigente) setError(e);
      },
    );
    return () => {
      vigente = false;
    };
  }, [expedienteId]);

  const area = preparacion?.areasActivas.find((a) => a.id === areaId);

  async function confirmar(e: SyntheticEvent) {
    e.preventDefault();
    const texto = indicaciones.trim();
    if (!area || !finalidad || !texto) {
      setError(['Elija el área de destino y la finalidad, y escriba las indicaciones.']);
      return;
    }
    setError(null);
    setOcupado(true);
    try {
      const documento = archivo ? await apiDerivacion.subirDocumento(archivo) : null;
      await apiDerivacion.derivar(expedienteId, clave, {
        ...(preparacion?.desdeDerivacionId
          ? { desdeDerivacionId: preparacion.desdeDerivacionId }
          : {}),
        destinos: [{ areaId: area.id, finalidad, indicaciones: texto }],
        ...(documento ? { documentoTemporalId: documento.id } : {}),
      });
      alDerivar(area.nombre);
    } catch (fallo) {
      setError(fallo);
      setOcupado(false);
    }
  }

  const cancelar = (
    <button type="button" className="secundario" disabled={ocupado} onClick={alCerrar}>
      Cancelar
    </button>
  );

  return (
    <div className="dialogo" role="dialog" aria-labelledby={idTitulo}>
      <h2 id={idTitulo}>Derivar {preparacion?.codigo ?? 'expediente'}</h2>
      <MensajeError error={error} />
      {preparacion && !preparacion.puedeDerivar && (
        <p>{MOTIVOS[preparacion.motivoNoPuede ?? ''] ?? 'No se puede derivar este expediente.'}</p>
      )}
      {!preparacion?.puedeDerivar ? (
        <div className="acciones">{cancelar}</div>
      ) : (
        <form onSubmit={(e) => void confirmar(e)}>
          {preparacion.revisionPendiente && (
            <p className="ayuda">Al derivar, el ingreso quedará marcado como revisado.</p>
          )}
          <label htmlFor="d-area">Área de destino</label>
          <select id="d-area" required value={areaId} onChange={(e) => setAreaId(e.target.value)}>
            <option value="">Elija un área</option>
            {preparacion.areasActivas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </select>
          {areaId !== '' && areaId === preparacion.areaSugerida?.id && (
            <p className="ayuda">Es el área sugerida por el tipo de trámite; puede cambiarla.</p>
          )}
          {preparacion.avisoSugerencia === 'SIN_SUGERENCIA_FUERA_DE_CATALOGO' && (
            <p className="ayuda">El documento no está en el catálogo: elija el área de destino.</p>
          )}
          {preparacion.avisoSugerencia === 'AREA_SUGERIDA_INACTIVA' && (
            <p className="ayuda">El área sugerida está desactivada: elija otra.</p>
          )}
          {area?.personalActivo === 0 && (
            <p className="ayuda">
              Aviso: esta área no tiene personal activo. Puede derivar de todos modos.
            </p>
          )}

          <label htmlFor="d-finalidad">Finalidad</label>
          <select
            id="d-finalidad"
            required
            value={finalidad}
            onChange={(e) => setFinalidad(e.target.value as Finalidad | '')}
          >
            <option value="">Elija la finalidad</option>
            {preparacion.finalidadesPermitidas.map((f) => (
              <option key={f} value={f}>
                {NOMBRES_DE_FINALIDAD[f]}
              </option>
            ))}
          </select>

          <label htmlFor="d-indicaciones">Indicaciones</label>
          <textarea
            id="d-indicaciones"
            required
            maxLength={2000}
            rows={4}
            value={indicaciones}
            onChange={(e) => setIndicaciones(e.target.value)}
          />

          <label htmlFor="d-documento">Documento de derivación (opcional)</label>
          <input
            id="d-documento"
            type="file"
            accept="application/pdf,application/zip,.pdf,.zip"
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          />
          <p className="ayuda">PDF o ZIP de hasta 10 MB.</p>

          <div className="acciones">
            <button type="submit" disabled={ocupado}>
              Confirmar derivación
            </button>
            {cancelar}
          </div>
        </form>
      )}
    </div>
  );
}
