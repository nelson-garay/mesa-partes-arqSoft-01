/**
 * Configuración del backend (T022): lee y valida con zod las variables de `.env.example`.
 * Una variable vacía cuenta como ausente y toma su valor por defecto. Si falta un secreto o un
 * valor no es válido, el proceso no arranca y el mensaje dice qué variable corregir.
 */
import { z } from 'zod';

z.config(z.locales.es());

const vacioComoAusente = (env: NodeJS.ProcessEnv): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (par): par is [string, string] => par[1] !== undefined && par[1] !== '',
    ),
  );

const entero = (porDefecto: number, minimo = 1, maximo = Number.MAX_SAFE_INTEGER) =>
  z.coerce.number().int().min(minimo).max(maximo).default(porDefecto);

/** Secreto de 32 bytes en base64 (`openssl rand -base64 32`), obligatorio (research D6, D13). */
const secreto32 = (nombre: string) =>
  z
    .string({ error: `Falta ${nombre} (genérelo con: openssl rand -base64 32)` })
    .refine((v) => Buffer.from(v, 'base64').length === 32, {
      message: `${nombre} debe tener 32 bytes en base64 (openssl rand -base64 32)`,
    });

const booleano = (porDefecto: boolean) =>
  z
    .enum(['true', 'false'], { error: 'Debe ser true o false' })
    .default(porDefecto ? 'true' : 'false');

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Clases de los documentos "fuera del catálogo" (002); shared no importa a Recepción. */
const CLASES_FUERA_DEL_CATALOGO = ['OFICIO', 'DOCUMENTO_EXTERNO', 'DENUNCIA', 'OTRO'] as const;

/** "1-5" o "1,3,5" (1 = lunes … 7 = domingo). */
function diasDeAtencion(texto: string): number[] | null {
  const rango = /^([1-7])-([1-7])$/.exec(texto);
  const dias = rango
    ? Array.from(
        { length: Number(rango[2]) - Number(rango[1]) + 1 },
        (_, i) => Number(rango[1]) + i,
      )
    : texto.split(',').map((d) => Number(d.trim()));
  return dias.length > 0 && dias.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)
    ? dias
    : null;
}

/** El formato del código tiene {AAAA} y {N…} exactamente una vez cada uno (research D4). */
const formatoCodigo = (f: string) =>
  (f.match(/\{AAAA\}/g) ?? []).length === 1 && (f.match(/\{N+\}/g) ?? []).length === 1;

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  NIVEL_REGISTRO: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  PUERTO: entero(3000, 1, 65535),

  DB_SERVIDOR: z.string().default('postgres'),
  DB_PUERTO: entero(5432, 1, 65535),
  DB_NOMBRE: z.string().default('mesa_partes'),
  DB_APP_PASSWORD: z.string({
    error: 'Falta DB_APP_PASSWORD (contraseña del rol app_mesa_partes)',
  }),
  DB_MIGRADOR_PASSWORD: z.string().optional(),

  REDIS_URL: z.string().default('redis://redis:6379'),

  SESION_INACTIVIDAD_MINUTOS: entero(30),
  SESION_DURACION_MAXIMA_HORAS: entero(12),
  RATE_LIMIT_SESION: entero(30),
  BLOQUEO_INTENTOS: entero(5),
  BLOQUEO_MINUTOS: entero(15),

  CONTRASENA_MINIMO: entero(15, 8, 128),
  ARGON2_MEMORIA_KIB: entero(19456, 8192),
  ARGON2_ITERACIONES: entero(2),

  HISTORIAL_VERIFICACION_CRON: z.string().default('0 2 * * *'),
  HISTORIAL_ANCLA_RUTA: z.string().default('/datos/historial/anclas.log'),

  DOMINIO: z.string().default('localhost'),
  ORIGEN_PERMITIDO: z.url({ protocol: /^https?$/ }).optional(),

  PERF_SIEMBRA: z.enum(['0', '1']).default('0'),

  // --- 002: Recepción y Notificaciones (T035) ---
  SECRETO_VERIFICACION: secreto32('SECRETO_VERIFICACION'),
  CLAVE_CIFRADO_NOTIFICACIONES: secreto32('CLAVE_CIFRADO_NOTIFICACIONES'),
  SMTP_SERVIDOR: z.string().optional(),
  SMTP_PUERTO: entero(587, 1, 65535),
  SMTP_SEGURO: booleano(false),
  SMTP_USUARIO: z.string().optional(),
  SMTP_CLAVE: z.string().optional(),
  CORREO_REMITENTE: z.string().default('mesa-partes@localhost'),
  NOTIFICACION_REINTENTOS: entero(7, 0, 20),
  NOTIFICACION_ESPERA_SEGUNDOS: entero(360),
  NOTIFICACION_ESPERA_MAXIMA_SEGUNDOS: entero(21_600),
  // Envíos simultáneos del worker de correos (research D7).
  NOTIFICACIONES_CONCURRENCIA: entero(3),
  VERIFICACION_CODIGO_MINUTOS: entero(10),
  VERIFICACION_INTENTOS: entero(5),
  TOKEN_ENVIO_MINUTOS: entero(60),
  ADJUNTO_MAXIMO_MB: entero(10, 1, 1024),
  ENVIO_MAXIMO_MB: entero(30, 1, 4096),
  ZIP_DESCOMPRIMIDO_MAXIMO_MB: entero(50, 1, 4096),
  ZIP_ARCHIVOS_MAXIMO: entero(50, 1, 10_000),
  ADJUNTO_TEMPORAL_HORAS: entero(2),
  CODIGO_EXPEDIENTE_FORMATO: z
    .string()
    .default('EXP-{AAAA}-{NNNNNN}')
    .refine(formatoCodigo, { message: 'Debe tener {AAAA} y {N…} (p. ej., EXP-{AAAA}-{NNNNNN})' }),
  FECHA_PRESENTACION_MODO: z.enum(['MISMA_FECHA', 'SIGUIENTE_DIA_HABIL']).default('MISMA_FECHA'),
  HORARIO_ATENCION_DIAS: z
    .string()
    .default('1-5')
    .refine((v) => diasDeAtencion(v) !== null, { message: 'Use "1-5" o "1,3,5" (1 = lunes)' }),
  HORARIO_ATENCION_INICIO: z.string().regex(HORA, 'Use HH:MM').default('08:00'),
  HORARIO_ATENCION_FIN: z.string().regex(HORA, 'Use HH:MM').default('16:00'),
  RATE_LIMIT_PUBLICO_CODIGOS_IP: entero(10),
  RATE_LIMIT_PUBLICO_CODIGOS_CORREO: entero(3),
  RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP: entero(30),
  RATE_LIMIT_PUBLICO_ADJUNTOS_IP: entero(60),
  RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN: entero(20),
  RATE_LIMIT_PUBLICO_ENVIOS_IP: entero(10),
  RATE_LIMIT_PUBLICO_CARGO_IP: entero(20),
  AVISO_DATOS_RUTA: z.string().default('/app/config/aviso-finalidad-datos.txt'),
  AVISO_DATOS_VALIDADO: booleano(false),
  DOCUMENTOS_VERIFICACION_CRON: z.string().default('0 3 * * 0'),

  // --- 003: Derivación (T013, research D8) ---
  DERIVACION_CONOCIMIENTO_CONFIRMA: booleano(true),
  DERIVACION_CONOCIMIENTO_DERIVA: booleano(false),
  DERIVACION_ATENCION_SIMULTANEA: booleano(false),
  DERIVACION_CLASES_COMUNICACION: z
    .string()
    .default('OFICIO,DOCUMENTO_EXTERNO')
    .transform((v) => v.split(',').map((clase) => clase.trim()))
    .pipe(
      z.array(
        z.enum(CLASES_FUERA_DEL_CATALOGO, {
          error: `Use una lista separada por comas de: ${CLASES_FUERA_DEL_CATALOGO.join(', ')}`,
        }),
      ),
    ),
  // FR-030 está PENDIENTE: no hay cómo comprobar que un expediente está completo (research D8).
  DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS: booleano(false).refine((v) => v === 'false', {
    message:
      'La regla está PENDIENTE: falta definir cómo se comprueba que un expediente está ' +
      'completo (FR-030). Use false.',
  }),

  // --- 005: Respuesta, consulta y archivo (T005, research D10). Valores iniciales PENDIENTES. ---
  CONSULTA_CODIGO_INTENTOS: entero(5),
  CONSULTA_CODIGO_VENTANA_MINUTOS: entero(15),
  CONSULTA_CODIGO_BLOQUEO_MINUTOS: entero(15),
  CONSULTA_ORIGEN_INTENTOS: entero(20),
  CONSULTA_ORIGEN_VENTANA_MINUTOS: entero(60),
  CONSULTA_ORIGEN_BLOQUEO_MINUTOS: entero(60),
  CONSULTA_LIMPIEZA_CRON: z.string().default('15 * * * *'),
  // Solo se implementa la competencia por atención vigente (FR-001, D-03 PENDIENTE).
  RESPUESTA_COMPETENCIA: z
    .string()
    .default('ATENCION_VIGENTE')
    .refine((v) => v === 'ATENCION_VIGENTE', {
      message:
        'La regla de competencia está PENDIENTE: solo se admite ATENCION_VIGENTE hasta que el ' +
        'instituto defina otra (FR-001).',
    }),
  // FR-010: exigir la conformidad del voucher está PENDIENTE de la definición del instituto.
  RESPUESTA_EXIGE_CONFORMIDAD: booleano(false).refine((v) => v === 'false', {
    message:
      'La regla está PENDIENTE: el instituto aún no define si la respuesta exige la conformidad ' +
      'del voucher (FR-010). Use false.',
  }),
  ARCHIVO_EXIGE_RESPUESTA: booleano(false),
  RESPUESTA_AVISO_URL: z.string().optional(),
  // 004 (FR-038): tope técnico de archivos por subsanación; no es una regla institucional.
  SUBSANACION_MAX_ARCHIVOS: entero(10, 1, 20),
});

export interface Config {
  entorno: 'development' | 'production' | 'test';
  nivelRegistro: string;
  puerto: number;
  db: {
    servidor: string;
    puerto: number;
    nombre: string;
    claveApp: string;
    claveMigrador?: string;
  };
  redisUrl: string;
  sesion: { inactividadMinutos: number; duracionMaximaHoras: number; limitePorIp: number };
  bloqueo: { intentos: number; minutos: number };
  contrasena: { minimo: number; argon2: { memoriaKib: number; iteraciones: number } };
  historial: { verificacionCron: string; anclaRuta: string };
  dominio: string;
  origenPermitido: string;
  perfSiembra: boolean;
  /** Correo saliente (ADR-013). `servidor` vacío: cuenta institucional pendiente. */
  correo: {
    servidor?: string;
    puerto: number;
    seguro: boolean;
    usuario?: string;
    clave?: string;
    remitente: string;
  };
  notificaciones: {
    reintentos: number;
    esperaSegundos: number;
    esperaMaximaSegundos: number;
    concurrencia: number;
    claveCifrado: Buffer;
  };
  recepcion: ConfigRecepcion;
  derivacion: ConfigDerivacion;
  respuestas: ConfigRespuestas;
  observaciones: ConfigObservaciones;
  consulta: ConfigConsulta;
  archivo: ConfigArchivo;
}

/** Reglas configurables de las observaciones (004; ADR-029, FR-038). */
export interface ConfigObservaciones {
  /** Enlace que lleva el aviso al administrado: el mismo de las respuestas (sin variable nueva). */
  avisoUrl: string;
  /** FR-038: máximo de archivos por subsanación; límite técnico configurable. */
  maxArchivos: number;
}

/** Reglas configurables de las respuestas del área (research D10). */
export interface ConfigRespuestas {
  /** FR-001: única regla implementada. */
  competencia: 'ATENCION_VIGENTE';
  /** FR-010: solo se admite false. */
  exigeConformidad: boolean;
  /** FR-006: enlace que lleva el aviso al administrado. */
  avisoUrl: string;
}

/** Límites de intentos fallidos de la consulta pública (FR-017, research D2 y D10). */
export interface LimiteConsulta {
  intentos: number;
  ventanaMinutos: number;
  bloqueoMinutos: number;
}

export interface ConfigConsulta {
  codigo: LimiteConsulta;
  origen: LimiteConsulta;
  limpiezaCron: string;
}

export interface ConfigArchivo {
  /** FR-020: exigir al menos una respuesta del área antes de archivar. */
  exigeRespuesta: boolean;
}

/** Reglas configurables de la derivación (research D8). Todas PENDIENTES de validación. */
export interface ConfigDerivacion {
  /** FR-015: el área que recibe para conocimiento confirma la recepción. */
  conocimientoConfirma: boolean;
  /** FR-016: una derivación de conocimiento recibida habilita derivar. */
  conocimientoDeriva: boolean;
  /** FR-017: más de un área de atención a la vez. */
  atencionSimultanea: boolean;
  /** FR-024: clases de documento que admiten varios destinos. */
  clasesComunicacion: ('OFICIO' | 'DOCUMENTO_EXTERNO' | 'DENUNCIA' | 'OTRO')[];
  /** FR-030: solo se admite false. */
  exigeDocumentosCompletos: boolean;
}

/** Valores de Recepción (T035). Todos los no confirmados están pendientes de validación. */
export interface ConfigRecepcion {
  secretoVerificacion: Buffer;
  codigoFormato: string;
  fechaPresentacionModo: 'MISMA_FECHA' | 'SIGUIENTE_DIA_HABIL';
  horario: { dias: number[]; inicio: string; fin: string };
  adjuntoMaximoMb: number;
  envioMaximoMb: number;
  zipDescomprimidoMaximoMb: number;
  zipArchivosMaximo: number;
  adjuntoTemporalHoras: number;
  verificacion: { codigoMinutos: number; intentos: number; tokenMinutos: number };
  limites: {
    codigosIp: number;
    codigosCorreo: number;
    confirmacionesIp: number;
    adjuntosIp: number;
    adjuntosToken: number;
    enviosIp: number;
    cargoIp: number;
  };
  avisoDatos: { ruta: string; validado: boolean };
  documentosVerificacionCron: string;
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const resultado = esquema.safeParse(vacioComoAusente(env));
  if (!resultado.success) {
    const detalle = resultado.error.issues
      .map((i) => `  - ${i.path.join('.') || '(raíz)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Configuración inválida. Revise las variables de entorno:\n${detalle}`);
  }
  const v = resultado.data;
  // Salvaguarda (ADR-013): el servidor de correo de pruebas nunca se usa en producción.
  if (v.NODE_ENV === 'production' && v.SMTP_SERVIDOR?.trim().toLowerCase() === 'mailpit') {
    throw new Error(
      'Configuración inválida: SMTP_SERVIDOR=mailpit en producción. Mailpit es el servidor de ' +
        'correo de PRUEBAS (docker-compose.pruebas.yml) y no entrega correos; configure la ' +
        'cuenta SMTP institucional.',
    );
  }
  return {
    entorno: v.NODE_ENV,
    nivelRegistro: v.NIVEL_REGISTRO,
    puerto: v.PUERTO,
    db: {
      servidor: v.DB_SERVIDOR,
      puerto: v.DB_PUERTO,
      nombre: v.DB_NOMBRE,
      claveApp: v.DB_APP_PASSWORD,
      ...(v.DB_MIGRADOR_PASSWORD === undefined ? {} : { claveMigrador: v.DB_MIGRADOR_PASSWORD }),
    },
    redisUrl: v.REDIS_URL,
    sesion: {
      inactividadMinutos: v.SESION_INACTIVIDAD_MINUTOS,
      duracionMaximaHoras: v.SESION_DURACION_MAXIMA_HORAS,
      limitePorIp: v.RATE_LIMIT_SESION,
    },
    bloqueo: { intentos: v.BLOQUEO_INTENTOS, minutos: v.BLOQUEO_MINUTOS },
    contrasena: {
      minimo: v.CONTRASENA_MINIMO,
      argon2: { memoriaKib: v.ARGON2_MEMORIA_KIB, iteraciones: v.ARGON2_ITERACIONES },
    },
    historial: {
      verificacionCron: v.HISTORIAL_VERIFICACION_CRON,
      anclaRuta: v.HISTORIAL_ANCLA_RUTA,
    },
    dominio: v.DOMINIO,
    origenPermitido: v.ORIGEN_PERMITIDO ?? `https://${v.DOMINIO}`,
    perfSiembra: v.PERF_SIEMBRA === '1',
    correo: {
      ...(v.SMTP_SERVIDOR === undefined ? {} : { servidor: v.SMTP_SERVIDOR }),
      puerto: v.SMTP_PUERTO,
      seguro: v.SMTP_SEGURO === 'true',
      ...(v.SMTP_USUARIO === undefined ? {} : { usuario: v.SMTP_USUARIO }),
      ...(v.SMTP_CLAVE === undefined ? {} : { clave: v.SMTP_CLAVE }),
      remitente: v.CORREO_REMITENTE,
    },
    notificaciones: {
      reintentos: v.NOTIFICACION_REINTENTOS,
      esperaSegundos: v.NOTIFICACION_ESPERA_SEGUNDOS,
      esperaMaximaSegundos: v.NOTIFICACION_ESPERA_MAXIMA_SEGUNDOS,
      concurrencia: v.NOTIFICACIONES_CONCURRENCIA,
      claveCifrado: Buffer.from(v.CLAVE_CIFRADO_NOTIFICACIONES, 'base64'),
    },
    recepcion: {
      secretoVerificacion: Buffer.from(v.SECRETO_VERIFICACION, 'base64'),
      codigoFormato: v.CODIGO_EXPEDIENTE_FORMATO,
      fechaPresentacionModo: v.FECHA_PRESENTACION_MODO,
      horario: {
        dias: diasDeAtencion(v.HORARIO_ATENCION_DIAS)!,
        inicio: v.HORARIO_ATENCION_INICIO,
        fin: v.HORARIO_ATENCION_FIN,
      },
      adjuntoMaximoMb: v.ADJUNTO_MAXIMO_MB,
      envioMaximoMb: v.ENVIO_MAXIMO_MB,
      zipDescomprimidoMaximoMb: v.ZIP_DESCOMPRIMIDO_MAXIMO_MB,
      zipArchivosMaximo: v.ZIP_ARCHIVOS_MAXIMO,
      adjuntoTemporalHoras: v.ADJUNTO_TEMPORAL_HORAS,
      verificacion: {
        codigoMinutos: v.VERIFICACION_CODIGO_MINUTOS,
        intentos: v.VERIFICACION_INTENTOS,
        tokenMinutos: v.TOKEN_ENVIO_MINUTOS,
      },
      limites: {
        codigosIp: v.RATE_LIMIT_PUBLICO_CODIGOS_IP,
        codigosCorreo: v.RATE_LIMIT_PUBLICO_CODIGOS_CORREO,
        confirmacionesIp: v.RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP,
        adjuntosIp: v.RATE_LIMIT_PUBLICO_ADJUNTOS_IP,
        adjuntosToken: v.RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN,
        enviosIp: v.RATE_LIMIT_PUBLICO_ENVIOS_IP,
        cargoIp: v.RATE_LIMIT_PUBLICO_CARGO_IP,
      },
      avisoDatos: { ruta: v.AVISO_DATOS_RUTA, validado: v.AVISO_DATOS_VALIDADO === 'true' },
      documentosVerificacionCron: v.DOCUMENTOS_VERIFICACION_CRON,
    },
    derivacion: {
      conocimientoConfirma: v.DERIVACION_CONOCIMIENTO_CONFIRMA === 'true',
      conocimientoDeriva: v.DERIVACION_CONOCIMIENTO_DERIVA === 'true',
      atencionSimultanea: v.DERIVACION_ATENCION_SIMULTANEA === 'true',
      clasesComunicacion: v.DERIVACION_CLASES_COMUNICACION,
      // La validación ya rechazó `true`.
      exigeDocumentosCompletos: false,
    },
    respuestas: {
      // La validación ya rechazó cualquier otro valor.
      competencia: 'ATENCION_VIGENTE',
      exigeConformidad: false,
      avisoUrl: v.RESPUESTA_AVISO_URL ?? `https://${v.DOMINIO}/seguimiento`,
    },
    observaciones: {
      avisoUrl: v.RESPUESTA_AVISO_URL ?? `https://${v.DOMINIO}/seguimiento`,
      maxArchivos: v.SUBSANACION_MAX_ARCHIVOS,
    },
    consulta: {
      codigo: {
        intentos: v.CONSULTA_CODIGO_INTENTOS,
        ventanaMinutos: v.CONSULTA_CODIGO_VENTANA_MINUTOS,
        bloqueoMinutos: v.CONSULTA_CODIGO_BLOQUEO_MINUTOS,
      },
      origen: {
        intentos: v.CONSULTA_ORIGEN_INTENTOS,
        ventanaMinutos: v.CONSULTA_ORIGEN_VENTANA_MINUTOS,
        bloqueoMinutos: v.CONSULTA_ORIGEN_BLOQUEO_MINUTOS,
      },
      limpiezaCron: v.CONSULTA_LIMPIEZA_CRON,
    },
    archivo: { exigeRespuesta: v.ARCHIVO_EXIGE_RESPUESTA === 'true' },
  };
}
