/**
 * Tabla común (T101): una fila por elemento, con encabezados y un título accesible (caption).
 * Si no hay elementos, muestra el texto indicado.
 */
import type { ReactNode } from 'react';

export interface Columna<T> {
  titulo: string;
  celda: (fila: T) => ReactNode;
}

export interface PropiedadesTabla<T> {
  titulo: string;
  columnas: Columna<T>[];
  filas: T[];
  clave: (fila: T) => string;
  vacia?: string;
}

export default function Tabla<T>({ titulo, columnas, filas, clave, vacia }: PropiedadesTabla<T>) {
  return (
    <table className="tabla">
      <caption className="solo-lectores">{titulo}</caption>
      <thead>
        <tr>
          {columnas.map((c) => (
            <th key={c.titulo} scope="col">
              {c.titulo}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {filas.length === 0 ? (
          <tr>
            <td colSpan={columnas.length}>{vacia ?? 'No hay registros.'}</td>
          </tr>
        ) : (
          filas.map((fila) => (
            <tr key={clave(fila)}>
              {columnas.map((c) => (
                <td key={c.titulo}>{c.celda(fila)}</td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
