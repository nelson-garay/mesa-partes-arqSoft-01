/**
 * Bloqueo optimista por HTTP (research D6): `GET` devuelve `ETag: "<version>"` y toda
 * modificación exige `If-Match` con ese valor. Sin la cabecera responde 428; con una versión que
 * no es la del registro, el caso de uso responde 412 (REGISTRO_MODIFICADO).
 */
import type { Request, Response } from 'express';
import { ConflictoVersionError, FaltaIfMatchError } from '../errores.js';

export function fijarEtag(res: Response, version: number): void {
  res.set('ETag', `"${version}"`);
}

/** Versión que envió el cliente en If-Match (acepta `"3"`, `W/"3"` o `3`). */
export function versionDeIfMatch(req: Request): number {
  const cabecera = req.get('If-Match');
  if (cabecera === undefined || cabecera.trim() === '') throw new FaltaIfMatchError();
  const coincidencia = /^\s*(?:W\/)?"?(\d{1,9})"?\s*$/.exec(cabecera);
  // Un valor que no es una versión nunca coincide con la del registro.
  if (!coincidencia) throw new ConflictoVersionError();
  return Number(coincidencia[1]);
}
