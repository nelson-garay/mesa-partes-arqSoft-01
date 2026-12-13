/**
 * Reglas de dependencia del backend (plan, "Reglas de dependency-cruiser").
 * Hacen cumplir la Clean Architecture por módulo (ADR-002) y el monolito modular (ADR-001,
 * C4 nivel 3, regla 2): cada módulo se usa solo a través de su index.ts.
 */
const DRIVERS = '(^|/)node_modules/(express|pg|pg-boss|redis|@redis/[^/]+|argon2)/';

/**
 * Bibliotecas de archivos, PDF y correo de la funcionalidad 002 (plan, "Decisión de estructura";
 * T008): solo pueden usarse en infrastructure o presentation, nunca en el dominio.
 */
const BIBLIOTECAS_002 = '(^|/)node_modules/(multer|file-type|@cantoo/pdf-lib|yauzl|nodemailer)/';
/** El disco: el dominio no lee ni escribe archivos (usa puertos, p. ej. AlmacenDocumentos). */
const DISCO = '^(node:)?fs(/promises)?$';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'dominio-puro',
      severity: 'error',
      comment:
        'El dominio no importa application, infrastructure ni presentation, ni otros módulos, ni drivers (express, pg, redis, pg-boss, argon2), ni las bibliotecas de archivos, PDF y correo (multer, file-type, @cantoo/pdf-lib, yauzl, nodemailer), ni node:fs.',
      from: { path: '^src/modules/([^/]+)/domain/' },
      to: {
        path: ['^src/modules/', DRIVERS, BIBLIOTECAS_002, DISCO],
        pathNot: '^src/modules/$1/domain/',
      },
    },
    {
      name: 'aplicacion-solo-dominio',
      severity: 'error',
      comment: 'La capa de aplicación no importa infrastructure, presentation, express ni pg.',
      from: { path: '^src/modules/[^/]+/application/' },
      to: {
        path: [
          '^src/modules/[^/]+/(infrastructure|presentation)/',
          '(^|/)node_modules/(express|pg)/',
        ],
      },
    },
    {
      name: 'presentacion-sin-infraestructura',
      severity: 'error',
      comment: 'La presentación no importa infrastructure ni drivers.',
      from: { path: '^src/modules/[^/]+/presentation/' },
      to: {
        path: [
          '^src/modules/[^/]+/infrastructure/',
          '(^|/)node_modules/(pg|pg-boss|redis|@redis/[^/]+|argon2)/',
        ],
      },
    },
    {
      name: 'modulos-por-index',
      severity: 'error',
      comment: 'Un módulo solo importa de otro módulo su index.ts (patrón Facade, C4 nivel 3).',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/',
        pathNot: ['^src/modules/$1/', '^src/modules/[^/]+/index\\.ts$'],
      },
    },
    // 005 (contracts/api-publica-modulos.md, «Reglas de dependency-cruiser»): entre estos módulos
    // pares no hay imports directos; se comunican por puertos inyectados en src/aplicacion.ts.
    {
      name: 'consulta-sin-respuestas',
      severity: 'error',
      comment:
        'consulta no importa de respuestas: la lectura de respuestas llega por el puerto RespuestasPublicas inyectado.',
      from: { path: '^src/modules/consulta/' },
      to: { path: '^src/modules/respuestas/' },
    },
    {
      name: 'consulta-sin-derivacion',
      severity: 'error',
      comment:
        'consulta no importa de derivacion: el seguimiento llega por el puerto SeguimientoPublico inyectado.',
      from: { path: '^src/modules/consulta/' },
      to: { path: '^src/modules/derivacion/' },
    },
    {
      name: 'respuestas-sin-derivacion',
      severity: 'error',
      comment:
        'respuestas no importa de derivacion: usa los puertos CompuertaExpediente y AccesoDeArea inyectados.',
      from: { path: '^src/modules/respuestas/' },
      to: { path: '^src/modules/derivacion/' },
    },
    {
      name: 'derivacion-sin-respuestas-ni-consulta',
      severity: 'error',
      comment: 'derivacion no importa de respuestas ni de consulta.',
      from: { path: '^src/modules/derivacion/' },
      to: { path: '^src/modules/(respuestas|consulta)/' },
    },
    // 004 (contracts/api-publica-modulos.md §6): `observaciones` NO es una hoja (otros módulos leen sus
    // hechos por puertos que aplicacion.ts inyecta), pero ninguno la importa ni ella importa a un par.
    {
      name: 'observaciones-sin-pares',
      severity: 'error',
      comment:
        'observaciones no importa de derivacion, respuestas, consulta ni reportes: usa los puertos inyectados (ADR-015, ADR-027).',
      from: { path: '^src/modules/observaciones/' },
      to: { path: '^src/modules/(derivacion|respuestas|consulta|reportes)/' },
    },
    {
      name: 'consulta-sin-observaciones',
      severity: 'error',
      comment:
        'consulta no importa de observaciones: la observación vigente y la subsanación llegan por puertos inyectados (ADR-025, ADR-028).',
      from: { path: '^src/modules/consulta/' },
      to: { path: '^src/modules/observaciones/' },
    },
    {
      name: 'derivacion-sin-observaciones',
      severity: 'error',
      comment:
        'derivacion no importa de observaciones: la condición «observado» llega por el puerto CondicionObservado (ADR-028).',
      from: { path: '^src/modules/derivacion/' },
      to: { path: '^src/modules/observaciones/' },
    },
    {
      name: 'recepcion-sin-observaciones',
      severity: 'error',
      comment:
        'recepcion no importa de observaciones: la marca de solo lectura y los documentos de subsanación entran por puertos (ADR-026, ADR-028).',
      from: { path: '^src/modules/recepcion/' },
      to: { path: '^src/modules/observaciones/' },
    },
    {
      name: 'respuestas-sin-observaciones',
      severity: 'error',
      comment: 'respuestas no importa de observaciones.',
      from: { path: '^src/modules/respuestas/' },
      to: { path: '^src/modules/observaciones/' },
    },
    // 007 (contracts/api-publica-modulos.md, ADR-018, FR-022): `reportes` es una hoja. Lee las
    // tablas de otros módulos por SQL propio (excepción declarada a la regla 3 del C4 nivel 3, que
    // esta herramienta NO detecta) pero no importa código de ellos, ni siquiera su index.ts.
    {
      name: 'reportes-sin-modulos',
      severity: 'error',
      comment:
        'reportes no importa de ningún otro módulo, ni siquiera su index.ts: todo lo ajeno le llega por un puerto que aplicacion.ts inyecta (ADR-018, FR-022).',
      from: { path: '^src/modules/reportes/' },
      to: { path: '^src/modules/', pathNot: '^src/modules/reportes/' },
    },
    {
      name: 'nadie-importa-reportes',
      severity: 'error',
      comment: 'Ningún módulo importa reportes: solo src/aplicacion.ts lo compone.',
      from: { path: '^src/modules/(?!reportes/)' },
      to: { path: '^src/modules/reportes/' },
    },
    {
      name: 'shared-no-conoce-modulos',
      severity: 'error',
      comment: 'src/shared no importa nada de src/modules.',
      from: { path: '^src/shared/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'sin-ciclos',
      severity: 'error',
      comment: 'No se permiten dependencias circulares.',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js', '.json'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
