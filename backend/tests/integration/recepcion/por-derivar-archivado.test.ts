// T084 — Recepción con el archivo (005, FR-021, FR-025): la lista «por derivar» excluye los expedientes
// archivados antes de derivarse, y marcar revisado se niega si el expediente está archivado. La
// marca solo se escribe una vez y el expediente no cambia en nada más (FR-024).
import { iniciarEscenarioConsulta, type EscenarioConsulta } from '../consulta/soporte.js';
import { archivar, listarBandeja, marcarRevisado } from '../soporte/personal.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const codigos = (res: { body: { elementos: Array<{ codigo: string }> } }) =>
  res.body.elementos.map((x) => x.codigo);

test('«por derivar» no lista un expediente archivado por Mesa de Partes; «todos» sí', async () => {
  const vivo = await e.ingreso();
  const archivado = await e.ingreso();
  expect((await archivar(e.operador, archivado.id, 'Oficio informativo.')).status).toBe(201);

  const porDerivar = await listarBandeja(e.operador, {
    canal: 'TODOS',
    revision: 'TODOS',
    derivacion: 'PENDIENTE',
    tamanoPagina: 100,
  });
  expect(porDerivar.status).toBe(200);
  expect(codigos(porDerivar)).toContain(vivo.codigo);
  expect(codigos(porDerivar)).not.toContain(archivado.codigo);

  const todos = await listarBandeja(e.operador, {
    canal: 'TODOS',
    revision: 'TODOS',
    derivacion: 'TODOS',
    tamanoPagina: 100,
  });
  expect(codigos(todos)).toEqual(expect.arrayContaining([vivo.codigo, archivado.codigo]));
});

test('marcar revisado se niega con 409 EXPEDIENTE_ARCHIVADO si está archivado', async () => {
  const ingreso = await e.ingreso();
  // Un ingreso presencial no es virtual: sin archivar, el motivo es otro.
  expect((await marcarRevisado(e.operador, ingreso.id)).body.codigo).toBe('NO_ES_VIRTUAL');
  await archivar(e.operador, ingreso.id, 'Oficio informativo.');
  const res = await marcarRevisado(e.operador, ingreso.id);
  expect(res.status).toBe(409);
  expect(res.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
});

test('la marca es de una sola escritura y el resto del expediente no cambia', async () => {
  const ingreso = await e.ingreso();
  const antes = (
    await e.base.superusuario.query('SELECT * FROM recepcion.expediente WHERE id = $1', [
      ingreso.id,
    ])
  ).rows[0];
  await archivar(e.operador, ingreso.id, 'Oficio informativo.');
  const despues = (
    await e.base.superusuario.query('SELECT * FROM recepcion.expediente WHERE id = $1', [
      ingreso.id,
    ])
  ).rows[0];
  expect(despues.archivado_en).not.toBeNull();
  expect({ ...despues, archivado_en: null, archivado_por: null }).toEqual({
    ...antes,
    archivado_en: null,
    archivado_por: null,
  });
  // Cambiarla después (por quien sea) la rechaza el disparador.
  await expect(
    e.base.superusuario.query(
      'UPDATE recepcion.expediente SET archivado_en = now() WHERE id = $1',
      [ingreso.id],
    ),
  ).rejects.toMatchObject({ message: expect.stringContaining('ya está registrado') });
});
