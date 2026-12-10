// `archivos.confirmar` de la API de Recepción (003, research D9): pasa el temporal PROPIO y vigente
// a documentos/ dentro de la transacción de quien lo llama.
import { ConfirmarAdjuntoUseCase } from '../../../src/modules/recepcion/application/confirmar-adjunto.use-case.js';
import { ReglaNegocioError } from '../../../src/shared/errores.js';
import { AdjuntosEnMemoria, reloj, relojEstado, sha, uow } from './kit-registro.js';

const USUARIO = '0192f0c0-0000-7000-8000-0000000000a1';

async function armar() {
  const adjuntos = new AdjuntosEnMemoria();
  const operaciones: string[] = [];
  const adjunto = await adjuntos.crear({
    dueno: { tipo: 'USUARIO', id: USUARIO },
    clase: 'DOCUMENTO',
    nombreOriginal: 'proveido.pdf',
    tipoMime: 'application/pdf',
    tamanoBytes: 8,
    sha256: sha(Buffer.from('%PDF-1.4')),
    expiraEn: new Date(relojEstado.ahora.getTime() + 3_600_000),
  });
  const caso = new ConfirmarAdjuntoUseCase({
    adjuntos,
    almacen: {
      enlazar: async (_id: string, ruta: string) => void operaciones.push(`enlazar:${ruta}`),
      confirmar: async (_id: string, ruta: string) => void operaciones.push(`confirmar:${ruta}`),
    },
    uow,
    reloj,
  });
  return { caso, adjuntos, adjunto, operaciones };
}

it('enlaza, marca el temporal como usado y devuelve los metadatos', async () => {
  const { caso, adjuntos, adjunto, operaciones } = await armar();
  const r = await caso.ejecutar(adjunto.id, USUARIO);
  expect(r).toMatchObject({
    nombreOriginal: 'proveido.pdf',
    tipoMime: 'application/pdf',
    tamanoBytes: 8,
  });
  expect(r.ruta).toMatch(/^documentos\/2026\/03\/[0-9a-f-]{36}$/);
  expect(r.sha256.equals(adjunto.sha256)).toBe(true);
  expect(operaciones).toEqual([`enlazar:${r.ruta}`, `confirmar:${r.ruta}`]);
  expect(adjuntos.filas.get(adjunto.id)!.usadoEn).toEqual(relojEstado.ahora);
});

it.each([
  ['de otro usuario', '0192f0c0-0000-7000-8000-0000000000a2', {}],
  ['ya usado', USUARIO, { usadoEn: new Date('2026-03-02T14:00:00Z') }],
  ['vencido', USUARIO, { expiraEn: new Date('2026-03-02T14:00:00Z') }],
])('un adjunto %s responde ADJUNTO_NO_DISPONIBLE', async (_nombre, usuario, cambios) => {
  const { caso, adjuntos, adjunto, operaciones } = await armar();
  Object.assign(adjuntos.filas.get(adjunto.id)!, cambios);
  const intento = caso.ejecutar(adjunto.id, usuario);
  await expect(intento).rejects.toBeInstanceOf(ReglaNegocioError);
  await expect(caso.ejecutar(adjunto.id, usuario)).rejects.toMatchObject({
    codigo: 'ADJUNTO_NO_DISPONIBLE',
  });
  expect(operaciones).toHaveLength(0);
});
