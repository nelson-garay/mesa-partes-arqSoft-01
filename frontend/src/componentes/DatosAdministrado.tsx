/**
 * Datos del administrado (FR-003, FR-019). Incluye arriba el aviso de finalidad del tratamiento.
 * Solo quien presenta un "Otro documento" puede indicar que lo hace en nombre de una entidad: en
 * ese caso se piden la razón social y el RUC juntos.
 */
import type { TipoDocumentoIdentidad } from '../api/publico';
import AvisoFinalidadDatos from './AvisoFinalidadDatos';
import type { DatosFormulario } from './datos-administrado';

interface Props {
  valor: DatosFormulario;
  onCambio: (valor: DatosFormulario) => void;
  permiteEntidad: boolean;
}

const TIPOS: Array<[TipoDocumentoIdentidad, string]> = [
  ['DNI', 'DNI'],
  ['CE', 'Carné de extranjería'],
  ['PASAPORTE', 'Pasaporte'],
];

export default function DatosAdministrado({ valor, onCambio, permiteEntidad }: Props) {
  const cambiar = <K extends keyof DatosFormulario>(campo: K, v: DatosFormulario[K]) =>
    onCambio({ ...valor, [campo]: v });

  return (
    <>
      <AvisoFinalidadDatos />
      <label htmlFor="tipo-documento">Tipo de documento de identidad</label>
      <select
        id="tipo-documento"
        value={valor.tipoDocumento}
        onChange={(e) => cambiar('tipoDocumento', e.target.value as TipoDocumentoIdentidad)}
      >
        {TIPOS.map(([codigo, nombre]) => (
          <option key={codigo} value={codigo}>
            {nombre}
          </option>
        ))}
      </select>
      <label htmlFor="numero-documento">Número de documento</label>
      <input
        id="numero-documento"
        autoComplete="off"
        value={valor.numeroDocumento}
        onChange={(e) => cambiar('numeroDocumento', e.target.value)}
      />
      <label htmlFor="nombres">Nombres</label>
      <input
        id="nombres"
        autoComplete="given-name"
        maxLength={100}
        value={valor.nombres}
        onChange={(e) => cambiar('nombres', e.target.value)}
      />
      <label htmlFor="apellidos">Apellidos</label>
      <input
        id="apellidos"
        autoComplete="family-name"
        maxLength={100}
        value={valor.apellidos}
        onChange={(e) => cambiar('apellidos', e.target.value)}
      />
      <label htmlFor="telefono">Teléfono (opcional)</label>
      <input
        id="telefono"
        type="tel"
        autoComplete="tel"
        value={valor.telefono}
        onChange={(e) => cambiar('telefono', e.target.value)}
      />
      {permiteEntidad && (
        <>
          <label className="casilla">
            <input
              type="checkbox"
              checked={valor.esEntidad}
              onChange={(e) => cambiar('esEntidad', e.target.checked)}
            />
            Presento en nombre de una entidad
          </label>
          {valor.esEntidad && (
            <>
              <label htmlFor="razon-social">Razón social</label>
              <input
                id="razon-social"
                maxLength={200}
                value={valor.razonSocial}
                onChange={(e) => cambiar('razonSocial', e.target.value)}
              />
              <label htmlFor="ruc">RUC</label>
              <input
                id="ruc"
                inputMode="numeric"
                maxLength={11}
                value={valor.ruc}
                onChange={(e) => cambiar('ruc', e.target.value)}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
