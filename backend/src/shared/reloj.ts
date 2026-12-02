/**
 * Puerto `Reloj` (T024): la hora del servidor (Principio V, America/Lima por la variable TZ).
 * Los casos de uso lo reciben por inyección, así las pruebas fijan la hora sin esperar.
 */
export interface Reloj {
  ahora(): Date;
}

export const relojDelSistema: Reloj = {
  ahora: () => new Date(),
};
