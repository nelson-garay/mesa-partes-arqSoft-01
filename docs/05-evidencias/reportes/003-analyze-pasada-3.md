# Análisis de consistencia, pasada 3: spec 003 (T188)

**Fecha**: 2026-12-09 · **Alcance**: `spec.md`, `plan.md`, `tasks.md` (con T175 a T189), `contracts/`,
`quickstart.md`, la documentación de diseño (`docs/`) y el código de
`backend/src/modules/derivacion/` y sus pruebas. Es una lectura **sin modificar nada**: ningún
hallazgo se corrigió; cada uno espera la decisión del responsable. Las únicas ediciones de esta
sesión están en T159 y T160 (documentación de diseño y C4 contrastada con el código) y se listan
al final.

**Resultado**: 0 críticas, 0 altas, **3 medias**, **9 bajas**. Nada impide el cierre salvo la
decisión sobre la historia 5 y las corridas con Docker que faltan.

## Seguimiento (2026-12-09, después de tu decisión)

| Hallazgo | Estado |
|---|---|
| M1 (historia 5) | **Resuelto por decisión**: DIFERIDA en spec, plan, tasks y quickstart |
| M2 (sin corridas con Docker) | Abierto (T165). Se agregó `seguridad.test.ts`, también sin ejecutar |
| M3 (texto libre del motivo) | **Riesgo aceptado**, con aviso en pantalla, límite verificado y constancia en `checklists/seguridad.md` |
| B1 (nota vieja del contrato) | **Corregido** |
| B2 (`clasesComunicacion`) | **Explicado** y conservado; ver `003-tdd-seguridad-y-diferida.md` |
| B3, B4, B5 (FR-008, CSRF, eventos) | **Pruebas agregadas** (CSRF y eventos en verde; FR-008 sin ejecutar) |
| B7 (README, T158) | **Hecho** |
| B9 (`npm audit`) | **Corregido el dato**: 24 moderadas, 2 de producción |
| B6, B8 | B6 ya corregido en T164; B8 sigue en T168 (manual) |

## Hallazgos

### Medias

| ID | Hallazgo | Dónde | Recomendación |
|---|---|---|---|
| M1 | **La historia 5 (derivación múltiple) no está implementada y la spec, el contrato y la guía la describen como disponible.** Sin ella no se cumplen FR-023 ni FR-024, ni los escenarios 20 y 21 (segunda mitad), y `DERIVACION_ATENCION_SIMULTANEA` y `DERIVACION_CLASES_COMUNICACION` no hacen nada. Hoy cualquier operación con más de un destino responde 409 `DERIVACION_MULTIPLE_NO_PERMITIDA` (`politica-derivacion.ts:76`, `:140`). La nota de las tareas ya dice que es recortable. | `spec.md` (H5, FR-023, FR-024), `quickstart.md` (20 y 21), `contracts/openapi.yaml` (`destinos`), `tasks.md` T147 a T153; ver [validacion.md](../../../specs/003-derivacion-expedientes/validacion.md) | **Decidir**: implementar T147 a T153, o dejarla fuera de forma expresa (anotar en la spec que es "diferida", y en el quickstart los escenarios 20 y 21). En `docs/` ya consta como pendiente (T159 y T160) |
| M2 | **Ninguna prueba de integración, contrato ni E2E de la 003 se ha ejecutado en las cuatro historias y el cierre.** Las pruebas existen y se leyeron, pero todo lo que pasa por PostgreSQL, HTTP y el navegador (acceso, concurrencia, atomicidad, disparadores) está sin corrida registrada. Es el mayor riesgo de la entrega. | `validacion.md`, informes `003-tdd-*` | El desarrollador ejecuta T165 con Docker (o revisa la CI) y entrega los resultados |
| M3 | **El motivo de la devolución y las indicaciones son texto libre y el motivo se guarda en el evento del historial inmutable.** Si el personal escribe datos personales, quedan sin posibilidad de borrarlos (FR-028, Principio I). No hay advertencia en pantalla ni regla. | `devolver-derivacion.use-case.ts` (evento con `motivo`), `checklists/seguridad.md` | Decidir si basta con una advertencia en el formulario ("no escriba datos personales") o si el evento guarda solo la referencia a la derivación y no el texto. Añadirlo al [documento de pendientes del instituto](003-pendientes-instituto.md) si se quiere consultar |

### Bajas

| ID | Hallazgo | Dónde | Recomendación |
|---|---|---|---|
| B1 | **`contracts/api-publica-modulos.md` conserva la nota "Estado tras la historia 1"**, que dice que `DependenciasDerivacion` no tiene `acceso` ni `logger` y que `recepcion` pide solo `expedientes` y `archivos`. El código real es `{pool, uow, historial, recepcion: Pick<'expedientes'\|'documentos'\|'archivos'>, areas, usuarios, politica, requerirRol?, subida, reloj?}`: no tiene `acceso` ni `logger` (esa parte coincide), pero `recepcion` ya pide `documentos` y la nota habla de una dependencia que se agregaría después y que no se agregó. | `contracts/api-publica-modulos.md`, línea 86 | Reescribir la nota con la interfaz real (T159 corrigió la copia equivalente del diseño). No se tocó por ser un contrato |
| B2 | **`clasesComunicacion` se lee de la configuración y ningún código la usa** (solo la usará la historia 5). | `backend/src/shared/config.ts:206`, `:332` | Aceptable mientras M1 siga abierta; si la historia 5 se recorta, quitarla o documentarla como reservada |
| B3 | **FR-008 (derivar no altera lo presentado) no tiene una prueba específica** que compare los datos del expediente antes y después. Lo sostienen los disparadores y que la 002 no expone modificaciones. | `validacion.md` (FR-008) | Añadir una prueba de integración corta (comparar el expediente antes y después de derivar) |
| B4 | **No hay una prueba de CSRF específica para una ruta de derivación.** La protección es global (`aplicacion.ts:163`) y la prueba de 001 la cubre. | `checklists/seguridad.md` | Añadir una prueba de contrato: un POST de derivación sin `X-Requested-With` responde 403 |
| B5 | **No hay una prueba que afirme que los eventos de la 003 no llevan datos del administrado**, solo la lectura del código y la consulta manual del quickstart §3. | `checklists/seguridad.md` | Añadir una comprobación en integración sobre el `detalle` de los eventos |
| B6 | **`docs/05-evidencias/README.md` decía "ADR-001 a ADR-014"** en el criterio 2; hay ADR-015. | criterio 2 | Se corrige en T164 (esta sesión) |
| B7 | **T158 (README con las variables `DERIVACION_*`, las bandejas y la restricción de descarga) sigue abierta.** Un técnico de TI no encuentra allí cómo configurar la derivación. | `tasks.md` T158, `README.md` | Hacerla; no era del bloque pedido |
| B8 | **Los tres diagramas `.drawio.svg` (clases, secuencia y componentes) siguen con el diseño anterior** hasta que se regeneren fuera de Claude Code (T168). El texto de `docs/` ya está corregido y es la referencia. | `img/clases-modulo-derivacion.drawio.svg`, `img/secuencia-derivar-expediente.drawio.svg`, `img/componentes-arquitectonicos.drawio.svg` | Regenerarlos (T168, manual) |
| B9 | **`npm audit` del backend: 24 moderadas, 0 altas** (corrección: el informe decía "2"). 22 son solo de desarrollo (`jest`, `testcontainers`) y **2 son de producción** (`glob` y `minimatch` por `node-pg-migrate`, que solo usa `npm run migrar`). La CI pasa (umbral: altas). El arreglo automático degrada `testcontainers` con ruptura. | `backend/package.json` | Decidir si se acepta hasta la siguiente actualización de dependencias |

### Comprobado y sin diferencias

- **OpenAPI**: las 12 rutas `/derivacion/*` y sus bloques son **idénticos** entre
  `specs/003-derivacion-expedientes/contracts/openapi.yaml` y `backend/openapi/openapi.yaml`
  (comparación bloque a bloque, incluida `/derivacion/operaciones/{operacionId}/documento`). La
  copia de la spec es parcial (sin `components`) por diseño.
- **Dependencias entre módulos**: `depcruise` sin violaciones (264 módulos, 1096 dependencias);
  Recepción y Administración no importan Derivación; los tres puertos de ADR-015
  (`AccesoDocumentos`, `DerivacionesPendientesDeArea`, `DocumentosExternos`) están inyectados en
  `aplicacion.ts`.
- **Estados, finalidades y variables `DERIVACION_*`**: coinciden entre la spec, el research D8 y
  D11, el código y el quickstart; `EXIGE_DOCUMENTOS_COMPLETOS=true` impide el arranque (prueba
  unitaria en verde).
- **FR-033** (documentos de derivación en la verificación periódica): implementado y con pruebas.
- **Eventos**: las acciones del historial de la 003 (`EXPEDIENTE_DERIVADO`, `DERIVACION_RECIBIDA`,
  `DERIVACION_DEVUELTA`, `DOCUMENTO_DERIVACION_INCORPORADO`, `ACCESO_DENEGADO`,
  `INGRESO_REVISADO`, `DOCUMENTO_ALTERADO`) coinciden con las del quickstart §3.
- **Hallazgos de pasadas anteriores**: no se volvieron a revisar uno por uno; sus correcciones constan en `003-tdd-correcciones-cierre.md` y `003-tdd-documentos-verificacion.md`.

## Cobertura de requisitos

| Requisito | Con tarea | Con prueba escrita | Observación |
|---|---|---|---|
| FR-001 a FR-014, FR-018 a FR-022, FR-026 a FR-028, FR-031 a FR-033 | Sí | Sí | Corrida de integración, contrato y E2E sin ejecutar (M2) |
| FR-015, FR-016, FR-017, FR-030 | Sí (valor inicial) | Sí (valor inicial) | Pendientes del instituto |
| FR-023, FR-024 | Sí (T147 a T153) | No | Sin implementar (M1) |
| FR-025, FR-029 | Puerto reservado, disparadores | Parcial | Dependen de 006 y 004 |
| SC-001, SC-002 | T167 (manual) | — | Pendientes del desarrollador |
| SC-008 | T154 a T157 y T186 | k6 medido | Preliminar; falta el servidor del instituto |

## Ediciones de esta sesión (T159 a T164, T187, T189)

Solo documentación; **ningún código de producción ni de pruebas se modificó**:

- `docs/03-diseño-de-software/diseño-interno-de-modulos.md`: árbol y tablas con
  `consulta-personal.port.ts`, `acceso-area.ts`, `vista-derivacion.ts` y
  `postgres-consulta-documentos.ts`; nota del estado de la historia 5; §6 reescrito con extractos
  del código real (entidad inmutable, repositorio, `Acceso` con `voucher`, `DependenciasDerivacion`).
- `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md`, `Nivel4-DiagramadeCodigo.md` y
  `docs/02-arquitectura-software/componentes-arquitectonicos.md`: clases e interfaces que faltaban
  y la aclaración de que la derivación a varias áreas es la historia 5.
- Documentos nuevos: `validacion.md`, `resultados-rendimiento.md`, `checklists/seguridad.md`,
  `003-pendientes-instituto.md`, `003-tdd-pulido.md` y este informe.
- `docs/05-evidencias/README.md`: criterios 2, 4, 5, 6 y 13 y el registro cronológico.

## Qué necesita una decisión del responsable

1. **M1**: ¿se implementa la historia 5 o se difiere de forma expresa?
2. **M3**: ¿advertencia en pantalla, o el evento no guarda el texto del motivo?
3. **B1, B3, B4, B5, B7**: ¿se corrigen ahora? Ninguno se tocó sin tu aprobación.
