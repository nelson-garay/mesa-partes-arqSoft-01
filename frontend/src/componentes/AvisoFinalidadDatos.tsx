/**
 * Aviso de finalidad del tratamiento de los datos personales (FR-019, Ley N.° 29733). Se muestra
 * ANTES de pedir los datos. El texto sale del servidor (archivo que edita el instituto); mientras
 * no esté validado, lleva la marca "Texto pendiente de validación institucional" (Principio III).
 */
import { useEffect, useState } from 'react';
import { apiPublico, type AvisoDatos } from '../api/publico';

export const MARCA_PENDIENTE = 'Texto pendiente de validación institucional';

export default function AvisoFinalidadDatos() {
  const [aviso, setAviso] = useState<AvisoDatos | null>(null);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    let vigente = true;
    apiPublico
      .aviso()
      .then((a) => vigente && setAviso(a))
      .catch(() => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <section
      className="aviso-finalidad"
      aria-label="Aviso de finalidad del tratamiento de los datos personales"
    >
      <h3>Finalidad del tratamiento de sus datos</h3>
      {aviso?.pendienteValidacion && <p className="marca-pendiente">{MARCA_PENDIENTE}</p>}
      {aviso?.texto.split(/\n{2,}/).map((parrafo, i) => (
        <p key={i}>{parrafo}</p>
      ))}
      {!aviso && !fallo && <p role="status">Cargando el aviso…</p>}
      {fallo && <p className="error">No se pudo cargar el aviso. Recargue la página.</p>}
    </section>
  );
}
