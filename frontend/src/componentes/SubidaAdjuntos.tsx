/**
 * Subida de adjuntos (FR-005, FR-007; research D1, D10). Un archivo por petición: cada uno se
 * valida por su contenido y se avisa archivo por archivo; los aceptados se conservan aunque otro
 * se rechace. El token de envío viene del asistente y no se guarda en ningún otro lado.
 */
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { apiPublico, type AdjuntoTemporal, type ClaseAdjunto } from '../api/publico';
import { mensajeDeRechazo } from './motivos-archivo';

type SubirArchivo = (
  clase: ClaseAdjunto,
  archivo: File,
  alAvanzar: (fraccion: number) => void,
) => Promise<AdjuntoTemporal>;

interface Props {
  /** Token de envío del portal público; el personal sube con su sesión y no lo necesita. */
  token?: string;
  /** Cómo se sube un archivo; por defecto, el portal público con `token`. */
  subirArchivo?: SubirArchivo;
  /** Ingreso presencial: el operador sube documentos DIGITALIZADOS y, si lo trae, el voucher. */
  personal?: boolean;
  /** El trámite tiene costo: el voucher de pago es obligatorio (FR-005). */
  conVoucher: boolean;
  adjuntos: AdjuntoTemporal[];
  onCambio: (adjuntos: AdjuntoTemporal[]) => void;
  /** Avisa si hay una subida en curso: el asistente no debe dejar continuar mientras tanto. */
  onSubiendo?: (subiendo: boolean) => void;
}

type ClaseSubida = ClaseAdjunto;

const NOMBRES_CLASE: Record<string, string> = {
  SOLICITUD: 'Solicitud o documento principal',
  DOCUMENTO: 'Documento adicional',
  VOUCHER: 'Voucher de pago',
  DIGITALIZADO: 'Documento digitalizado',
};

const tamano = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default function SubidaAdjuntos({
  token,
  subirArchivo,
  personal = false,
  conVoucher,
  adjuntos,
  onCambio,
  onSubiendo,
}: Props) {
  const [errores, setErrores] = useState<Array<{ nombre: string; mensaje: string }>>([]);
  const [subiendo, setSubiendo] = useState<Array<{ nombre: string; fraccion: number }>>([]);
  // Varios archivos seguidos: cada subida parte de la lista más reciente.
  const actuales = useRef(adjuntos);
  actuales.current = adjuntos;

  const hayCurso = subiendo.length > 0;
  useEffect(() => {
    onSubiendo?.(hayCurso);
    return () => onSubiendo?.(false);
  }, [hayCurso, onSubiendo]);

  async function subir(clase: ClaseSubida, evento: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(evento.target.files ?? []);
    evento.target.value = '';
    setErrores([]);
    for (const archivo of archivos) {
      setSubiendo((s) => [...s, { nombre: archivo.name, fraccion: 0 }]);
      try {
        const alAvanzar = (fraccion: number) =>
          setSubiendo((s) => s.map((x) => (x.nombre === archivo.name ? { ...x, fraccion } : x)));
        const nuevo = subirArchivo
          ? await subirArchivo(clase, archivo, alAvanzar)
          : await apiPublico.subirAdjunto(
              token ?? '',
              clase as Exclude<ClaseAdjunto, 'DIGITALIZADO'>,
              archivo,
              alAvanzar,
            );
        actuales.current = [...actuales.current, nuevo];
        onCambio(actuales.current);
      } catch (e) {
        setErrores((lista) => [...lista, { nombre: archivo.name, mensaje: mensajeDeRechazo(e) }]);
      } finally {
        setSubiendo((s) => s.filter((x) => x.nombre !== archivo.name));
      }
    }
  }

  const campo = (clase: ClaseSubida, etiqueta: string, id: string) => (
    <>
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        type="file"
        accept="application/pdf,application/zip,.pdf,.zip"
        multiple={clase !== 'VOUCHER'}
        onChange={(e) => void subir(clase, e)}
      />
    </>
  );

  return (
    <div>
      <p className="ayuda">Se aceptan archivos PDF o ZIP de hasta 10 MB cada uno.</p>
      {personal ? (
        <>
          {campo('DIGITALIZADO', 'Documentos digitalizados (PDF o ZIP)', 'adjunto-digitalizado')}
          {conVoucher && campo('VOUCHER', 'Voucher de pago (si lo presenta)', 'adjunto-voucher')}
        </>
      ) : (
        <>
          {campo('SOLICITUD', 'Solicitud o documento principal (PDF o ZIP)', 'adjunto-solicitud')}
          {campo('DOCUMENTO', 'Documentos adicionales (opcional)', 'adjunto-documento')}
          {conVoucher &&
            campo(
              'VOUCHER',
              'Voucher de pago (obligatorio: este trámite tiene costo)',
              'adjunto-voucher',
            )}
        </>
      )}

      {subiendo.length > 0 && (
        <ul className="adjuntos" aria-label="Subiendo">
          {subiendo.map((s) => (
            <li key={s.nombre}>
              Subiendo {s.nombre}… <progress max={1} value={s.fraccion} />
            </li>
          ))}
        </ul>
      )}

      {errores.length > 0 && (
        <div className="error" role="alert">
          {errores.map((e, i) => (
            <p key={i}>
              <strong>{e.nombre}:</strong> {e.mensaje}
            </p>
          ))}
        </div>
      )}

      {adjuntos.length > 0 && (
        <ul className="adjuntos" aria-label="Archivos adjuntados">
          {adjuntos.map((a) => (
            <li key={a.id}>
              <span>{a.nombre}</span>{' '}
              <span className="ayuda">
                ({NOMBRES_CLASE[a.clase] ?? a.clase}, {tamano(a.tamanoBytes)})
              </span>{' '}
              <button
                type="button"
                className="secundario"
                aria-label={`Quitar ${a.nombre}`}
                onClick={() => onCambio(adjuntos.filter((x) => x.id !== a.id))}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
