/**
 * Campo de contraseña con candado a la izquierda y un botón a la derecha para mostrar u ocultar
 * lo escrito. La etiqueta es el único elemento con la palabra "Contraseña" asociado al input: el
 * botón se llama "Mostrar lo escrito" / "Ocultar lo escrito" para no chocar con getByLabel.
 */
import { useState, type ChangeEventHandler, type InputHTMLAttributes } from 'react';

type PropsInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'>;

interface Props extends PropsInput {
  id: string;
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  /** Texto de la etiqueta visible; por defecto "Contraseña". */
  etiqueta?: string;
}

const ATRIBUTOS_ICONO = {
  'aria-hidden': true,
  focusable: 'false',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function IconoCandado() {
  return (
    <svg {...ATRIBUTOS_ICONO} className="login-icono">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function IconoOjo({ tachado }: { tachado: boolean }) {
  return (
    <svg {...ATRIBUTOS_ICONO} className="login-icono">
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {tachado && <path d="M4 4l16 16" />}
    </svg>
  );
}

export default function CampoContrasena({ id, value, onChange, etiqueta, ...resto }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor={id}>{etiqueta ?? 'Contraseña'}</label>
      <div className="login-campo">
        <IconoCandado />
        <input
          {...resto}
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
        />
        <button
          type="button"
          className="login-ojo"
          aria-label={visible ? 'Ocultar lo escrito' : 'Mostrar lo escrito'}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          <IconoOjo tachado={visible} />
        </button>
      </div>
    </>
  );
}
