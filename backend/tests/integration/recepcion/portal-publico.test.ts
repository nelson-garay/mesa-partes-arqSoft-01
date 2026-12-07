// T061 — Portal público de punta a punta con Mailpit (FR-001 a FR-007, FR-011, FR-013 a FR-019,
// FR-022, FR-027; research D1, D6, D8, D10, D12; data-model.md › administrado.razon_social,
// administrado.ruc).
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import {
  administradoDePrueba,
  API,
  AVISO_RUTA_PRUEBAS,
  confirmarCodigo,
  descargarCargo,
  leerCodigo,
  obtenerToken,
  pedirCodigo,
  presentar,
  subirAdjunto,
  type ClienteDelPortal,
} from '../soporte/portal.js';
import * as f from '../../fixtures/archivos/fabrica.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let c: ClienteDelPortal;
let gratuito: TipoDePrueba;
let conCosto: TipoDePrueba;
let n = 0;
const correoNuevo = () => `ana.${++n}.${Date.now()}@correo.pe`;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  mailpit = await iniciarMailpit();
  sistema = await iniciarAplicacionDePruebas(
    base,
    {
      SMTP_SERVIDOR: mailpit.smtp.servidor,
      SMTP_PUERTO: String(mailpit.smtp.puerto),
      CORREO_REMITENTE: 'mesa-partes@pruebas.local',
      AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS,
      AVISO_DATOS_VALIDADO: 'false',
      // Esta prueba no ejerce los límites (T062 lo hace).
      RATE_LIMIT_PUBLICO_CODIGOS_IP: '1000',
      RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP: '1000',
      RATE_LIMIT_PUBLICO_ADJUNTOS_IP: '1000',
      RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN: '1000',
      RATE_LIMIT_PUBLICO_ENVIOS_IP: '1000',
      RATE_LIMIT_PUBLICO_CARGO_IP: '1000',
    },
    { tareas: true },
  );
  c = { app: sistema.app, mailpit };
  gratuito = await crearTipoDePrueba(base, { costo: '0' });
  conCosto = await crearTipoDePrueba(base, { costo: '15.00' });
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

/** Verifica un correo nuevo y sube los adjuntos; devuelve lo necesario para presentar. */
async function prepararEnvio(clases: Array<'SOLICITUD' | 'VOUCHER' | 'DOCUMENTO'> = ['SOLICITUD']) {
  const correo = correoNuevo();
  const { id, tokenEnvio } = await obtenerToken(c, correo);
  const adjuntos: string[] = [];
  for (const clase of clases) {
    const r = await subirAdjunto(
      c,
      tokenEnvio,
      clase,
      await f.pdfValido(`${clase} ${randomUUID()}`),
    );
    expect(r.status).toBe(201);
    adjuntos.push(r.body.id as string);
  }
  return { correo, verificacionId: id, tokenEnvio, adjuntos };
}

describe('catálogo y aviso', () => {
  test('el catálogo público no expone el área destino (FR-002)', async () => {
    const res = await request(sistema.app).get(`${API}/tipos-tramite`);
    expect(res.status).toBe(200);
    const tipo = (res.body as Array<Record<string, unknown>>).find(
      (t) => t.id === conCosto.tipoId,
    )!;
    expect(tipo).toMatchObject({
      nombre: conCosto.nombre,
      costo: '15.00',
      gratuito: false,
      plazoDiasHabiles: 5,
    });
    expect(Object.keys(tipo).sort()).toEqual(
      ['costo', 'gratuito', 'id', 'nombre', 'plazoDiasHabiles', 'requisitos'].sort(),
    );
    expect(JSON.stringify(res.body)).not.toContain(conCosto.areaId);
    expect(JSON.stringify(res.body)).not.toMatch(/area|registrada/i);
  });

  test('GET /publico/aviso-datos devuelve el texto del archivo, sin comentarios, y pendienteValidacion', async () => {
    const res = await request(sistema.app).get(`${API}/aviso-datos`);
    expect(res.status).toBe(200);
    expect(res.body.pendienteValidacion).toBe(true);
    const archivo = await readFile(AVISO_RUTA_PRUEBAS, 'utf8');
    const esperado = archivo
      .split(/\r?\n/)
      .filter((l) => !l.startsWith('#'))
      .join('\n')
      .trim();
    expect(res.body.texto).toBe(esperado);
    expect(res.body.texto).not.toMatch(/^#/m);
    expect(res.body.texto).toContain('PENDIENTE DE VALIDACIÓN INSTITUCIONAL');
  });
});

describe('verificación del correo', () => {
  test('el código llega a Mailpit y se confirma; el token tiene 43 caracteres', async () => {
    const correo = correoNuevo();
    await mailpit.borrarMensajes();
    const pedido = await pedirCodigo(c, correo);
    expect(pedido.status).toBe(202);
    const codigo = await leerCodigo(mailpit, correo);
    const ok = await confirmarCodigo(c, pedido.body.id, codigo);
    expect(ok.status).toBe(200);
    expect(ok.body.tokenEnvio).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test('código incorrecto (con intentos restantes), vencido y bloqueado', async () => {
    const correo = correoNuevo();
    await mailpit.borrarMensajes();
    const pedido = await pedirCodigo(c, correo);
    const codigo = await leerCodigo(mailpit, correo);
    const mal = codigo === '000000' ? '111111' : '000000';

    const primero = await confirmarCodigo(c, pedido.body.id, mal);
    expect(primero.status).toBe(422);
    expect(primero.body).toMatchObject({ codigo: 'CODIGO_INCORRECTO', intentosRestantes: 4 });
    // El intento se conserva aunque la respuesta sea un error.
    const { rows } = await base.superusuario.query(
      'SELECT intentos FROM recepcion.verificacion_correo WHERE id = $1',
      [pedido.body.id],
    );
    expect(rows[0].intentos).toBe(1);

    for (let i = 0; i < 4; i++) await confirmarCodigo(c, pedido.body.id, mal);
    const bloqueado = await confirmarCodigo(c, pedido.body.id, codigo);
    expect(bloqueado.status).toBe(422);
    expect(bloqueado.body.codigo).toBe('INTENTOS_AGOTADOS');

    // Vencido: el código sigue siendo el correcto, pero pasó su vigencia.
    const otroCorreo = correoNuevo();
    await mailpit.borrarMensajes();
    const otro = await pedirCodigo(c, otroCorreo);
    const otroCodigo = await leerCodigo(mailpit, otroCorreo);
    await base.superusuario.query(
      `UPDATE recepcion.verificacion_correo SET codigo_expira_en = now() - interval '1 minute' WHERE id = $1`,
      [otro.body.id],
    );
    const vencido = await confirmarCodigo(c, otro.body.id, otroCodigo);
    expect(vencido.status).toBe(422);
    expect(vencido.body.codigo).toBe('CODIGO_VENCIDO');
  });
});

describe('adjuntos (research D1)', () => {
  test.each([
    ['ejecutable renombrado', () => f.ejecutableRenombrado(), 'TIPO_NO_PERMITIDO'],
    ['PDF dañado', () => f.pdfDanado(), 'PDF_ILEGIBLE'],
    ['PDF protegido', () => f.pdfCifrado(), 'PDF_PROTEGIDO'],
    ['PDF con JavaScript', () => f.pdfConJavaScript(), 'PDF_CONTENIDO_ACTIVO'],
    ['ZIP cifrado', () => f.zipCifrado(), 'ZIP_CIFRADO'],
    ['ZIP con un ZIP dentro', () => f.zipAnidado(), 'ZIP_ANIDADO'],
    ['ZIP con un .txt', () => f.zipConTexto(), 'ZIP_CONTENIDO_NO_PERMITIDO'],
    ['ZIP con 51 entradas', () => f.zipConEntradas(51), 'ZIP_DEMASIADO_GRANDE'],
  ])('%s → 422 %s', async (_nombre, crear, motivo) => {
    const { tokenEnvio } = await obtenerToken(c, correoNuevo());
    const res = await subirAdjunto(c, tokenEnvio, 'SOLICITUD', await crear());
    expect(res.status).toBe(422);
    expect(res.body.motivo).toBe(motivo);
  });

  test('PDF_CONTENIDO_ACTIVO dentro de un ZIP indica la entrada', async () => {
    const { tokenEnvio } = await obtenerToken(c, correoNuevo());
    const res = await subirAdjunto(
      c,
      tokenEnvio,
      'SOLICITUD',
      await f.zipConPdfConJavaScript(),
      'a.zip',
    );
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ motivo: 'PDF_CONTENIDO_ACTIVO', entrada: 'anexo-con-js.pdf' });
  });

  test('un archivo de 11 MB es 413 ARCHIVO_MUY_GRANDE y se descarta', async () => {
    const { tokenEnvio } = await obtenerToken(c, correoNuevo());
    const res = await subirAdjunto(c, tokenEnvio, 'SOLICITUD', await f.pdfDeTamano(11));
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ motivo: 'ARCHIVO_MUY_GRANDE', maximoMb: 10 });
  });

  test('los adjuntos válidos se conservan aunque otro sea rechazado', async () => {
    const { tokenEnvio } = await obtenerToken(c, correoNuevo());
    const bueno = await subirAdjunto(c, tokenEnvio, 'SOLICITUD', await f.pdfValido('bueno'));
    expect(bueno.status).toBe(201);
    expect(bueno.body.huella).toMatch(/^[0-9a-f]{64}$/);
    const malo = await subirAdjunto(c, tokenEnvio, 'DOCUMENTO', f.pdfConJavaScript());
    expect(malo.status).toBe(422);
    const { rows } = await base.superusuario.query(
      'SELECT id FROM recepcion.adjunto_temporal WHERE id = $1 AND usado_en IS NULL',
      [bueno.body.id],
    );
    expect(rows).toHaveLength(1);
    const enDisco = await readFile(`${sistema.raizArchivos}/temporal/${bueno.body.id}`);
    expect(enDisco.length).toBe(bueno.body.tamanoBytes);
  });
});

describe('presentación', () => {
  test('trámite gratuito: 201 con código, cargo, clave y correo con el PDF', async () => {
    const e = await prepararEnvio();
    await mailpit.borrarMensajes();
    const res = await presentar(c, e.tokenEnvio, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(e.correo),
      adjuntos: e.adjuntos,
    });
    expect(res.status).toBe(201);
    expect(res.body.codigo).toMatch(/^EXP-\d{4}-\d{6}$/);
    expect(res.body.canal).toBe('VIRTUAL');
    expect(res.body.sinVoucher).toBe(false);
    expect(res.body.condiciones).toMatchObject({ costo: '0.00', gratuito: true, numeroVersion: 1 });
    expect(res.body.documentos).toHaveLength(1);
    expect(res.body.claveConsulta).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);

    const correo = await mailpit.esperarMensaje(e.correo, (m) =>
      /cargo de recepci[oó]n/i.test(m.Subject),
    );
    expect(correo.Text).toContain(res.body.claveConsulta);
    const adjuntos = await mailpit.adjuntosDe(correo);
    expect(adjuntos).toHaveLength(1);
    expect(adjuntos[0]!.contenido.subarray(0, 5).toString()).toBe('%PDF-');
  });

  test('trámite con costo y voucher: 201; sin voucher: 422 VOUCHER_OBLIGATORIO; códigos distintos', async () => {
    const sin = await prepararEnvio(['SOLICITUD']);
    const rechazado = await presentar(c, sin.tokenEnvio, {
      ingreso: { tipoTramiteId: conCosto.tipoId },
      administrado: administradoDePrueba(sin.correo),
      adjuntos: sin.adjuntos,
    });
    expect(rechazado.status).toBe(422);
    expect(rechazado.body.codigo).toBe('VOUCHER_OBLIGATORIO');

    // El mismo token sigue valiendo: se sube el voucher y se vuelve a enviar.
    const voucher = await subirAdjunto(c, sin.tokenEnvio, 'VOUCHER', await f.pdfValido('voucher'));
    const ok = await presentar(c, sin.tokenEnvio, {
      ingreso: { tipoTramiteId: conCosto.tipoId },
      administrado: administradoDePrueba(sin.correo),
      adjuntos: [...sin.adjuntos, voucher.body.id],
    });
    expect(ok.status).toBe(201);
    expect(ok.body.sinVoucher).toBe(false);

    const otro = await prepararEnvio();
    const gratis = await presentar(c, otro.tokenEnvio, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(otro.correo),
      adjuntos: otro.adjuntos,
    });
    expect(gratis.body.codigo).not.toBe(ok.body.codigo);
  });

  test('"Otro documento" con clase DENUNCIA', async () => {
    const e = await prepararEnvio(['DOCUMENTO']);
    const res = await presentar(c, e.tokenEnvio, {
      ingreso: { claseDocumento: 'DENUNCIA', asunto: 'Denuncia por acoso en el aula' },
      administrado: administradoDePrueba(e.correo),
      adjuntos: e.adjuntos,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      claseDocumento: 'DENUNCIA',
      asunto: 'Denuncia por acoso en el aula',
    });
    expect(res.body.condiciones).toBeUndefined();
  });

  test('"Otro documento" OFICIO por una entidad: razón social y RUC juntos; con uno solo, 400', async () => {
    const e = await prepararEnvio(['DOCUMENTO']);
    const solo = await presentar(c, e.tokenEnvio, {
      ingreso: { claseDocumento: 'OFICIO', asunto: 'Oficio de la entidad' },
      administrado: {
        ...administradoDePrueba(e.correo),
        entidad: { razonSocial: 'Municipalidad' },
      },
      adjuntos: e.adjuntos,
    });
    expect(solo.status).toBe(400);
    const ok = await presentar(c, e.tokenEnvio, {
      ingreso: { claseDocumento: 'OFICIO', asunto: 'Oficio de la entidad' },
      administrado: {
        ...administradoDePrueba(e.correo),
        entidad: { razonSocial: 'Municipalidad Provincial de Huamanga', ruc: '20123456789' },
      },
      adjuntos: e.adjuntos,
    });
    expect(ok.status).toBe(201);
    const { rows } = await base.superusuario.query(
      'SELECT razon_social, ruc, correo_verificado, correo FROM recepcion.administrado WHERE expediente_id = $1',
      [ok.body.id],
    );
    expect(rows[0]).toMatchObject({
      razon_social: 'Municipalidad Provincial de Huamanga',
      ruc: '20123456789',
      correo_verificado: true,
      correo: e.correo,
    });
  });

  test('un tipo desactivado entre la verificación y el envío: 409 TIPO_NO_OFRECIBLE, y el token sigue vigente', async () => {
    const tipo = await crearTipoDePrueba(base, { costo: '0' });
    const e = await prepararEnvio();
    await base.superusuario.query(
      `UPDATE administracion.tipo_tramite SET estado = 'DESACTIVADO' WHERE id = $1`,
      [tipo.tipoId],
    );
    const res = await presentar(c, e.tokenEnvio, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoDePrueba(e.correo),
      adjuntos: e.adjuntos,
    });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('TIPO_NO_OFRECIBLE');
    const otro = await presentar(c, e.tokenEnvio, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(e.correo),
      adjuntos: e.adjuntos,
    });
    expect(otro.status).toBe(201);
  });

  test('idempotencia: el segundo envío con la misma clave es 200, el mismo expediente y sin clave', async () => {
    const e = await prepararEnvio();
    const idem = randomUUID();
    const cuerpo = {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(e.correo),
      adjuntos: e.adjuntos,
    };
    const primero = await presentar(c, e.tokenEnvio, cuerpo, idem);
    const segundo = await presentar(c, e.tokenEnvio, cuerpo, idem);
    expect(primero.status).toBe(201);
    expect(segundo.status).toBe(200);
    expect(segundo.body.id).toBe(primero.body.id);
    expect(segundo.body.codigo).toBe(primero.body.codigo);
    expect(segundo.body.claveConsulta).toBeUndefined();
    expect(segundo.body.documentos).toHaveLength(1);
    const { rows } = await base.superusuario.query(
      'SELECT count(*)::int AS n FROM recepcion.expediente WHERE clave_idempotencia = $1',
      [idem],
    );
    expect(rows[0].n).toBe(1);
  });

  test('un token ya usado, con otra Idempotency-Key: 401 TOKEN_INVALIDO', async () => {
    const e = await prepararEnvio();
    const cuerpo = {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(e.correo),
      adjuntos: e.adjuntos,
    };
    expect((await presentar(c, e.tokenEnvio, cuerpo)).status).toBe(201);
    const otra = await presentar(c, e.tokenEnvio, cuerpo);
    expect(otra.status).toBe(401);
    expect(otra.body.codigo).toBe('TOKEN_INVALIDO');
  });

  test('un token inexistente o vencido es 401 antes de leer el archivo', async () => {
    const e = await prepararEnvio();
    await base.superusuario.query(
      `UPDATE recepcion.verificacion_correo SET token_expira_en = now() - interval '1 minute' WHERE id = $1`,
      [e.verificacionId],
    );
    const vencido = await subirAdjunto(c, e.tokenEnvio, 'SOLICITUD', await f.pdfValido());
    expect(vencido.status).toBe(401);
    expect(vencido.body.codigo).toBe('TOKEN_INVALIDO');
  });
});

describe('cargo con la clave', () => {
  test('con la clave correcta devuelve el PDF con la clave; con una incorrecta o inexistente, 404 idéntico', async () => {
    const e = await prepararEnvio();
    const creado = await presentar(c, e.tokenEnvio, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(e.correo),
      adjuntos: e.adjuntos,
    });
    const ok = await descargarCargo(c, creado.body.id, creado.body.claveConsulta);
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toContain('application/pdf');
    expect((ok.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    // Sin guiones y en minúsculas también sirve (se normaliza).
    const suelta = await descargarCargo(
      c,
      creado.body.id,
      (creado.body.claveConsulta as string).replaceAll('-', '').toLowerCase(),
    );
    expect(suelta.status).toBe(200);

    const mala = await request(sistema.app)
      .post(`${API}/expedientes/${creado.body.id}/cargo`)
      .set({ 'X-Requested-With': 'mesa-partes', Origin: 'https://localhost' })
      .send({ claveConsulta: '0000-0000-0000' });
    const inexistente = await request(sistema.app)
      .post(`${API}/expedientes/${randomUUID()}/cargo`)
      .set({ 'X-Requested-With': 'mesa-partes', Origin: 'https://localhost' })
      .send({ claveConsulta: creado.body.claveConsulta });
    expect(mala.status).toBe(404);
    expect(inexistente.status).toBe(404);
    expect(mala.body).toEqual(inexistente.body);
  });
});

describe('historial y registros (FR-027)', () => {
  test('no hay eventos de confirmación y ningún evento ni log contiene la clave, el código ni el token', async () => {
    const correo = correoNuevo();
    await mailpit.borrarMensajes();
    const pedido = await pedirCodigo(c, correo);
    const codigo = await leerCodigo(mailpit, correo);
    const conf = await confirmarCodigo(c, pedido.body.id, codigo);
    const token = conf.body.tokenEnvio as string;
    const adj = await subirAdjunto(c, token, 'SOLICITUD', await f.pdfValido('historial'));
    const idem = randomUUID();
    const creado = await presentar(
      c,
      token,
      {
        ingreso: { tipoTramiteId: gratuito.tipoId },
        administrado: administradoDePrueba(correo),
        adjuntos: [adj.body.id],
      },
      idem,
    );
    expect(creado.status).toBe(201);

    const { rows: acciones } = await base.superusuario.query<{ accion: string }>(
      `SELECT DISTINCT accion FROM historial.evento`,
    );
    const nombres = acciones.map((a) => a.accion);
    expect(nombres).toContain('VERIFICACION_CORREO_SOLICITADA');
    expect(nombres).toContain('EXPEDIENTE_REGISTRADO');
    expect(nombres).not.toContain('VERIFICACION_CORREO_CONFIRMADA');

    const { rows } = await base.superusuario.query<{ t: string }>(
      `SELECT detalle::text || coalesce(actor_nombre_usuario,'') || coalesce(entidad_etiqueta,'') AS t
         FROM historial.evento`,
    );
    const eventos = rows.map((r) => r.t).join(String.fromCharCode(10));
    const todo =
      eventos + String.fromCharCode(10) + sistema.registros.join(String.fromCharCode(10));
    expect(todo).not.toContain(creado.body.claveConsulta);
    expect(todo).not.toContain(creado.body.claveConsulta.replaceAll('-', ''));
    expect(todo).not.toContain(token);
    expect(todo).not.toContain(codigo);
    expect(eventos).not.toContain(correo); // en los eventos solo va enmascarado

    const { rows: registro } = await base.superusuario.query(
      `SELECT actor_tipo, actor_nombre_usuario, detalle FROM historial.evento WHERE accion = 'EXPEDIENTE_REGISTRADO' AND entidad_id = $1`,
      [creado.body.id],
    );
    expect(registro[0]).toMatchObject({
      actor_tipo: 'ADMINISTRADO',
      actor_nombre_usuario: 'DNI 12345678',
    });
    expect(registro[0].detalle.verificacionCorreo).toMatchObject({ id: pedido.body.id });
  });
});
