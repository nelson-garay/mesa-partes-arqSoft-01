/**
 * Comando de instalación `crear-admin-inicial` (T044, quickstart §1).
 *
 *   docker compose exec backend npm run crear-admin-inicial
 *
 * Pide el usuario, el nombre completo, el nombre del área inicial y la contraseña (oculta y
 * confirmada). La contraseña debe cumplir la política completa de FR-033; el administrador
 * deberá cambiarla en su primer ingreso (FR-032). Crea el área y el usuario y registra
 * AREA_CREADA y USUARIO_CREADO con el actor SISTEMA. Falla si ya existe un administrador.
 *
 * Sin terminal (por ejemplo, en la CI), lee los cuatro datos de la entrada estándar, uno por línea.
 */
import readline from 'node:readline/promises';
import { pino } from 'pino';
import { crearModuloAdministracion } from '../src/modules/administracion/index.js';
import { crearConsultaAcceso } from '../src/modules/derivacion/index.js';
import { crearModuloHistorial } from '../src/modules/historial/index.js';
import { cargarConfig } from '../src/shared/config.js';
import { crearPool } from '../src/shared/db/pool.js';
import { UnidadDeTrabajoPg } from '../src/shared/db/unidad-de-trabajo.js';
import {
  ContrasenaRechazadaError,
  DatosInvalidosError,
  ReglaNegocioError,
} from '../src/shared/errores.js';
import { relojDelSistema } from '../src/shared/reloj.js';

interface Datos {
  nombreUsuario: string;
  nombreCompleto: string;
  nombreArea: string;
  contrasena: string;
}

const MOTIVOS: Record<string, string> = {
  MUY_CORTA: 'es demasiado corta',
  MUY_LARGA: 'supera los 128 caracteres',
  BLOQUEADA: 'es común o contiene un término del instituto',
  IGUAL_AL_USUARIO: 'contiene el nombre de usuario',
};

function preguntarOculto(pregunta: string): Promise<string> {
  return new Promise((resolve) => {
    const entrada = process.stdin;
    process.stdout.write(pregunta);
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding('utf8');
    let valor = '';
    const alRecibir = (texto: string) => {
      for (const caracter of texto) {
        if (caracter === '\r' || caracter === '\n') {
          entrada.setRawMode(false);
          entrada.pause();
          entrada.off('data', alRecibir);
          process.stdout.write('\n');
          resolve(valor);
          return;
        }
        if (caracter === '\u0003') {
          process.stdout.write('\n');
          process.exit(130);
        }
        if (caracter === '\u007f' || caracter === '\b') {
          valor = [...valor].slice(0, -1).join('');
        } else {
          valor += caracter;
        }
      }
    };
    entrada.on('data', alRecibir);
  });
}

async function leerDeLaTerminal(): Promise<Datos> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('Creación del Administrador del sistema inicial\n');
  const nombreUsuario = await rl.question('Nombre de usuario: ');
  const nombreCompleto = await rl.question('Nombre completo: ');
  const nombreArea = await rl.question('Área inicial (p. ej., Tecnologías de la Información): ');
  rl.close();
  console.log('La contraseña debe tener 15 caracteres o más; se aceptan espacios y tildes.');
  const contrasena = await preguntarOculto('Contraseña inicial: ');
  const confirmacion = await preguntarOculto('Repita la contraseña: ');
  if (contrasena !== confirmacion) {
    console.error('Las contraseñas no coinciden.');
    process.exit(1);
  }
  return { nombreUsuario, nombreCompleto, nombreArea, contrasena };
}

async function leerDeLaEntrada(): Promise<Datos> {
  const lineas: string[] = [];
  for await (const linea of readline.createInterface({ input: process.stdin })) lineas.push(linea);
  const [nombreUsuario, nombreCompleto, nombreArea, contrasena] = lineas;
  if (
    nombreUsuario === undefined ||
    nombreCompleto === undefined ||
    nombreArea === undefined ||
    contrasena === undefined
  ) {
    console.error('Se esperaban 4 líneas: usuario, nombre completo, área y contraseña.');
    process.exit(1);
  }
  return { nombreUsuario, nombreCompleto, nombreArea, contrasena };
}

const config = cargarConfig();
const logger = pino({ level: 'warn' });
const pool = crearPool(
  {
    servidor: config.db.servidor,
    puerto: config.db.puerto,
    nombre: config.db.nombre,
    usuario: 'app_mesa_partes',
    clave: config.db.claveApp,
    maximo: 2,
  },
  logger,
);

let codigoSalida = 0;
try {
  const datos = process.stdin.isTTY ? await leerDeLaTerminal() : await leerDeLaEntrada();
  const uow = new UnidadDeTrabajoPg(pool, logger);
  const historial = crearModuloHistorial({
    pool,
    uow,
    rutaAncla: config.historial.anclaRuta,
    logger,
  });
  const acceso = crearConsultaAcceso(pool);
  const administracion = await crearModuloAdministracion({
    pool,
    uow,
    historial,
    reloj: relojDelSistema,
    logger,
    contrasena: config.contrasena,
    sesion: config.sesion,
    bloqueo: config.bloqueo,
    derivacionesPendientes: { contar: (areaId) => acceso.contarPendientesDeAccion(areaId) },
  });

  const { usuarioId, areaId } = await administracion.crearAdministradorInicial(datos);
  console.log('\nAdministrador del sistema creado.');
  console.log(`  Usuario: ${datos.nombreUsuario.trim()} (id ${usuarioId})`);
  console.log(`  Área:    ${datos.nombreArea.trim()} (id ${areaId})`);
  console.log('En su primer ingreso deberá cambiar la contraseña.');
} catch (error) {
  codigoSalida = 1;
  if (error instanceof ContrasenaRechazadaError) {
    console.error(
      `\nLa contraseña no se aceptó: ${error.motivos.map((m) => MOTIVOS[m] ?? m).join('; ')}. ` +
        `Mínimo: ${error.minimo} caracteres.`,
    );
  } else if (error instanceof DatosInvalidosError || error instanceof ReglaNegocioError) {
    console.error(`\nNo se creó el administrador: ${error.message}`);
  } else {
    console.error('\nError inesperado al crear el administrador:', error);
  }
} finally {
  await pool.end();
}
process.exit(codigoSalida);
