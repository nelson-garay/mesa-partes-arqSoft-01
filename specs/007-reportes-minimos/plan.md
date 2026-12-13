# Plan de implementación: Reportes mínimos de expedientes (007)

**Rama**: `007-reportes-minimos` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Entrada**: la especificación `specs/007-reportes-minimos/spec.md` (con sus aclaraciones del 2026-12-12);
la constitución v1.1.0; `docs/`; y lo construido en [001](../001-base-administracion/plan.md),
[002](../002-recepcion-expedientes/plan.md), [003](../003-derivacion-expedientes/plan.md) y
[005](../005-respuesta-consulta-archivo/plan.md).

**Estado**: **Aprobado por el responsable el 2026-12-12** (decisiones A a H, ver «Aprobación del plan»). ADR-018 a ADR-022 pasan de borrador a **aceptados** con esa fecha.

**Marcas**: **[PROPUESTA]** decisión mía que espera su aprobación; **[SUPUESTO]** dato que no pude
comprobar; **[PENDIENTE]** depende de alguien más (docente o instituto). Nada de lo marcado
[PROPUESTA] se da por hecho.

**Plazo** **[SUPUESTO]**: el plan 005 fijó el cierre del proyecto el **martes 2026-12-15 a las 23:00**;
hoy es sábado 2026-12-12. Doy por buena esa fecha para ordenar las fases; si cambió, solo cambia el
calendario, no las decisiones.

## Resumen

Quinta funcionalidad en construirse. Da a Mesa de Partes, a las áreas, a Dirección General y al
Administrador **conteos** de expedientes por día, mes y año de ingreso y por estado actual (RF34, RF35,
HU21). Prioridad 1: reporte en pantalla con filtros. Prioridad 2: informe PDF solo para el Operador, con
evento de auditoría previo.

No crea tablas, ni estados, ni contenedores, ni dependencias. **Crea un módulo nuevo, `reportes`**, que es
una hoja: no importa de ningún otro módulo (ADR-015) y nadie lo importa salvo `aplicacion.ts`.

**Enfoque técnico** (detalle, alternativas y consecuencias en [research.md](research.md) y en los cinco
ADR de [adr/](adr/)):

- **Estados sin importar módulos** (D1, **ADR-018**): `reportes` declara un puerto de lectura. Su
  implementación es una sola consulta de solo lectura que no calcula el estado: devuelve cuántos
  expedientes hay por cada combinación de tres **hechos** (¿tiene registro de archivo?, ¿tiene alguna
  respuesta?, ¿tiene alguna derivación?). La **precedencia** (Archivado > Respondido > En trámite >
  Recibido) vive en el dominio de `reportes`, en una función de tres líneas, y una **matriz de
  equivalencia** la compara con `calcularEstado` de la consulta pública y, de extremo a extremo, con la
  respuesta real de `POST /publico/seguimiento`. Es una excepción acotada y documentada a la regla 3 del
  C4 nivel 3 (nadie lee tablas ajenas).
- **Permisos de base de datos** (D2, **ADR-019**): el mismo rol `app_mesa_partes` de todo el sistema; **no
  hace falta ningún GRANT nuevo** (ya tiene USAGE y SELECT sobre las cuatro tablas que se leen). El mínimo
  privilegio se aplica por transacción `READ ONLY`, no por un rol nuevo.
- **Rendimiento** (D3, **ADR-020**): periodo como rango sobre `recibido_en` convertido a instantes de
  Lima (sargable, a diferencia del patrón de la lista de Recepción). Las tres comprobaciones de
  existencia ya tienen índice. **Falta un índice por `recibido_en`** para los periodos cortos; es
  [PROPUESTA] **condicionada a la medición**, en una migración **013** que solo se escribe si el plan de
  consulta o k6 lo exigen (aprobado: el índice toma la 013 y la reserva de la fase 5 de la 005 pasa a la 014). Prueba k6 acotada de 2 minutos.
- **Alcance por rol en el servidor** (D4, **ADR-021**): el área del Usuario de área y de Dirección sale de
  la sesión, nunca de la petición; el filtro de área solo lo acepta el Operador; el resto responde 400.
- **PDF** (D5, **ADR-022**): `@cantoo/pdf-lib` como el cargo, puerto `GeneradorInformeReporte`, evento
  nuevo `REPORTE_EXPEDIENTES_GENERADO` **antes** de generar. **El catálogo de eventos y los tipos de
  entidad están en código, sin `CHECK` en la base: no requiere migración.**
- **Migración** (D6): la 007 **no necesita migración** para ser correcta. Si la medición pide el índice, usa la
  **013**, y la reserva de la fase 5 de la 005 (conformidad del voucher) **pasa a la 014**. Nunca se escribe una
  014 antes que la 013 (`checkOrder` está activo).

## Contexto técnico

**Lenguaje/versión**: TypeScript 5.x sobre Node.js 26 LTS (backend); TypeScript 5.x + React 19 + Vite
(frontend). Sin cambios (ADR-008).

**Dependencias principales**: las existentes (`express`, `pg`, `zod`, `@cantoo/pdf-lib` 2.11.1...).
**Ninguna nueva** (FR-019, D5).

**Almacenamiento**: PostgreSQL 18, **solo lectura** sobre `recepcion.expediente`,
`derivacion.derivacion`, `derivacion.archivo_expediente` y `respuestas.respuesta` (y, para mostrar el
nombre del área filtrada, el puerto de áreas inyectado, no una tabla). **Sin tablas ni columnas nuevas.**
Migración: ninguna obligatoria; la 013 es condicional (D3, D6). Redis: sin uso.

**Pruebas**: Jest (unitarias, integración con Testcontainers, contrato con Ajv), Jest + Testing Library,
Playwright y k6, como en 002, 003 y 005. **Este plan no ejecuta Docker ni k6.** Todo lo que dice «se
espera» sobre rendimiento es razonamiento sobre las migraciones, **sin verificar**.

**Plataforma objetivo**: la misma; sin contenedores nuevos.

**Tipo de proyecto**: aplicación web (SPA + API REST `/api/v1`, ADR-009).

**Objetivos de rendimiento**: SC-008: reporte en pantalla en menos de 5 s con el volumen de prueba. Meta
interna del plan: **p95 ≤ 2 s** sin errores con 20 usuarios durante 2 minutos (D3).

**Restricciones**:

- Hora de Lima para los periodos (sin horario de verano: UTC−5 todo el año).
- Ni nombres ni datos personales en pantalla ni en PDF (FR-013); el Administrador no recibe dato alguno
  de un expediente concreto (FR-010).
- Si no se puede registrar el evento del PDF, no se entrega (FR-020).
- Interfaz y mensajes en español; carpetas y sufijos de código en inglés; conceptos del negocio en español.

**Escala/alcance**:

- AC06: 180 000 expedientes. Derivaciones: de 1 a unas pocas por expediente. Respuestas: de 0 a 3.
- **2 rutas REST nuevas** (`GET /reportes/expedientes` y `GET /reportes/expedientes/informe`); ninguna
  de 001 a 005 cambia de contrato ([contracts/openapi.yaml](contracts/openapi.yaml)).
- **Pantallas**: una nueva («Reportes») y un enlace en la cabecera.

## Verificación constitucional

*PUERTA: debe pasar antes de la Fase 0 y volver a verificarse después de la Fase 1.*

| Principio / sección | Cómo lo cumple el plan | Antes de la Fase 0 | Después de la Fase 1 |
|---|---|---|---|
| I. Trazabilidad total | El reporte **no cambia** ningún expediente, así que no produce eventos de expediente. La única actuación nueva con efecto sobre terceros es **entregar un informe**: queda en el historial **antes** de generarlo, con quién, cuándo y con qué filtros. Ver el reporte en pantalla no se audita (decisión del usuario, FR-016, igual que las bandejas); las denegaciones por rol sí quedan como `ACCESO_DENEGADO` (mecanismo ya existente) | ✅ | ✅ |
| II. Identidad del expediente | Solo lee; ninguna columna se escribe. `recibido_en` es inmutable (trigger `expediente_protegido`) | ✅ | ✅ |
| III. Especificación primero | Todo sale de la spec. «Atendidos» y los permisos del Administrador frente a la HU21 siguen **[PENDIENTE]** y no se implementan (FR-006, FR-010). Dos decisiones del plan tocan algo ya entregado (mover `win-ansi.ts` a `shared/` y un error 503 nuevo) y **fueron aprobadas** (ver «Aprobación del plan») | ✅ | ✅ |
| IV. Protección de datos y seguridad | Solo conteos, sin datos personales; el alcance se aplica en el servidor y el área sale de la sesión (ADR-021); el rol de base de datos y sus permisos no crecen (ADR-019); la consulta corre en transacción de solo lectura; `Cache-Control: no-store` en el informe | ✅ | ✅ |
| V. Legalidad del procedimiento | No altera plazos ni estados ni crea el estado «Observado» ni «Atendido» | ✅ | ✅ |
| VI. Simplicidad operable | Sin contenedores, tablas ni dependencias; una sola consulta agregada; el PDF reutiliza la librería y el helper del cargo; el índice y la migración **no se crean por adelantado** | ✅ | ✅ |
| VII. Calidad verificable | Unitarias (periodo, precedencia, alcance, PDF), la **matriz de equivalencia** con la consulta pública, integración con datos reales (huso de Lima, alcance por rol, solo lectura), contrato, componentes, E2E y k6 acotada | ✅ | ✅ |
| VIII. Arquitectura documentada y viva | **ADR-018 a ADR-022** redactados como borradores en `adr/`; **no se editó `docs/`** (espera su aprobación; ver «Actualización de `docs/`») | ✅ | ✅ (ADR-018 a ADR-022 aceptados el 2026-12-12) |
| Documentación de referencia | Respeta ADR-001 a ADR-017. Es la **única excepción** a la regla 3 del C4 nivel 3 que este plan introduce, y está acotada en ADR-018 | ✅ | ✅ |

**Resultado**: la puerta pasa. Hay **una excepción deliberada** (lectura de tablas ajenas, solo desde
`reportes`, solo SELECT, solo cuatro tablas); está justificada y registrada en «Seguimiento de
complejidad». No queda ninguna confirmación pendiente que bloquee las fases 0 y 1; el responsable aprobó A a H el 2026-12-12.

## Seguimiento de complejidad

| Desviación | Por qué hace falta | Alternativa más simple descartada |
|---|---|---|
| `reportes` lee tablas de otros tres esquemas (regla 3 del C4 nivel 3; ADR-015 rechazó esto para la autorización) | Un conteo por estado necesita unir tres esquemas en una sola instantánea. Ningún módulo es dueño de esa unión | Que cada proveedor entregue sus ids y `reportes` los combine en memoria: con AC06 (180 000 expedientes) cuesta transferir decenas de miles de ids por consulta y obliga a repetir la precedencia con datos de tres momentos distintos (ADR-018, alternativa C) |
| La actualización del C4 nivel 3 (componente Reportes y la excepción a la regla 3) **se aplaza a la tarea T071**, en la última fase, y no «en cada plan» como pide el principio VIII | La excepción se aprobó el 2026-12-12 y los ADR 018 a 022 ya están registrados en `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md`; el diagrama se escribe cuando el módulo existe, para que refleje lo construido | **T071 es puerta obligatoria antes del PR: no se recorta ni siquiera si se corta el PDF** y sin ella no se integra (mismo trato que T116 en la 005). Alternativa descartada: actualizar el C4 ahora, sobre un módulo que aún no existe |
| Dos copias de la precedencia de estados (`consulta` y `reportes`) | `reportes` no puede importar `consulta` (FR-022) | Moverla a `shared/` ([PROPUESTA] alternativa de ADR-018, toca código de 005 ya entregado) |

## Aprobación del plan

**Aprobado por el responsable el 2026-12-12.** Con esta fecha, **ADR-018 a ADR-022 pasan de borrador a
aceptados** (como se hizo con ADR-016 y ADR-017 en la 005).

| # | Decisión | Estado | Condición o ajuste del responsable |
|---|---|---|---|
| A | **ADR-018**: consulta de solo lectura en `reportes/infrastructure`, con hechos y no con estados | **Aprobada con dos condiciones** | (1) El ADR declara **explícitamente** la excepción a la regla 3 del C4 nivel 3 y su riesgo: **dependency-cruiser no detecta el acoplamiento por SQL** (hecho en el ADR). (2) La **matriz unitaria de las 8 combinaciones contra `calcularEstado`** y la **prueba de integración contra `POST /publico/seguimiento`** son **obligatorias** y no se recortan |
| B | **ADR-019**: sin rol de base de datos nuevo; transacción `READ ONLY` | Aprobada | — |
| C | **ADR-020**: sin índice por adelantado; migración condicionada a la medición | **Aprobada con cambio de numeración** | Si hace falta el índice se numera **013** (`013_reportes-indices.sql`) y la reserva de la fase 5 de la 005 (`013_conformidad.sql`) **pasa a 014**. **No se usa la 014 antes que la 013** (`checkOrder`). El cambio en los artefactos de la 005 es la tarea T049 y **solo se hace si se escribe la 013** |
| D | **ADR-021**: `areaId` enviado por un rol que no es Operador → 400 | Aprobada, **incluido el Administrador** | El Administrador tampoco tiene filtro de área |
| E | **ADR-022**: evento `REPORTE_EXPEDIENTES_GENERADO`, tipo `REPORTE`, `win-ansi` a `shared/pdf/`, 503 `AUDITORIA_NO_DISPONIBLE` | **Aprobada con prueba** | Prueba de **historial caído que devuelve 503** (sin PDF) |
| F | El filtro `estado` es de presentación; la respuesta trae siempre los cuatro estados y el total | Aprobada | — |
| G | Año válido entre 2000 y 2100 | Aprobada | — |
| H | `INSTITUCION` llega a `reportes` | Aprobada | **Inyectada desde `aplicacion.ts`, nunca importada** por `reportes` (se exporta de `recepcion/index.ts` y `aplicacion.ts` pasa la cadena) |

Siguen **[PENDIENTE]** con el docente, sin cambio: el significado de «atendidos» y los permisos del
Administrador frente a la HU21 (FR-006, FR-010).

## Actualización de `docs/` en este plan

Con la aprobación, **se registraron** en `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md`
**ADR-018 a ADR-022** y la tabla «Estado de las decisiones de la funcionalidad 007» (el mismo trato que
tuvieron ADR-016 y ADR-017). Lo demás **no se editó**:

| Documento | Cambio | Cuándo |
|---|---|---|
| `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md` | Componente **Reportes** (hoja; lectura) y la excepción a la regla 3, con su riesgo | Tarea T071: **aplazada** desde este plan; **obligatoria y puerta antes del PR, no recortable** (ver «Seguimiento de complejidad»). Necesaria para la defensa |
| `docs/03-diseño-de-software/`, `Nivel4`, `componentes-arquitectonicos.md`, diagramas SVG | Solo lo mínimo para la defensa | Fase 5, tareas T072 a T075 |

## Impacto en 001 a 005 (regresión)

Todos los cambios son aditivos y pequeños; ninguno cambia un contrato ni una tabla.

| Qué | Cambio | Riesgo | Prueba de regresión |
|---|---|---|---|
| `historial/domain/evento.ts` | `ACCIONES` gana `REPORTE_EXPEDIENTES_GENERADO`; `TIPOS_ENTIDAD` gana `REPORTE` | Bajo: no hay `CHECK` en la base (`004_historial.sql`, `005_historial-actor-administrado.sql` solo limitan `actor_tipo`) | `evento-acciones-005.test.ts` (patrón) y un test nuevo equivalente; la verificación de la cadena de huellas no cambia |
| `src/aplicacion.ts` | Crea `reportes` al final y monta sus rutas **después** de la autenticación | Bajo | Pruebas de contrato de 001 a 005 sin cambio |
| `.dependency-cruiser.cjs` | Dos reglas nuevas: `reportes-sin-modulos` y `nadie-importa-reportes` | Bajo | `npm run depcruise` |
| `recepcion/infrastructure/win-ansi.ts` | [PROPUESTA E] pasa a `shared/pdf/win-ansi.ts`; el archivo viejo reexporta | Bajo (mismo código) | `tests/unit/recepcion/win-ansi.test.ts` sin cambio (importa por la ruta vieja) |
| `recepcion/index.ts` | [PROPUESTA H] exporta `INSTITUCION` | Nulo | typecheck |
| `shared/errores.ts` y `errores.middleware.ts` | [PROPUESTA E] error 503 nuevo | Bajo | Pruebas del middleware de errores |
| `backend/openapi/openapi.yaml` | Se fusionan las dos rutas | Nulo | Pruebas de contrato (Ajv) |
| Frontend | Ruta, página y enlace de cabecera nuevos | Bajo | Pruebas de componentes de la cabecera |

## Fases

Cada fase termina con **su propio criterio de verificación**. La fase 3 es **recortable** sin romper las
demás (FR-021). Las estimaciones son de trabajo efectivo.

| Fase | Contenido | Historia | Cuándo **[SUPUESTO]** | Se verifica con |
|---|---|---|---|---|
| **0. Base** | Aprobación de A a H; catálogo del historial; reglas de dependency-cruiser; esqueleto del módulo `reportes` con su composición en `aplicacion.ts` | — | sáb 12 | `typecheck`, `lint`, `depcruise`; pruebas de 001 a 005 sin cambio |
| **1. Conteo** | `Periodo` y precedencia en el dominio; alcance por rol; consulta de solo lectura; casos de uso; ruta `GET /reportes/expedientes`; **matriz de equivalencia** | **1 y 2** (P1) | sáb 12 – dom 13 | Escenarios 1 a 7 de la historia 1 y 1 a 6 de la historia 2; SC-001 a SC-006 |
| **2. Pantalla** | Página «Reportes», filtros, textos «estado actual» y «Pendientes», enlace en la cabecera | **1 y 2** (P1) | dom 13 | Pruebas de componentes y E2E de los cuatro roles |
| **3. Informe PDF** *(recortable)* | Puerto y generador; evento previo; ruta `GET /reportes/expedientes/informe`; error 503; botón del Operador | **3** (P2) | lun 14 (mañana) | Escenarios 1 a 6 de la historia 3; SC-007 |
| **4. Cierre** | k6 acotada, plan de consulta, decisión sobre el índice (013), `validacion.md`, docs aprobados | — | lun 14 (tarde) – mar 15 | SC-008; CI en verde |

**Congelamiento**: el martes 15 a las 12:00 no se agrega funcionalidad nueva (como en 005).

**Cómo se corta la fase 3 sin afectar a las demás**:

- Sus archivos van aparte: `generar-informe.use-case.ts`, `informe-pdf.ts`, el puerto
  `generador-informe.port.ts`, el puerto `registro-historial.port.ts`, la ruta del informe y el botón.
- Las dos piezas compartidas (`ACCIONES`/`TIPOS_ENTIDAD` en `evento.ts` y `shared/pdf/win-ansi.ts`)
  son aditivas y quedan sin uso; no hay que revertirlas.
- Si se recorta: no se monta la ruta del informe, no se muestra el botón y se anota en `validacion.md` que
  la historia 3 queda pendiente (Principio III). El reporte en pantalla no depende de nada de eso.
- **No se recorta**: la matriz de equivalencia ni el alcance por rol.

## Estructura del proyecto

### Documentación (esta funcionalidad)

```text
specs/007-reportes-minimos/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones D1 a D10
├── data-model.md        # Fase 1: qué lee (no crea tablas) y los objetos del dominio
├── quickstart.md        # Fase 1: guía de validación
├── adr/
│   ├── ADR-018-estados-del-reporte-sin-importar-modulos.md
│   ├── ADR-019-permisos-de-base-de-datos-del-reporte.md
│   ├── ADR-020-rendimiento-de-conteos-por-periodo.md
│   ├── ADR-021-alcance-por-rol-en-el-servidor.md
│   └── ADR-022-informe-pdf-y-auditoria-previa.md
├── contracts/
│   ├── openapi.yaml           # las dos rutas nuevas
│   └── api-publica-modulos.md # puertos y `index.ts` de `reportes`
└── tasks.md             # Fase 2 (/speckit-tasks; NO lo crea este plan)
```

### Código fuente (raíz del repositorio)

```text
backend/
├── src/
│   ├── aplicacion.ts                        # CAMBIA: crea `reportes` y monta sus rutas
│   ├── shared/
│   │   ├── errores.ts                       # CAMBIA [PROPUESTA E]: error 503 de auditoría
│   │   └── pdf/win-ansi.ts                  # NUEVO [PROPUESTA E]: se mueve desde Recepción
│   └── modules/
│       ├── historial/domain/evento.ts       # CAMBIA: 1 acción y 1 tipo de entidad
│       ├── recepcion/
│       │   ├── index.ts                     # CAMBIA [PROPUESTA H]: exporta INSTITUCION
│       │   └── infrastructure/win-ansi.ts   # CAMBIA [PROPUESTA E]: reexporta desde shared
│       └── reportes/                        # NUEVO
│           ├── index.ts
│           ├── reportes.module.ts
│           ├── domain/
│           │   ├── periodo.ts                      # día | mes | año → rango en hora de Lima
│           │   ├── estado-reporte.ts               # precedencia y nombres de los 4 estados
│           │   ├── alcance.ts                      # rol + filtros → alcance (global | área)
│           │   ├── reporte.ts                      # conteos, suma, «Pendientes»
│           │   ├── lectura-de-conteos.port.ts      # puerto de lectura
│           │   ├── nombres-de-areas.port.ts        # puerto de áreas
│           │   ├── registro-historial.port.ts      # puerto de auditoría   (fase 3)
│           │   └── generador-informe.port.ts       # puerto del PDF        (fase 3)
│           ├── application/
│           │   ├── consultar-reporte.use-case.ts
│           │   └── generar-informe.use-case.ts     # (fase 3)
│           ├── infrastructure/
│           │   ├── postgres-lectura-de-conteos.ts  # la consulta agregada de solo lectura
│           │   └── informe-pdf.ts                  # @cantoo/pdf-lib          (fase 3)
│           └── presentation/
│               ├── reportes.routes.ts
│               ├── reportes.controller.ts
│               ├── reportes.informe.routes.ts     # (fase 3) crearRutasInforme; archivo propio
│               ├── reportes.informe.controller.ts # (fase 3) archivo propio
│               ├── reportes.schema.ts
│               └── reportes.mapper.ts
├── .dependency-cruiser.cjs                  # CAMBIA: dos reglas
├── openapi/openapi.yaml                     # CAMBIA: se fusionan las dos rutas
├── migrations/013_reportes-indices.sql      # CONDICIONAL (solo si la medición lo exige)
└── tests/
    ├── unit/reportes/                       # periodo, estado, alcance, reporte, informe
    ├── integration/reportes/                # lectura, alcance, huso, solo lectura, equivalencia
    └── contract/reportes.contract.test.ts

frontend/src/
├── api/reportes.ts
├── paginas/reportes/Reporte.tsx
├── rutas.tsx                                # CAMBIA: ruta nueva
├── sesion/Guardas.tsx                       # CAMBIA: constante de ruta
└── componentes/Cabecera.tsx                 # CAMBIA: enlace

perf/reportes.k6.js                          # NUEVO
e2e/reportes.spec.ts                         # NUEVO
```

**Decisión de estructura**: un módulo hoja con las cuatro capas de Clean Architecture, igual que
`consulta` (que también solo lee). Los puertos los declara `reportes` y los implementa su propia
infraestructura (la lectura) o `aplicacion.ts` (la auditoría y los nombres de área, que son de otros
módulos); así `reportes` no importa a nadie.

### Reglas de dependency-cruiser **[PROPUESTA]**

Se agregan a `.dependency-cruiser.cjs` (no se escribieron):

- `reportes-sin-modulos` (error): desde `^src/modules/reportes/` hacia `^src/modules/` salvo
  `^src/modules/reportes/`. Es más estricta que `modulos-por-index`: **ni siquiera por `index.ts`**
  (FR-022).
- `nadie-importa-reportes` (error): desde `^src/modules/(?!reportes/)` hacia `^src/modules/reportes/`.
  Solo `src/aplicacion.ts` lo importa.
- `@cantoo/pdf-lib` ya está prohibido en el dominio (`BIBLIOTECAS_002`): el generador va en
  `infrastructure/`.
