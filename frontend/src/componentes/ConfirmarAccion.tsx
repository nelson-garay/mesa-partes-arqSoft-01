/**
 * Botón con confirmación (T101): antes de una acción con consecuencias (p. ej., desactivar un
 * usuario y cerrar sus sesiones) pregunta y explica qué pasará. Solo al confirmar se ejecuta.
 */
import { useId, useState } from 'react';

export interface PropiedadesConfirmarAccion {
  etiqueta: string;
  pregunta: string;
  detalle?: string;
  alConfirmar: () => Promise<void> | void;
  deshabilitado?: boolean;
}

export default function ConfirmarAccion({
  etiqueta,
  pregunta,
  detalle,
  alConfirmar,
  deshabilitado,
}: PropiedadesConfirmarAccion) {
  const [abierta, setAbierta] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const idPregunta = useId();
  const idDetalle = useId();

  async function confirmar() {
    setTrabajando(true);
    try {
      await alConfirmar();
    } finally {
      setTrabajando(false);
      setAbierta(false);
    }
  }

  if (!abierta) {
    return (
      <button type="button" onClick={() => setAbierta(true)} disabled={deshabilitado}>
        {etiqueta}
      </button>
    );
  }
  return (
    <div
      className="confirmacion"
      role="alertdialog"
      aria-labelledby={idPregunta}
      aria-describedby={detalle ? idDetalle : undefined}
    >
      <p id={idPregunta}>
        <strong>{pregunta}</strong>
      </p>
      {detalle && <p id={idDetalle}>{detalle}</p>}
      <div className="acciones">
        <button type="button" onClick={() => void confirmar()} disabled={trabajando}>
          Confirmar
        </button>
        <button
          type="button"
          className="secundario"
          onClick={() => setAbierta(false)}
          disabled={trabajando}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
