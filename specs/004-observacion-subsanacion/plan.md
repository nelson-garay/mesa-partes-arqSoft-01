# Plan de implementación: Observación y subsanación de expedientes (004-lite)

**Rama**: `004-observacion-subsanacion` | **Fecha**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Entrada**: la especificación `specs/004-observacion-subsanacion/spec.md`; la constitución v1.1.0;
`docs/`; ADR-008 y ADR-011 a ADR-017 (más ADR-018 a ADR-023, que la 007 y la firma ya dejaron); y lo
construido en [002](../002-recepcion-expedientes/plan.md), [003](../003-derivacion-expedientes/plan.md),
[005](../005-respuesta-consulta-archivo/plan.md) y [007](../007-reportes-minimos/plan.md).

**Estado**: **[DECISIÓN]** Plan y ocho ADR nuevos ([ADR-024 a ADR-031](adr/)) **aprobados por el responsable el
2026-12-13**, con cinco decisiones que ajustan el plan (ver «Decisiones aprobadas»). No se escribió código, ni
migración, ni tareas.

**Marcas**: **[DECISIÓN]** ya tomada por el responsable; **[PROPUESTA]** mía y sin aprobar;
**[SUPUESTO]** dato que no pude comprobar; **[PENDIENTE]** depende del docente o del instituto. No se
inventan reglas institucionales: no hay plazos ni consecuencias por vencimiento.

**Plazo**: corte el **lunes 2026-12-14 a las 14:00** (hoy es domingo 2026-12-13). **[SUPUESTO]** el cierre del
proyecto sigue siendo el martes 2026-12-15 a las 23:00 (plan 005). Si cambió, solo cambia el calendario.

## Resumen

Sexta funcionalidad en construirse. Permite que un usuario de un área con atención vigente **observe** un
expediente con un motivo (HU11, RF17); que el administrado se **entere** por correo (sin motivo ni clave) y vea
el motivo en la consulta (RF18, RC05); y que **subsane con el mismo código** presentando documentos en un solo
envío, con código y clave en la misma petición (HU12, RF19), conservando todas las versiones y declarando cada
documento como agregado o reemplazado (RF20). **«Observado» es una condición, no un estado**: no cambia el
estado público, ni las derivaciones, ni el reporte.

Crea **un módulo nuevo, `observaciones`**, un esquema `observaciones` con tres tablas de solo anexado, **una
migración (013)** y **ninguna tecnología, contenedor ni dependencia nueva**.

**Enfoque técnico** (detalle, alternativas y consecuencias en [research.md](research.md) y en los ocho ADR):

- **Datos de solo anexado** (**ADR-024**): `observacion`, `subsanacion` y `documento_subsanacion`, sin `UPDATE`
  ni `DELETE`. La observación está vigente mientras no exista su subsanación; las versiones forman una cadena
  por referencia lógica al documento reemplazado; `recepcion.documento` no se toca. La migración **013** (libre,
  verificada) también amplía el CHECK de plantillas con `AVISO_OBSERVACION`.
- **Subida autenticada** (**ADR-025**, **ADR-026**): una petición `multipart/form-data` en la ruta pública de
  `consulta` con `codigo` y `clave` **antes** de los archivos; `AutenticadorConsulta` corre en el primer archivo
  (comprobado con un prototipo de multer) y devuelve las reservas al acertar, así que lo posterior no cuenta como
  intento de clave. Los archivos usan el almacenamiento, el validador y el volumen de Recepción con un dueño
  efímero. `observaciones` hace la regla; `consulta` es el anfitrión HTTP por un puerto.
- **Observar** (**ADR-027**): política y compuerta copiadas de Respuestas, el mismo bloqueo por expediente, una sola
  vigente garantizada además por la base.
- **Condición observado** (**ADR-028**): puertos de lectura en Consulta, Derivación y Recepción; `calcularEstado`
  no cambia.
- **Correo** (**ADR-029**): plantilla propia, adaptador copiado de Respuestas, `envioId` antes de guardar, reintentos
  automáticos y estado visible. **Sin reenvío manual en la primera entrega**: el existente solo reenvía el cargo
  (hallazgo H1) y uno propio queda como recorte opcional.
- **Historial** (**ADR-030**): cinco acciones nuevas sobre el expediente, actor `ADMINISTRADO` en la subsanación,
  y evento **antes** de entregar una versión anterior.
- **Reportes** (**ADR-031**): sin cambios; prueba nueva que lo demuestra.

## Contexto técnico

**Lenguaje y versión**: TypeScript en Node.js 26 (ADR-008). Backend Express 5; frontend React con Vite.

**Dependencias principales**: las que ya hay (`pg`, `pg-boss`, `nodemailer`, `multer` 2.5.0, `zod`, `argon2`,
`pino`). **Ninguna nueva** (D11).

**Almacenamiento**: PostgreSQL (esquema nuevo `observaciones`, migración 013) y el volumen `archivos`
(`documentos/AAAA/MM/<id>`, escritura única, ADR-012). Redis no interviene.

**Pruebas**: Jest (unitarias, integración con Testcontainers, contrato), Testing Library en el frontend,
Playwright (E2E) y k6. En esta etapa **no se ejecuta nada**.

**Plataforma**: servidor propio con Docker Compose y Caddy (ADR-007). Sin cambios de despliegue.

**Tipo de proyecto**: aplicación web (monolito modular, ADR-001) con backend y frontend.

**Metas de rendimiento**: la 004 **no fija metas nuevas** (spec, supuestos): SC-012 pide no degradar la
consulta de 005 (p95 ≤ 2000 ms con 30 usuarios virtuales; `perf/consulta.k6.js`). **[SUPUESTO]** la misma meta
para la subsanación hasta medirla.

**Restricciones**: respuestas indistinguibles ante código inexistente y clave errónea (SC-007); ningún archivo
escrito antes de autenticar (ADR-025); todo o nada en cada acto (FR-009, FR-026); sin plazos institucionales.

**Escala**: volumen bajo (una minoría de expedientes se observa; **[SUPUESTO]**). Máximo 50 ids por página de la
bandeja.

## Comprobación de la constitución

*Puerta: debe pasar antes de la investigación y revisarse tras el diseño.*

| Principio | ¿Cumple? | Cómo |
|---|---|---|
| **I. Trazabilidad total** | Sí | Cinco acciones nuevas y los eventos de Notificaciones; el evento va en la misma transacción que el acto (ADR-011, ADR-030); la entrega de versiones registra antes de responder |
| **II. Identidad del expediente** | Sí | La subsanación conserva el código y no crea expediente (FR-019); los documentos se versionan, no se sobrescriben ni se borran; cada versión dice si fue agregada o reemplazada, cuándo, por quién y cuál reemplaza (ADR-024) |
| **III. Especificación primero** | Sí | Todo sale de `spec.md`; lo no confirmado queda **[PENDIENTE]** (siete de la spec y los de este plan). **No se inventan** plazos, competencias ni requisitos legales. Los cambios que el plan propone a la spec están listados abajo para su aprobación |
| **IV. Protección de datos y seguridad** | Sí | Código y clave en el cuerpo; respuestas indistinguibles y límites de 005; ningún archivo antes de autenticar; validación de contenido de Recepción; el motivo no viaja por correo; auditoría de operaciones sensibles; lista blanca de la consulta |
| **V. Legalidad del procedimiento** | Sí | Solo las áreas con atención vigente observan; Mesa de Partes no observa ni ve una acción para hacerlo (FR-003); el aviso informa al administrado. D-03 sigue **[PENDIENTE]** |
| **VI. Simplicidad operable** | Sí | Sin componentes, contenedores ni dependencias; una migración; el correo, el volumen y la cola son los existentes (ADR-013, ADR-012) |
| **VII. Calidad verificable** | Sí | Pruebas por capa y k6 mínimo, y evidencia en `validacion.md`; CI verde para integrar |
| **VIII. Arquitectura documentada y viva** | Sí, con trabajo | ADR-024 a ADR-031 con alternativas; actualización de C4 y del registro de ADR en la entrega (ver abajo) |

**Resultado: sin violaciones.** Una excepción menor a declarar: Recepción y Derivación reciben **cambios
aditivos** en módulos ya entregados (ver [api-publica-modulos.md](contracts/api-publica-modulos.md) §4). No
cambian su comportamiento ni sus pruebas existentes.

## Estructura del proyecto

### Documentación de esta funcionalidad

```text
specs/004-observacion-subsanacion/
├── spec.md
├── plan.md                         # este archivo
├── research.md                     # decisiones, hallazgos H1 a H7, frontend, pruebas
├── data-model.md                   # esquema observaciones y migración 013
├── quickstart.md                   # guía de validación por fase
├── contracts/
│   ├── openapi.yaml                # rutas nuevas y cambios en las existentes
│   └── api-publica-modulos.md      # puertos, fábricas, cambios aditivos y reglas de dependency-cruiser
├── adr/
│   ├── ADR-024-esquema-observaciones-solo-anexado.md
│   ├── ADR-025-autorizacion-de-la-subida-de-subsanacion.md
│   ├── ADR-026-almacenamiento-y-validacion-de-archivos-de-subsanacion.md
│   ├── ADR-027-compuerta-y-politica-de-observar.md
│   ├── ADR-028-condicion-observado-como-hecho-leido-por-puertos.md
│   ├── ADR-029-aviso-de-observacion-por-correo.md
│   ├── ADR-030-historial-de-observaciones-y-auditoria-previa.md
│   └── ADR-031-reportes-sin-cambios-y-prueba-de-no-regresion.md
└── tasks.md                        # lo crea /speckit-tasks (NO se genera aquí)
```

### Código fuente (raíz del repositorio)

```text
backend/
├── migrations/013_observaciones.sql                     # NUEVA
├── openapi/openapi.yaml                                 # MODIFICADO (fusión de contracts/openapi.yaml)
├── .dependency-cruiser.cjs                              # MODIFICADO (5 reglas)
└── src/
    ├── aplicacion.ts                                    # MODIFICADO (composición y orden de montaje)
    ├── shared/config.ts                                 # MODIFICADO (SUBSANACION_MAX_ARCHIVOS)
    └── modules/
        ├── observaciones/                               # NUEVO MÓDULO
        │   ├── index.ts · observaciones.module.ts
        │   ├── domain/            observacion.ts · documento-version.ts · politica-observacion.ts
        │   │                      puertos (compuerta, acceso, expedientes, archivos, notificador,
        │   │                      historial, repositorio) · observaciones-publicas.ts
        │   ├── application/       preparar-observacion · registrar-observacion · listar-observaciones ·
        │   │                      subsanar-expediente · descargar-documento-subsanacion · (reenviar-aviso: opcional) ·
        │   │                      estado-aviso
        │   ├── infrastructure/    postgres-observacion.repository · postgres-observaciones-publicas ·
        │   │                      postgres-condicion-observado · postgres-documentos-subsanacion ·
        │   │                      historial.adapter · notificaciones.adapter · plantilla-aviso-observacion ·
        │   │                      recepcion-expedientes.adapter · recepcion-archivos.adapter
        │   └── presentation/      observaciones.controller · .routes · .schema
        ├── consulta/            # MODIFICADO: ruta y caso de uso de subsanación, puertos, observacion en
        │                        #   SeguimientoPublico (campo observacion) y textos del aviso destacado; el recorrido no cambia
        ├── derivacion/          # MODIFICADO (aditivo): compuerta.bloquear; marca observado en bandejas
        ├── recepcion/           # MODIFICADO (aditivo): subida múltiple, dueño efímero, lecturas; marca (D)
        ├── notificaciones/      # MODIFICADO: tipo PlantillaCorreo
        └── historial/           # MODIFICADO: ACCIONES
    └── tests/ (unit · integration · contract)           # ver «Estrategia de pruebas»

frontend/src/
├── api/observaciones.ts · api/consulta.ts · api/cliente.ts (formulario)
├── componentes/DialogoObservar.tsx · FormularioSubsanacion.tsx · MarcaObservado.tsx
└── paginas/publico/Seguimiento.tsx · paginas/derivacion/{DetalleDerivacion,BandejaArea,Enviados}.tsx
    · paginas/recepcion/{Bandeja,DetalleExpediente}.tsx (fase D)

e2e/observacion-subsanacion.spec.ts
perf/precargar-observaciones.sql · perf/subsanacion.k6.js
```

**Decisión de estructura**: un módulo por funcionalidad, con el patrón `domain / application /
infrastructure / presentation` de ADR-002, `index.ts` como única API pública y puertos declarados por el
consumidor. Lo nuevo vive en `observaciones`; los demás módulos solo reciben **cambios aditivos** por puertos.

## Fases de entrega (para el corte del lunes 14:00)

Cada fase deja algo **demostrable** y se da por buena con su criterio de [quickstart.md](quickstart.md) y la CI
en verde. **Tamaño relativo** (S, M, L) **[SUPUESTO]**: no hay horas medidas.

| Fase | Contenido | Demostrable al cerrar | Tamaño | ¿Núcleo? |
|---|---|---|---|---|
| **A. Observar y avisar** | Migración 013; dominio y repositorio; `PoliticaObservacion`; compuerta (`bloquear` y `adquirir`); registrar, preparar y listar; aviso `AVISO_OBSERVACION` con adaptador y plantilla; historial (cinco acciones); rutas `/observaciones/*`; fábricas y composición; reglas de dependency-cruiser | Un área observa un expediente por la API; el aviso llega a Mailpit sin motivo ni clave; Mesa de Partes recibe 403; las derivaciones no cambian | L | **Núcleo** |
| **B. Consulta y subsanación (backend)** | `observacion` en la consulta pública, lista de documentos vigentes; el recorrido público **no cambia**; subida múltiple autenticada; `SubsanarExpedienteUseCase` con versiones, reemplazos, todo o nada e idempotencia; verificación semanal de documentos; descarga de versiones por el área (**D-mínima**) | El administrado ve la observación y subsana con código y clave; el historial completo; los límites de la consulta se aplican | L | **Núcleo** |
| **C. Frontend de observar y de subsanar** | `DialogoObservar` en `DetalleDerivacion`; aviso destacado de la observación y `FormularioSubsanacion` en `Seguimiento`; clientes `api/observaciones.ts` y `api/consulta.ts`; `enviarFormulario`; pruebas de componente; E2E del flujo | El recorrido completo desde el navegador | M | **Núcleo** |
| **D. Vista del área ampliada** | **D-mínima (núcleo)**: detalle de observaciones con documentos agregados o reemplazados y descarga de la versión anterior (ya lo entrega B por API; aquí la pantalla). **D-recortable**: marca «observado» en bandejas (Derivación), historial de observaciones anteriores en pantalla, marca de solo lectura de Mesa de Partes | El área ve qué cambió tras la subsanación; las bandejas muestran la marca | M | **D-mínima: núcleo**; el resto, **recortable** |

### Qué se puede recortar sin romper la coherencia

Orden de recorte (de lo primero que se suelta a lo último), cada paso deja un sistema coherente y se anota en
`validacion.md` y en la spec como limitación:

1. **Marca de solo lectura en Mesa de Partes** (D): sin ella, el Operador no ve la condición; no afecta a nada más.
2. **Historial de observaciones anteriores en pantalla** (D): la API lo sigue devolviendo (`GET …/observaciones`).
3. **Marca «observado» en las bandejas** (D): el área solo lo ve al abrir el expediente.
4. **Pantalla del detalle de subsanación** (D-mínima): **no recortable sin dejar un hueco**: sin ella ni su
   descarga, los documentos subsanados serían inalcanzables para el área. Si el tiempo no alcanza, se deja la
   API y se anota; la fase D-mínima **no** se recorta en silencio.

**Fuera del plan base** (decisiones del 2026-12-13): el **reenvío manual del aviso** (ADR-029) es un recorte
**opcional** que solo se hace si sobra tiempo, y los **pasos nuevos del recorrido público** (ADR-028) **no**
entran en la primera entrega.

**No se recortan**: A (sin observación no hay flujo), B (sin subsanación la observación no tiene salida) ni C
(sin pantallas no hay demostración). **Si no hay tiempo ni para C**, se entrega A + B con la demostración por la
API y Mailpit, y se declara.

### Dependencias entre fases

```text
A ──► B ──► C ──► D
      └────────────┘   (B entrega la API del detalle y de la descarga que D usa)
```

- B necesita A (no hay qué subsanar sin observar). C necesita los contratos de A y B (se pueden empezar a
  escribir los clientes y las pruebas de componente con los contratos, **sin esperar al backend**). D necesita B.
- Dentro de A y B, el **orden de pruebas primero** del proyecto: la prueba de la migración y de la política antes
  del código; el detalle por tarea lo fija `/speckit-tasks`.
- **Paralelizable** sin conflicto: `consulta` (B) y Recepción (B) tocan módulos distintos; el frontend (C) y el
  backend de D tocan árboles distintos.

## Orden de implementación sugerido dentro de las fases

1. **A**: migración y su prueba → dominio (`Observacion`, política, errores) → repositorio → casos de uso →
   adaptadores (historial, notificaciones, Recepción) → rutas → composición y reglas de dependency-cruiser →
   openapi → pruebas de contrato.
2. **B**: `documentosPresentados`, `identidadParaHistorial` y `crearSubidaMultiple` en Recepción (con sus
   pruebas) → `bloquear` en la compuerta → dominio de versiones (puro) → `SubsanarExpedienteUseCase` →
   `ObservacionesPublicas` y el campo `observacion` → ruta y middleware en Consulta → documentos externos →
   pruebas de integración, de contrato y de indistinguibilidad.
3. **C**: clientes y tipos → `DialogoObservar` → `FormularioSubsanacion` y `Seguimiento` → pruebas de
   componente → E2E.
4. **D**: `CondicionObservado` en Derivación (y en Recepción) → pantalla del detalle y de la descarga → marcas
   → pruebas.

## Documentación a actualizar en la entrega

| Documento | Cambio |
|---|---|
| `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md` | Fila **Observaciones** (línea 37): responsabilidades reales (observar, recibir la subsanación, versiones, aviso). Filas de relaciones (líneas 60 y 61): «Observaciones → Recepción» deja de decir «registra los documentos de subsanación» (ahora usa su volumen y su validador y guarda su metadato en su esquema); añadir Observaciones → Notificaciones y Historial; Observaciones ◄ Derivación (compuerta y acceso, puertos inyectados); Consulta ◄ Observaciones (lectura y subsanación); Derivación ◄ Observaciones (condición observado); Recepción ◄ Observaciones (documentos externos y marca). Declarar que Observaciones **no** es hoja (ADR-015) y que las reglas de dependency-cruiser son cinco más |
| `docs/04-modelo-c4/Nivel4-DiagramadeCodigo.md` | Estructura del módulo `observaciones` y de la subida múltiple |
| `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md` | **Sin cambios** (no hay contenedores nuevos); se anota |
| `docs/02-arquitectura-software/componentes-arquitectonicos.md` (línea 12) | La fila de Observaciones: sus colaboradores reales |
| `docs/03-diseño-de-software/diseño-interno-de-modulos.md` y `patrones-de-diseño.md` | Diseño interno de `observaciones`; patrón de sección crítica por expediente y de «condición leída por puerto». **[SUPUESTO]** hay que abrirlos para ubicar el apartado: no los leí |
| `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` | Filas ADR-024 a ADR-031 y la sección «Estado de las decisiones de la funcionalidad 004» (agregadas con este plan y ya en estado **[DECISIÓN]** del 2026-12-13) |
| `docs/01-analisis-de-sistema/02-historias-de-usuario.md` y `03-requisitos-funcionales.md` | Trazabilidad de **HU11** (RF17) y **HU12** (RF18, RF19, RF20) hacia la 004; cualquier estado «pendiente» |
| `backend/openapi/openapi.yaml` | Fusión de [contracts/openapi.yaml](contracts/openapi.yaml); la frase «No hay estado «Atendido» ni «Observado»» (línea 2211) se completa con «Observado es una condición, no un estado» |
| `specs/002-recepcion-expedientes/spec.md` | Donde diga que la observación está **fuera de alcance** o se hará en la 004 (líneas 35, 264, 497, 503): remitir a la 004 como implementada |
| `specs/003-derivacion-expedientes/spec.md` y `validacion.md` | FR-029 (líneas 429 y 430: «cómo se muestra un expediente observado en las bandejas queda [PENDIENTE]») y líneas 442, 497 y 531; `validacion.md:96` (FR-029 **Parcial**): pasa a **Cumplido** con la evidencia de A12 y D1 |
| `specs/005-respuesta-consulta-archivo/spec.md` | Líneas 117, 228 y 272 (conformidad del voucher que se comunica con una observación): remitir a la 004; la conformidad sigue sin implementar |
| `specs/007-reportes-minimos/validacion.md` | Una línea: mitigación 5 de ADR-018 demostrada por la 004 (ADR-031) |
| `specs/004-observacion-subsanacion/validacion.md` | **Nuevo**: lo realmente ejecutado y lo que no |
| `README.md` y `docs/05-evidencias/README.md` | Solo si listan funcionalidades entregadas **[SUPUESTO]** |

**Cambios a `spec.md` ya aplicados (decisiones del 2026-12-13)**: (1) **FR-013** y la historia 2, escenario 3:
reintentos automáticos y estado PENDIENTE, ENVIADO, FALLIDO o SIN_CORREO; sin reenvío manual (en «Fuera de
alcance»); (2) **FR-015**: la observación es un aviso destacado y no hay pasos nuevos en el recorrido (también en
«Fuera de alcance»); (3) **FR-038** nuevo: tope de 10 archivos como límite técnico configurable, no regla
institucional; (4) **FR-017**: la lista de documentos se mantiene y sigue como [PENDIENTE] 7.
**Siguen siendo [PROPUESTA] sin cambiar en la spec**: que `observacion` se omita cuando no hay vigente, y que un
rechazo posterior a la autenticación no escriba evento (ADR-030).

## Estrategia de pruebas

Pirámide del proyecto; TDD: la prueba antes del código. **Nada de esto se ejecuta al escribir el plan.**

### Unitarias (`backend/tests/unit/observaciones/`, `…/consulta/`, `…/historial/`, `…/derivacion/`, frontend)

- `PoliticaObservacion`: tabla de casos (rol, solo conocimiento, sin recepción, sin derivación, archivado, ya
  vigente), **la misma tabla** contra `PoliticaRespuesta` para detectar divergencias.
- Dominio de versiones (puro): vigencia, validación de reemplazos (inexistente, de otro expediente, ya
  reemplazado, reemplazo de una versión de subsanación), `AGREGA` con documento y `REEMPLAZA` sin él.
- Motivo: 1, 2000 y 2001 caracteres; espacios; solo espacios.
- Plantilla del aviso: **no contiene el motivo ni la clave**; escapa HTML (SC-002, FR-014).
- `ACCIONES` incluye las cinco nuevas; el detalle no usa claves prohibidas.
- Consulta: textos del aviso destacado; recorrido sin cambios; `observacion` ausente sin vigente; **`calcularEstado` sin cambios**.
- Frontend: `DialogoObservar`, `FormularioSubsanacion` (orden del `FormData`), `MarcaObservado`.

### Integración (Testcontainers, `backend/tests/integration/observaciones/`)

- `migraciones-observaciones.test.ts`: privilegios, disparadores (`UPDATE`, `DELETE`, `TRUNCATE` fallan),
  `UNIQUE` y disparadores de «una sola vigente» y «un solo reemplazo», CHECK de plantillas, `Down`.
- Observar (A2 a A13), aviso con Mailpit, historial caído y cola caída (todo o nada).
- Subsanar (B3 a B15): validez, archivos inválidos con los `fixtures/archivos` de 002, reemplazos simultáneos,
  repetición, todo o nada, verificación de documentos, **una sola reserva de contadores**.
- Indistinguibilidad (SC-007), a imagen de `consulta/tiempo-respuesta.test.ts` y del contrato de 005, con la
  ruta de subsanación.
- Concurrencia: dos observaciones y dos reemplazos simultáneos (SC-010).
- `reportes/equivalencia-con-observacion.test.ts` (ADR-031).

### Contrato (`backend/tests/contract/`)

- `observaciones.contract.test.ts` contra `openapi.yaml`; `subsanacion.contract.test.ts` (multipart, `401`/`429`
  idénticos a la consulta, `ORDEN_DE_CAMPOS_INVALIDO`); `consulta-lista-blanca` **nuevo caso** con `observacion`.
- **Se mantienen sin editar**: `consulta-lista-blanca.contract.test.ts` (caso sin observación),
  `consulta-indistinguible.contract.test.ts`, `reportes.contract.test.ts`.

### E2E (Playwright, `e2e/observacion-subsanacion.spec.ts`)

El flujo completo con el Operador (ingreso), un usuario de área (derivar, recibir, observar) y el administrado
(consultar y subsanar); correo en Mailpit; ver el cierre en el detalle; Mesa de Partes sin botón «Observar».
Se añade a la carpeta existente (`respuesta.spec.ts`, `consulta.spec.ts`) sin editarlas.

### Rendimiento (k6 mínimo)

- **SC-012**: `perf/consulta.k6.js` **sin editar**, con `perf/precargar-observaciones.sql` (nuevo, a imagen de
  `precargar-respuestas.sql`) que añade expedientes observados y versiones: p95 ≤ 2000 ms, `http_req_failed` 0,
  como hoy. La bandeja con `observado` se mide con `perf/derivacion.k6.js` existente (SC-012, plan de consulta
  con `EXPLAIN` documentado en `validacion.md`: **una** consulta por página).
- **Subsanación**: `perf/subsanacion.k6.js` corto y de carga baja (una subsanación con un PDF pequeño por
  usuario virtual, pocos usuarios), con la misma meta **[SUPUESTO]**. Su objetivo es detectar un fallo grave
  (conexiones colgadas en el `fileFilter`, ADR-025), no certificar capacidad.

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| El `fileFilter` asíncrono con memoización se comporta distinto con otras versiones de multer | Prototipo hecho con la versión fijada (2.5.0); prueba de integración que cuenta reservas; si falla, repliegue a la alternativa B de ADR-025 (token de subida) |
| Cambios aditivos en módulos entregados rompen pruebas de 002, 003 o 005 | Solo se **añaden** métodos y campos opcionales; las pruebas existentes se ejecutan completas y deben pasar **sin editarse** |
| La política de observar diverge de la de responder | Prueba con la misma tabla de casos |
| Lista blanca de la consulta amplía el riesgo de fuga | Campo opcional, prueba de claves exactas y revisión del contrato |
| El motivo se escribe pensando en el personal y lo lee el administrado | Mensaje en el diálogo («lo verá el administrado y no viaja por correo»); [PENDIENTE] 1 con el docente |
| Dos transacciones por subsanación dejan temporales huérfanos | La limpieza de temporales vencidos (2 h) los recoge; prueba de que un envío rechazado deja `temporal/` limpio |
| Tiempo insuficiente para D | Orden de recorte definido arriba; A + B + C ya son un flujo completo |

## Pendientes y dudas

### Dudas que **bloquean** el diseño

**Ninguna.** El diseño se puede aprobar tal como está.

### Decisiones aprobadas por el responsable (2026-12-13)

1. **Reenvío manual del aviso**: fuera de la primera entrega. FR-013 corregido; el reenvío propio (ADR-029) queda
   como **recorte opcional**.
2. **Dueño efímero del adjunto** (`token_envio_hash`): aprobado (ADR-026).
3. **Lista de documentos para el administrado**: se mantiene (FR-017) y sigue como **[PENDIENTE]** 7 del docente.
   Si el docente la rechaza, solo se podría **agregar**.
4. **Tope de 10 archivos por envío**: se mantiene como límite técnico configurable, no como regla institucional (FR-038).
5. **Pasos nuevos del recorrido público**: fuera de la primera entrega; la observación se muestra como aviso destacado.

### [PENDIENTE] para el docente o el instituto (los de la spec, sin cambios)

1. Que el aviso sin motivo sea suficiente. 2. Cómo se entera el administrado sin correo. 3. Si debe impedirse
responder o archivar un expediente observado (hoy no se impide; un expediente puede quedar archivado con la
observación vigente y entonces no se puede subsanar). 4. Plazos y vencimientos: no se definen. 5. Subsanar un
expediente archivado. 6. Competencia por tipo de trámite (D-03). 7. Visibilidad de la lista de documentos.

### Limitaciones que la entrega debe declarar

- Responder y archivar con una observación vigente **no se impide** ([PENDIENTE] 3).
- No hay reenvío manual del aviso de observación (decisión del 2026-12-13); el reenvío de **Recepción** solo
  reenvía el cargo y no se corrige aquí (H1).
- La consulta pública no agrega pasos al recorrido: la observación vigente es un aviso destacado.
- Sin reporte propio de observados; sin plazos; sin subsanación por Mesa de Partes; sin aviso al área al
  subsanar; sin descarga de documentos por el administrado.
- `docker compose` y las pruebas de integración **no se ejecutaron** al escribir este plan.

## Seguimiento de complejidad

*Solo si la comprobación de la constitución tiene violaciones que justificar.* **No hay violaciones.**

| Violación | Por qué se necesita | Alternativa más simple descartada y por qué |
|---|---|---|
| — | — | — |
