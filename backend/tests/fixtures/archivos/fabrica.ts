// Fábrica de archivos de prueba para la validación de adjuntos (T011, research D1).
//
// Todo se genera EN MEMORIA: no hay binarios en el repositorio, y cada archivo deja ver en el
// código exactamente qué tiene de raro. Hay dos generadores propios:
//
// - `pdfCrudo`: escribe un PDF objeto por objeto (con su tabla xref), para poder poner a mano
//   lo que una biblioteca no dejaría (un /Encrypt falso, nombres escapados como /J#61vaScript,
//   acciones /Launch…).
// - `zip`: escribe un ZIP entrada por entrada, para poder marcar una entrada como cifrada o
//   declarar en la cabecera tamaños falsos.
//
// Los PDF "bien hechos" (válido y con formulario) se generan con @cantoo/pdf-lib, la misma
// biblioteca que usará el validador.
import { constants, crc32, createDeflateRaw, deflateRawSync, deflateSync } from 'node:zlib';
import { PDFDocument } from '@cantoo/pdf-lib';

// ------------------------------------------------------------------------------ PDF crudos

const PAGINA_A4 = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>';

/**
 * PDF mínimo con una página (objetos 1 a 3: catálogo, páginas y página).
 * `catalogoExtra` se agrega dentro del diccionario del catálogo; `objetos` van desde el 4 en
 * adelante; `trailerExtra` se agrega al tráiler.
 */
export function pdfCrudo(
  opciones: { catalogoExtra?: string; objetos?: string[]; trailerExtra?: string } = {},
): Buffer {
  const cuerpos = [
    `<< /Type /Catalog /Pages 2 0 R ${opciones.catalogoExtra ?? ''} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGINA_A4,
    ...(opciones.objetos ?? []),
  ];
  const partes: Buffer[] = [Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const desplazamientos: number[] = [];
  let posicion = partes[0]!.length;
  cuerpos.forEach((cuerpo, i) => {
    desplazamientos.push(posicion);
    const objeto = Buffer.from(`${i + 1} 0 obj\n${cuerpo}\nendobj\n`, 'latin1');
    partes.push(objeto);
    posicion += objeto.length;
  });
  const xref = [
    'xref',
    `0 ${cuerpos.length + 1}`,
    '0000000000 65535 f ',
    ...desplazamientos.map((d) => `${String(d).padStart(10, '0')} 00000 n `),
  ].join('\n');
  const trailer =
    `\ntrailer\n<< /Size ${cuerpos.length + 1} /Root 1 0 R ${opciones.trailerExtra ?? ''} >>\n` +
    `startxref\n${posicion}\n%%EOF\n`;
  partes.push(Buffer.from(xref + trailer, 'latin1'));
  return Buffer.concat(partes);
}

/** PDF con la cabecera correcta pero sin estructura: no se puede analizar (PDF_ILEGIBLE). */
export function pdfDanado(): Buffer {
  return Buffer.from(
    '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 9 0 R\nesto no es un PDF',
    'latin1',
  );
}

/** PDF con /Encrypt en el tráiler (PDF_PROTEGIDO). El diccionario es del cifrado estándar RC4. */
export function pdfCifrado(): Buffer {
  const cero32 = '0'.repeat(64);
  return pdfCrudo({
    objetos: [`<< /Filter /Standard /V 1 /R 2 /O <${cero32}> /U <${cero32}> /P -4 >>`],
    trailerExtra: `/Encrypt 4 0 R /ID [<${'ab'.repeat(16)}> <${'ab'.repeat(16)}>]`,
  });
}

/** JavaScript que corre al abrir el PDF: /OpenAction con /S /JavaScript y /JS. */
export function pdfConJavaScript(): Buffer {
  return pdfCrudo({ catalogoExtra: '/OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >>' });
}

/**
 * El mismo JavaScript, pero con los nombres escapados en hexadecimal (#61 = "a", #53 = "S"):
 * /J#61vaScript es /JavaScript y /J#53 es /JS. Una búsqueda de texto en los bytes no lo ve; el
 * validador debe comparar los nombres YA decodificados.
 */
export function pdfConJavaScriptEscapado(): Buffer {
  return pdfCrudo({ catalogoExtra: '/OpenAction << /S /J#61vaScript /J#53 (app.alert\\(1\\)) >>' });
}

/** Acción que abre otro programa al abrir el PDF (/S /Launch). */
export function pdfConLaunch(): Buffer {
  return pdfCrudo({ catalogoExtra: '/OpenAction << /S /Launch /F (calc.exe) >>' });
}

/** Archivo incrustado: /Names → /EmbeddedFiles, un /Filespec con /EF y el /EmbeddedFile. */
export function pdfConArchivoIncrustado(): Buffer {
  const contenido = 'hola';
  return pdfCrudo({
    catalogoExtra: '/Names << /EmbeddedFiles << /Names [(datos.txt) 4 0 R] >> >>',
    objetos: [
      '<< /Type /Filespec /F (datos.txt) /EF << /F 5 0 R >> >>',
      `<< /Type /EmbeddedFile /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    ],
  });
}

// ------------------------------------------------------------------- PDF con la biblioteca

/** PDF válido de una página, generado con @cantoo/pdf-lib. */
export async function pdfValido(texto = 'Solicitud de prueba'): Promise<Buffer> {
  const documento = await PDFDocument.create();
  documento.addPage([595, 842]).drawText(texto, { x: 72, y: 760, size: 14 });
  return Buffer.from(await documento.save());
}

/** PDF con un formulario (/AcroForm) y un campo de texto, SIN JavaScript: se acepta. */
export async function pdfConFormulario(): Promise<Buffer> {
  const documento = await PDFDocument.create();
  const pagina = documento.addPage([595, 842]);
  const campo = documento.getForm().createTextField('nombres');
  campo.addToPage(pagina, { x: 72, y: 700, width: 300, height: 24 });
  return Buffer.from(await documento.save());
}

/**
 * JavaScript dentro de un *object stream* comprimido (PDF 1.5): el catálogo, con su /OpenAction,
 * va dentro de un /ObjStm con FlateDecode, y la tabla de referencias es un stream /XRef. Así
 * "/JavaScript" no aparece en los bytes del archivo; solo se ve después de que la biblioteca
 * descomprime y analiza el documento. Se arma a mano porque @cantoo/pdf-lib 2.11.1 no escribe
 * object streams aunque se le pida (`useObjectStreams`).
 */
export function pdfConJavaScriptEnObjectStream(): Buffer {
  const NL = '\n';
  // Objetos 1 (catálogo), 2 (páginas) y 3 (página), todos dentro del object stream 4.
  const internos = [
    '<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGINA_A4,
  ];
  let cuerpo = '';
  const posiciones: number[] = [];
  for (const objeto of internos) {
    posiciones.push(cuerpo.length);
    cuerpo += objeto + NL;
  }
  const cabecera = internos.map((_, i) => `${i + 1} ${posiciones[i]}`).join(' ') + ' ';
  const comprimido = deflateSync(Buffer.from(cabecera + cuerpo, 'latin1'));

  const texto = (t: string) => Buffer.from(t, 'latin1');
  const partes: Buffer[] = [texto('%PDF-1.7' + NL + '%\xE2\xE3\xCF\xD3' + NL)];
  const posObjStm = partes[0]!.length;
  partes.push(
    texto(
      `4 0 obj${NL}<< /Type /ObjStm /N 3 /First ${cabecera.length} /Filter /FlateDecode ` +
        `/Length ${comprimido.length} >>${NL}stream${NL}`,
    ),
    comprimido,
    texto(`${NL}endstream${NL}endobj${NL}`),
  );
  const posXref = partes.reduce((suma, b) => suma + b.length, 0);

  // Entradas de la tabla /XRef con /W [1 4 2]: tipo, campo 2 (desplazamiento u objeto), campo 3.
  const fila = (tipo: number, campo2: number, campo3: number) => {
    const b = Buffer.alloc(7);
    b.writeUInt8(tipo, 0);
    b.writeUInt32BE(campo2, 1);
    b.writeUInt16BE(campo3, 5);
    return b;
  };
  const filas = Buffer.concat([
    fila(0, 0, 0xffff),
    fila(2, 4, 0), // objeto 1: en el object stream 4, índice 0
    fila(2, 4, 1),
    fila(2, 4, 2),
    fila(1, posObjStm, 0), // objeto 4: el object stream
    fila(1, posXref, 0), // objeto 5: la tabla /XRef
  ]);
  partes.push(
    texto(`5 0 obj${NL}<< /Type /XRef /Size 6 /W [1 4 2] /Root 1 0 R /Length ${filas.length} >>`),
    texto(`${NL}stream${NL}`),
    filas,
    texto(`${NL}endstream${NL}endobj${NL}startxref${NL}${posXref}${NL}%%EOF${NL}`),
  );
  return Buffer.concat(partes);
}

/** Un PDF válido de `megabytes` MB, rellenado con comentarios tras %%EOF (sigue siendo legible). */
export async function pdfDeTamano(megabytes: number): Promise<Buffer> {
  const base = await pdfValido();
  const total = Math.round(megabytes * 1024 * 1024);
  const relleno = Buffer.alloc(Math.max(0, total - base.length), 0x20);
  if (relleno.length > 0) relleno[0] = 0x25; // "%": el relleno es un comentario
  return Buffer.concat([base, relleno]);
}

// ----------------------------------------------------------------------- Otros archivos

/** Ejecutable de Windows (firma "MZ") con nombre .pdf: el tipo real es application/x-msdownload. */
export function ejecutableRenombrado(): Buffer {
  const cabecera = Buffer.alloc(512, 0);
  cabecera.write('MZ', 0, 'latin1');
  cabecera.writeUInt32LE(0x80, 0x3c); // desplazamiento de la cabecera PE
  cabecera.write('PE\0\0', 0x80, 'latin1');
  return cabecera;
}

// --------------------------------------------------------------------------------- ZIP

export interface EntradaZip {
  nombre: string;
  contenido: Buffer;
  /** Marca la entrada como cifrada (bit 0 de las banderas). El contenido no se cifra de verdad. */
  cifrada?: boolean;
  /** Guarda sin comprimir (método 0) en vez de deflate (método 8). */
  sinComprimir?: boolean;
}

/** Entrada ya comprimida, para las *zip bombs* (que no se pueden tener descomprimidas). */
interface EntradaPreparada {
  nombre: string;
  datos: Buffer;
  metodo: 0 | 8;
  crc: number;
  tamanoReal: number;
  /** Tamaño descomprimido que se DECLARA en las cabeceras (puede mentir). */
  tamanoDeclarado: number;
  banderas: number;
}

const FECHA_DOS = ((2026 - 1980) << 9) | (12 << 5) | 2; // 2026-12-02
const HORA_DOS = 12 << 11; // 12:00

function escribirZip(entradas: EntradaPreparada[]): Buffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let desplazamiento = 0;
  for (const e of entradas) {
    const nombre = Buffer.from(e.nombre, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(e.banderas | 0x0800, 6); // 0x0800: nombre en UTF-8
    local.writeUInt16LE(e.metodo, 8);
    local.writeUInt16LE(HORA_DOS, 10);
    local.writeUInt16LE(FECHA_DOS, 12);
    local.writeUInt32LE(e.crc >>> 0, 14);
    local.writeUInt32LE(e.datos.length, 18);
    local.writeUInt32LE(e.tamanoDeclarado, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, e.datos);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(e.banderas | 0x0800, 8);
    central.writeUInt16LE(e.metodo, 10);
    central.writeUInt16LE(HORA_DOS, 12);
    central.writeUInt16LE(FECHA_DOS, 14);
    central.writeUInt32LE(e.crc >>> 0, 16);
    central.writeUInt32LE(e.datos.length, 20);
    central.writeUInt32LE(e.tamanoDeclarado, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(desplazamiento, 42);
    centrales.push(central, nombre);
    desplazamiento += local.length + nombre.length + e.datos.length;
  }
  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entradas.length, 8);
  fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, directorio, fin]);
}

/** ZIP con las entradas dadas (deflate, salvo `sinComprimir`). */
export function zip(entradas: EntradaZip[]): Buffer {
  return escribirZip(
    entradas.map((e) => {
      const metodo = e.sinComprimir ? 0 : 8;
      return {
        nombre: e.nombre,
        datos: metodo === 8 ? deflateRawSync(e.contenido) : e.contenido,
        metodo,
        crc: crc32(e.contenido),
        tamanoReal: e.contenido.length,
        tamanoDeclarado: e.contenido.length,
        banderas: e.cifrada ? 0x0001 : 0,
      };
    }),
  );
}

export async function zipValido(): Promise<Buffer> {
  return zip([
    { nombre: 'solicitud.pdf', contenido: await pdfValido('Solicitud') },
    { nombre: 'anexos/dni.pdf', contenido: await pdfValido('DNI') },
  ]);
}

export async function zipCifrado(): Promise<Buffer> {
  return zip([{ nombre: 'solicitud.pdf', contenido: await pdfValido(), cifrada: true }]);
}

export async function zipAnidado(): Promise<Buffer> {
  return zip([
    { nombre: 'solicitud.pdf', contenido: await pdfValido() },
    { nombre: 'mas-archivos.zip', contenido: await zipValido() },
  ]);
}

export async function zipConTexto(): Promise<Buffer> {
  return zip([
    { nombre: 'solicitud.pdf', contenido: await pdfValido() },
    { nombre: 'notas.txt', contenido: Buffer.from('texto plano') },
  ]);
}

/** ZIP con un PDF que tiene JavaScript: debe rechazarse nombrando esa entrada. */
export async function zipConPdfConJavaScript(): Promise<Buffer> {
  return zip([
    { nombre: 'solicitud.pdf', contenido: await pdfValido() },
    { nombre: 'anexo-con-js.pdf', contenido: pdfConJavaScript() },
  ]);
}

/** ZIP con `cantidad` PDF pequeños (el límite inicial es 50 entradas). */
export async function zipConEntradas(cantidad: number): Promise<Buffer> {
  const pdf = await pdfValido();
  return zip(
    Array.from({ length: cantidad }, (_, i) => ({ nombre: `doc-${i + 1}.pdf`, contenido: pdf })),
  );
}

// --------------------------------------------------------------------------- Zip bombs

const MB = 1024 * 1024;
let bombaComprimida: Promise<{ datos: Buffer; crc: number; tamano: number }> | undefined;

/**
 * 1 GB de ceros comprimidos con deflate, calculado una sola vez por proceso y sin tener nunca
 * el GB en memoria (se comprime 1 MB a la vez). Deflate no comprime más de ~1030:1, así que el
 * resultado pesa ~1 MB: por debajo del límite de 10 MB por archivo, para que lo detenga el
 * conteo de bytes descomprimidos y la razón de compresión, no el tamaño.
 */
function ceroComprimido(): Promise<{ datos: Buffer; crc: number; tamano: number }> {
  bombaComprimida ??= new Promise((resolver, rechazar) => {
    const bloque = Buffer.alloc(MB, 0);
    const total = 1024; // 1024 bloques de 1 MB = 1 GB
    const trozos: Buffer[] = [];
    const deflate = createDeflateRaw({ level: constants.Z_BEST_COMPRESSION });
    deflate.on('data', (t: Buffer) => trozos.push(t));
    deflate.on('error', rechazar);
    let crc = 0;
    for (let i = 0; i < total; i += 1) crc = crc32(bloque, crc);
    deflate.on('end', () => resolver({ datos: Buffer.concat(trozos), crc, tamano: total * MB }));
    (async () => {
      for (let i = 0; i < total; i += 1) {
        if (!deflate.write(bloque)) await new Promise((r) => deflate.once('drain', r));
      }
      deflate.end();
    })().catch(rechazar);
  });
  return bombaComprimida;
}

/**
 * *Zip bomb*: una entrada "informe.pdf" que se expande a 1 GB, con los tamaños REALES en la
 * cabecera. Debe rechazarse (ZIP_DEMASIADO_GRANDE) sin leer más de 50 MB descomprimidos.
 */
export async function zipBomba(): Promise<Buffer> {
  const { datos, crc, tamano } = await ceroComprimido();
  return escribirZip([
    {
      nombre: 'informe.pdf',
      datos,
      metodo: 8,
      crc,
      tamanoReal: tamano,
      tamanoDeclarado: tamano,
      banderas: 0,
    },
  ]);
}

/**
 * La misma *zip bomb*, pero la cabecera MIENTE: declara 1 KB descomprimido. Un validador que
 * confíe en los tamaños declarados la dejaría pasar; hay que contar los bytes reales.
 */
export async function zipBombaConTamanosFalsos(): Promise<Buffer> {
  const { datos, crc, tamano } = await ceroComprimido();
  return escribirZip([
    {
      nombre: 'informe.pdf',
      datos,
      metodo: 8,
      crc,
      tamanoReal: tamano,
      tamanoDeclarado: 1024,
      banderas: 0,
    },
  ]);
}
