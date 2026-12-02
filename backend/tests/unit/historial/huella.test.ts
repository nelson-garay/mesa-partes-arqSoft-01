// T018 — Huella encadenada del historial (research D3; data-model.md › evento.hash, evento.hash_anterior).
import { createHash } from 'node:crypto';
import {
  HASH_INICIAL,
  calcularHuella,
  contenidoCanonico,
  type ContenidoEvento,
} from '../../../src/modules/historial/domain/huella.js';

const evento: ContenidoEvento = {
  secuencia: 1n,
  id: '0193a5c2-7a10-7c3e-9f00-0123456789ab',
  fechaHora: new Date('2026-12-01T13:45:30.123Z'),
  actorTipo: 'SISTEMA',
  actorId: null,
  actorNombreUsuario: null,
  actorRol: null,
  actorAreaId: null,
  actorAreaNombre: null,
  accion: 'AREA_CREADA',
  entidadTipo: 'AREA',
  entidadId: '0193a5c2-7a10-7c3e-9f00-00000000000a',
  entidadEtiqueta: 'Tecnologías de la Información',
  detalle: { nuevo: { nombre: 'Tecnologías de la Información', estado: 'ACTIVA' } },
  eventoCorregidoId: null,
};

test('el JSON canónico sigue RFC 8785: claves ordenadas y sin espacios', () => {
  expect(contenidoCanonico(evento)).toBe(
    '{"accion":"AREA_CREADA","actor_area_id":null,"actor_area_nombre":null,"actor_id":null,' +
      '"actor_nombre_usuario":null,"actor_rol":null,"actor_tipo":"SISTEMA",' +
      '"detalle":{"nuevo":{"estado":"ACTIVA","nombre":"Tecnologías de la Información"}},' +
      '"entidad_etiqueta":"Tecnologías de la Información",' +
      '"entidad_id":"0193a5c2-7a10-7c3e-9f00-00000000000a","entidad_tipo":"AREA",' +
      '"evento_corregido_id":null,"fecha_hora":"2026-12-01T13:45:30.123Z",' +
      '"id":"0193a5c2-7a10-7c3e-9f00-0123456789ab","secuencia":"1"}',
  );
});

test('el JSON canónico no depende del orden de las claves del detalle', () => {
  const a = { ...evento, detalle: { b: 1, a: { y: 2, x: 1 } } };
  const b = { ...evento, detalle: { a: { x: 1, y: 2 }, b: 1 } };
  expect(contenidoCanonico(a)).toBe(contenidoCanonico(b));
});

test('el hash anterior del primer evento son 32 bytes en cero', () => {
  expect(HASH_INICIAL).toHaveLength(32);
  expect([...HASH_INICIAL].every((b) => b === 0)).toBe(true);
});

test('hash = SHA-256(hash_anterior ‖ JCS(evento))', () => {
  const esperado = createHash('sha256')
    .update(Buffer.alloc(32))
    .update(Buffer.from(contenidoCanonico(evento), 'utf8'))
    .digest();
  expect(calcularHuella(HASH_INICIAL, evento).equals(esperado)).toBe(true);
});

test('la huella encadena: cambia si cambia el hash anterior o cualquier dato del evento', () => {
  const h1 = calcularHuella(HASH_INICIAL, evento);
  const siguiente = { ...evento, secuencia: 2n, id: '0193a5c2-7a10-7c3e-9f00-0123456789ac' };
  const h2 = calcularHuella(h1, siguiente);

  expect(calcularHuella(Buffer.alloc(32, 1), siguiente).equals(h2)).toBe(false);
  expect(calcularHuella(h1, { ...siguiente, accion: 'AREA_EDITADA' }).equals(h2)).toBe(false);
  expect(calcularHuella(h1, { ...siguiente, detalle: { otro: true } }).equals(h2)).toBe(false);
  expect(
    calcularHuella(h1, { ...siguiente, fechaHora: new Date('2026-12-01T13:45:30.124Z') }).equals(
      h2,
    ),
  ).toBe(false);
  expect(calcularHuella(h1, siguiente).equals(h2)).toBe(true);
});
