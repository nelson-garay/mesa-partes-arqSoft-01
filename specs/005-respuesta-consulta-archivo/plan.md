# Plan de implementación: Respuesta del área, consulta de seguimiento y archivo (005-lite)

**Rama**: `005-respuesta-consulta-archivo` | **Fecha**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Entrada**: la especificación de `specs/005-respuesta-consulta-archivo/spec.md`; la constitución
v1.1.0; la documentación de `docs/`, y lo construido en [001](../001-base-administracion/plan.md),
[002](../002-recepcion-expedientes/plan.md) y [003](../003-derivacion-expedientes/plan.md).

**Plazo**: el proyecto termina el **martes 2026-12-15 a las 23:00**. Hoy es viernes 2026-12-11: quedan
**4 días y medio**. El plan está ordenado para poder **cortar la última fase** (historia 2) sin
afectar a las demás (sección «Fases»).

## Resumen

Cuarta funcionalidad en construirse (la 004 queda para después). Cierra el flujo: lo que ocurre
después de que un área atiende un expediente derivado. Cubre:

- **Historia 1, respuesta**: el área con una derivación de atención vigente registra una respuesta
  (texto y documentos opcionales) inmutable; el administrado recibe un aviso por correo.
- **Historia 3, consulta de seguimiento**: consulta pública, sin cuenta, con **código y clave**; muestra
  estado, área actual, recorrido, respuestas y descarga de documentos de respuesta, en lenguaje del
  administrado; con **respuestas indistinguibles** y **bloqueo temporal** por código y por origen.
- **Historia 4, archivo**: el área de atención (o Mesa de Partes, en lo que ingresó y no requiere más
  curso) archiva con motivo; el expediente pasa a **solo lectura** (RN-04, pospuesta desde la 003) y se
  ofrece una vista de archivados.
- **Historia 2, conformidad del voucher** (la última y recortable): el área de atención registra si el
  voucher es conforme o no.

Crea **dos módulos nuevos** (`respuestas` y `consulta`) y **amplía Derivación** con el archivo. No agrega
contenedores ni dependencias (ADR-007, RC02).

**Enfoque técnico** (detalle y alternativas en [research.md](research.md)):

- **Módulos** (D1): `respuestas` (respuesta, documento de respuesta, conformidad), `consulta` (consulta
  pública y contadores de intentos) y el archivo dentro de `derivacion`, que ya es dueño del bloqueo por
  expediente y de la situación del expediente. Ningún módulo importa a otro salvo por el `index.ts` del
  proveedor desde un adaptador de `infrastructure`; donde habría ciclo, `aplicacion.ts` inyecta el puerto
  (ADR-015).
- **Contadores de intentos** (D2, **ADR-017**): PostgreSQL, con «reservar, verificar y devolver» en una
  sola sentencia atómica; los bloqueos expiran por comparación de fechas y una tarea de limpieza.
- **IP de origen** (D3): `req.ip` con `trust proxy` = 1 detrás de Caddy, que descarta el
  `X-Forwarded-For` del cliente; los IPv6 se agrupan por /64; solo se guarda un HMAC.
- **Respuestas indistinguibles** (D4, **ADR-016**): el mismo trabajo en ambos casos (reserva de contadores,
  verificación Argon2id contra un hash simulado si el código no existe, un evento) y una sola forma de
  respuesta.
- **Archivo y solo lectura** (D5): un acto inmutable en `derivacion.archivo_expediente` más una marca de
  una sola escritura en las derivaciones y en el expediente; las consultas de 003 solo agregan un
  predicado.
- **Estados y recorrido del administrado** (D6): se calculan al consultar, a partir de hechos neutros que
  entregan Recepción, Derivación y Respuestas; el texto en lenguaje del administrado vive solo en
  `consulta`.

## Contexto técnico

**Lenguaje/versión**: TypeScript 5.x sobre Node.js 26 LTS (backend); TypeScript 5.x + React 19 + Vite
(frontend). Sin cambios (ADR-008).

**Dependencias principales**: las de 001 a 003 (`express`, `pg`, `pg-boss`, `argon2`, `zod`,
`file-type`, `express-rate-limit`...). **Ninguna nueva** (D9).

**Almacenamiento**:

- PostgreSQL 18, con migraciones nuevas:
  - `010_respuestas.sql`: esquema `respuestas` (respuesta y documento de respuesta);
  - `011_consulta.sql`: esquema `consulta` (contadores de intentos);
  - `012_archivo.sql`: archivo del expediente, marcas `archivada_en` y `archivado_en`, y ajuste de
    índices y disparadores de 003;
  - `013_conformidad.sql`: conformidad del voucher (**la fase recortable**).
- Volumen `archivos`: los documentos de respuesta van a `documentos/` por medio del almacén de Recepción
  (ADR-012, D8).
- Redis 8: **sin cambios y sin uso nuevo** (los contadores van en PostgreSQL, ADR-017).

**Pruebas**: Jest (unitarias, integración con Testcontainers, contrato con Ajv), Jest + Testing Library,
Playwright y k6, como en 002 y 003. **Este plan no ejecuta Docker ni k6.**

**Plataforma objetivo**: la misma; sin contenedores nuevos.

**Tipo de proyecto**: aplicación web (SPA + API REST `/api/v1`, ADR-009).

**Objetivos de rendimiento**: SC-011: con 30 usuarios del personal y 30 consultas del administrado a la
vez, el 95 % de las respuestas en 2 s o menos y sin errores. La consulta hace una verificación Argon2id
(del orden de 20 a 40 ms de CPU con los parámetros actuales): es el costo dominante y se mide con k6.

**Restricciones**:

- Hora del servidor en America/Lima.
- Respuestas, conformidades y archivos son inmutables; una corrección es un registro nuevo.
- Si falla el evento, la actuación no se aplica (Principio I).
- La clave nunca se registra ni viaja en una URL (FR-018).
- Interfaz y mensajes en español; carpetas y sufijos de código en inglés; conceptos del negocio en
  español.

**Escala/alcance**:

- AC06: 180 000 expedientes. Respuestas: de 0 a 3 por expediente (≈ 300 000 filas como máximo).
- **12 rutas REST nuevas** (2 públicas) y **6 rutas de 003 con comportamiento ajustado** (bandeja, enviados, detalle, derivar, recepción y devolución), que se documentan en la descripción del contrato sin repetirlas
  ([contracts/openapi.yaml](contracts/openapi.yaml)).
- **Pantallas**: nuevas, la consulta del administrado, el diálogo «Responder», el diálogo «Archivar», la
  vista de archivados y el diálogo «Conformidad del voucher»; modificadas, el detalle del expediente y las
  bandejas.

## Verificación constitucional

*PUERTA: debe pasar antes de la Fase 0 y volver a verificarse después de la Fase 1.*

| Principio / sección | Cómo lo cumple el plan | Antes de la Fase 0 | Después de la Fase 1 |
|---|---|---|---|
| I. Trazabilidad total | Cada respuesta, documento, conformidad, archivo, consulta exitosa, descarga y denegación genera su evento en la misma transacción (ADR-011, D7). Respuestas, conformidades y archivos son de solo inserción con disparadores contra cambios y borrados. FR-026 y SC-008 (ajuste aprobado): de los intentos bloqueados se registra un solo evento por bloqueo y los demás van solo al log de la aplicación (D7) | ✅ | ✅ |
| II. Identidad del expediente | Archivar no altera código, datos ni condiciones congeladas (FR-024): solo se fija una marca una vez. Los documentos de respuesta se guardan con `link`, 0440 y SHA-256, sin sobrescribir (ADR-012, D8) | ✅ | ✅ |
| III. Especificación primero | Todo sale de la spec. Los nombres de estados, la competencia para responder, los límites de intentos, si se exige conformidad antes de responder y si se exige responder antes de archivar siguen **[PENDIENTE]** y configurables (D10). Dos ajustes de redacción de la spec, **aprobados por el responsable** y ya incorporados a `spec.md`: el 429 propio del bloqueo (FR-016, historia 3 escenario 5; D4) y el registro de un solo evento por bloqueo (FR-026, SC-008; D7) | ✅ | ✅ |
| IV. Protección de datos y seguridad | Código **y** clave para consultar; la clave nunca en URL, registro ni evento; respuestas indistinguibles; bloqueo por código y por origen; la IP no se guarda en claro (solo un HMAC, D3); `Cache-Control: no-store`; el administrado solo descarga documentos de respuesta de su expediente. El personal conserva el acceso de 003 sin ampliarlo (FR-028) | ✅ | ✅ |
| V. Legalidad del procedimiento | Mesa de Partes archiva solo lo que ingresó y no requiere más curso, y no responde ni observa. El archivo no elimina nada ni reabre plazos | ✅ | ✅ |
| VI. Simplicidad operable | Sin contenedores ni dependencias nuevas. Los contadores van en PostgreSQL, que ya se respalda, en vez de ampliar el uso de Redis (ADR-017). Los límites se ajustan con variables de entorno (D10) | ✅ | ✅ |
| VII. Calidad verificable | Unitarias (dominio de estados, contadores, normalización de origen), integración (concurrencia real, disparadores, contadores atómicos), contrato, componentes, E2E de las 4 historias, k6 contra SC-011 y la **regresión de 003** (fase 4 y sección de impacto) | ✅ | ✅ |
| VIII. Arquitectura documentada y viva | **ADR-016** (acceso público de consulta) y **ADR-017** (almacén de contadores) ya registrados; C4 nivel 3 actualizado. El resto de `docs/` se actualiza en la fase 4 como **excepción registrada** (ver «Seguimiento de complejidad»), con T116 obligatoria antes del PR | ✅ | ✅ (con excepción) |
| Documentación de referencia | Respeta ADR-001 a ADR-015. El componente «Respuestas y Consulta» del C4 se divide en dos módulos (D1) y queda registrado | ✅ | ✅ |

**Resultado**: la puerta pasa sin violaciones. La tabla de seguimiento de complejidad queda vacía. Dos
ajustes de la spec (D4 y D7) están aprobados e incorporados a `spec.md`; no queda ninguna confirmación
pendiente de ellos.

## Actualización de `docs/` en este plan

Este plan **ya aplicó** estos cambios (Principio VIII), y solo estos:

| Documento | Cambio | Motivo |
|---|---|---|
| `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` | Se **agregan ADR-016** (acceso público de consulta con código y clave) y **ADR-017** (contadores de intentos en PostgreSQL), y la tabla «Estado de las decisiones de la funcionalidad 005». ADR-001 a ADR-015 no se modifican | Decisiones transversales (D2, D4) |
| `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md` | La fila «Respuestas y Consulta» se divide en **Respuestas** y **Consulta**; se agrega el archivo a Derivación y las relaciones nuevas por puerto | D1 |

**No se actualizan en este plan** (se hacen en las tareas de cierre, fase 4): el diseño interno de
módulos (`docs/03-diseño-de-software/`, T112), `Nivel4-Diagrama-de-Codigo.md` (T113),
`componentes-arquitectonicos.md` (T116, **obligatoria**) y los diagramas SVG de `img/` (T117,
opcional). Se dejan para después porque dependen de la forma final del código y no cambian ninguna
decisión. Es una **excepción registrada** a la actualización «en cada plan» (Principio VIII), con su
condición de cierre, en «Seguimiento de complejidad».

## Impacto en 003 y en 002 (regresión)

Cambios sobre lo ya entregado, todos aditivos o de un predicado:

| Qué | Cambio | Riesgo | Prueba de regresión |
|---|---|---|---|
| `ConsultaAcceso` (ADR-015) | `Acceso` gana `archivado: boolean`; los demás campos y su significado **no cambian**: un expediente archivado sigue dando acceso de lectura mientras la derivación esté vigente. `contarPendientesDeAccion` excluye lo archivado | Alto: lo usan Recepción, Administración y Derivación | Pruebas de `accesoDeArea` con y sin archivo; desactivar un área con solo derivaciones archivadas ahora es posible |
| Bandeja y enviados | Predicado `archivada_en IS NULL`; índices parciales ajustados | Medio: rendimiento (k6 de 003) | Contrato y E2E de bandeja y enviados sin cambio; mismos conteos con expedientes no archivados; plan de ejecución con `EXPLAIN` en la prueba de integración |
| Derivar, confirmar, devolver | Se niegan con `409 EXPEDIENTE_ARCHIVADO`, dentro del bloqueo existente | Bajo | Una prueba por acción; la concurrencia archivar/derivar de SC-010 |
| Recepción: lista «por derivar» y marcar revisado | El expediente archivado sale de la lista; no se puede marcar como revisado | Bajo | Las pruebas de 002 de lista y revisión, sin cambio |
| Disparadores de `derivacion.derivacion` y `recepcion.expediente` | Se permite fijar **una vez** la marca nueva (`archivada_en`; en el expediente, `archivado_en` y `archivado_por`): única excepción a FR-006 de 003; el estado y los datos de negocio de la derivación no cambian; todo lo demás sigue inmutable | Medio | Pruebas de migraciones de 002 y 003 (`migraciones*.test.ts`) más los casos de la marca |
| Verificación de documentos (FR-033 de 003 y FR-027) | `DocumentosExternos` pasa a recibir **varias fuentes** (derivación y respuestas) | Bajo | Prueba de que no se informan como huérfanos ni los documentos de derivación ni los de respuesta |
| Plantillas de correo | Se agrega `AVISO_RESPUESTA` al `CHECK` de `notificaciones.envio` | Bajo | Pruebas de Notificaciones de 002 |

## Fases

Cada fase termina con **su propio criterio de verificación** y se integra solo con la CI en verde. Las
estimaciones son de trabajo efectivo; el calendario deja la tarde del lunes y el martes de colchón.

| Fase | Contenido | Historia | Cuándo | Se verifica con |
|---|---|---|---|---|
| **0. Base** | Rama y ADR (hechos en este plan); catálogo de acciones del historial; variables de entorno con `zod`; reglas de dependency-cruiser para los módulos nuevos; esqueletos de `respuestas` y `consulta` con su composición en `aplicacion.ts`; migración `010` | — | vie 11 (tarde) | `npm run typecheck`, `lint`, `depcruise`; arranque sin rutas nuevas; pruebas de 001 a 003 sin cambio |
| **1. Respuesta** | Registrar respuesta con texto y documentos, aviso por correo, historial, listar respuestas del expediente para el personal, verificación de documentos con varias fuentes; pantalla «Responder» | **1** (P1) | vie 11 – sáb 12 | Escenarios 1 a 9 de la historia 1; pruebas de integración de competencia y de correo fallido; E2E «responder» |
| **2. Consulta** | Migración `011`, contadores, `consulta` con estados y recorrido, descarga, límites, respuestas indistinguibles, evento de auditoría; pantalla pública | **3** (P1) | sáb 12 – dom 13 | Escenarios 1 a 10 de la historia 3; pruebas de seguridad (SC-005, SC-006, SC-007); E2E de la consulta |
| **3. Archivo** | Migración `012`; archivar (área y Mesa de Partes), solo lectura, vista de archivados; ajustes de 003 y de Recepción; pantallas; **regresión de 003** completa | **4** (P2) | dom 13 (noche) – lun 14 (mañana) | Escenarios 1 a 9 de la historia 4; toda la suite de 003 en verde; SC-009 y SC-010 |
| **4. Cierre** | E2E de punta a punta (responder → consultar → archivar → consultar), k6 de consulta y de respuesta, validación manual y `validacion.md`, docs pendientes de la sección anterior | — | lun 14 (tarde) | SC-001 a SC-011 según corresponda; CI en verde |
| **5. Conformidad** *(recortable)* | Migración `013`; conformidad del voucher y su ficha; pantalla | **2** (P2) | mar 15 (mañana), hasta las 12:00 | Escenarios 1 a 7 de la historia 2 |

**Congelamiento**: el martes 15 a las 12:00 no se agrega funcionalidad nueva; el resto del día es para
`validacion.md`, la CI y la entrega antes de las 23:00.

**Cómo se corta la fase 5 sin afectar a las demás**:

- Es la **única** que usa la migración `013`, y su tabla no es referenciada por ninguna otra.
- El voucher y su visibilidad solo para el área de atención ya existen desde 003 (`Acceso.voucher`):
  la fase 5 no cambia ese acceso.
- Respuesta, consulta y archivo **no dependen** de la conformidad (FR-010: no se exige antes de
  responder; FR-011: no se muestra al administrado).
- Las rutas, los casos de uso y la pantalla de la conformidad van en archivos propios dentro de
  `respuestas` (`conformidad-*`); recortarla es no integrar esa rama, sin revertir nada.
- Si se recorta, se anota en `validacion.md` y el requisito sigue pendiente (Principio III).

**Cómo se corta, si hiciera falta, algo más** (en este orden, de menor a mayor daño): la vista de
archivados con búsqueda (se deja solo el filtro por fecha), el reintento manual del aviso desde el detalle,
el archivo por Mesa de Partes (queda solo el de áreas). **No se recorta** la regresión de 003 ni las
pruebas de seguridad de la consulta.

## Estructura del proyecto

### Documentación (esta funcionalidad)

```text
specs/005-respuesta-consulta-archivo/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones D1 a D13
├── data-model.md        # Fase 1: tablas, estados y reglas
├── quickstart.md        # Fase 1: guía de validación
├── contracts/
│   ├── openapi.yaml           # rutas nuevas y ajustes
│   └── api-publica-modulos.md # puertos y `index.ts` de cada módulo
└── tasks.md             # Fase 2 (/speckit-tasks; NO lo crea este plan)
```

### Código fuente

```text
backend/
├── migrations/
│   ├── 010_respuestas.sql
│   ├── 011_consulta.sql
│   ├── 012_archivo.sql
│   └── 013_conformidad.sql                     # fase recortable
├── src/
│   ├── aplicacion.ts                           # compone los módulos nuevos e inyecta los puertos
│   ├── shared/config.ts                        # variables nuevas (D10)
│   └── modules/
│       ├── respuestas/                         # NUEVO
│       │   ├── domain/        respuesta, documento-respuesta, conformidad-voucher, politica-respuesta,
│       │   │                  y los puertos: compuerta-expediente, consulta-expedientes, archivos,
│       │   │                  notificador, registro-historial
│       │   ├── application/   registrar-respuesta, subir-documento-respuesta, listar-respuestas,
│       │   │                  registrar-conformidad, consultar-conformidad
│       │   ├── infrastructure/ postgres-respuesta.repository, postgres-consulta-respuestas (pública),
│       │   │                  postgres-consulta-documentos (verificación), adaptadores a otros módulos
│       │   ├── presentation/  respuestas.routes / controller / schema
│       │   ├── respuestas.module.ts
│       │   └── index.ts
│       ├── consulta/                           # NUEVO
│       │   ├── domain/        estado-publico, recorrido-publico, textos-publicos, politica-intentos,
│       │   │                  origen, y los puertos: expedientes-publicos, seguimiento, respuestas-publicas,
│       │   │                  areas, verificador-clave, contadores-intentos, registro-historial
│       │   ├── application/   consultar-seguimiento, descargar-documento-respuesta,
│       │   │                  limpiar-contadores
│       │   ├── infrastructure/ postgres-contadores-intentos, argon2-verificador-clave, adaptadores
│       │   ├── presentation/  consulta.routes / controller / schema, origen.middleware
│       │   ├── consulta.module.ts
│       │   └── index.ts
│       ├── derivacion/                         # AMPLIADO
│       │   ├── domain/        archivo-expediente, politica-archivo; SituacionExpediente gana `archivado`
│       │   ├── application/   archivar-expediente, consultar-archivados
│       │   ├── infrastructure/ postgres-compuerta-expediente, postgres-seguimiento
│       │   └── presentation/  rutas de archivo y de archivados
│       ├── recepcion/                          # AJUSTES MENORES (D5, D8)
│       ├── historial/                          # catálogo de acciones
│       └── notificaciones/                     # plantilla AVISO_RESPUESTA
├── tests/{unit,integration,contract}/{respuestas,consulta,derivacion,recepcion}/
frontend/src/
├── api/{respuestas,consulta,archivo}.ts
├── paginas/{respuestas,archivo}/ y paginas/publico/Seguimiento.tsx
└── componentes/{DialogoResponder,DialogoArchivar,DialogoConformidad,RecorridoPublico}.tsx
e2e/respuesta.spec.ts, consulta.spec.ts, archivo.spec.ts, conformidad.spec.ts
perf/consulta.k6.js, respuestas.k6.js
```

**Decisión de estructura**: igual que 003, un módulo por componente del C4, con la misma estructura
(`domain`, `application`, `infrastructure`, `presentation`). Las carpetas y los sufijos de archivo van en
inglés (`.use-case.ts`, `.repository.ts`, `.port.ts`, `.adapter.ts`, `.routes.ts`, `.controller.ts`,
`.schema.ts`) y los conceptos del negocio en español, como en los módulos existentes.

## Seguimiento de complejidad

Se anota como costo, no como violación, la **duplicación deliberada** de un adaptador Argon2 pequeño en
`consulta` (D4) a cambio de no importar Recepción desde el dominio de la consulta.

| Excepción | Por qué es necesaria | Alternativa más simple descartada |
|---|---|---|
| **Principio VIII y «Documentación de referencia»**: el diseño interno de módulos (T112), `Nivel4` (T113), `componentes-arquitectonicos.md` (T116) y los SVG (T117) se actualizan en la **fase 4**, no en este plan. El ADR-016, el ADR-017 y el C4 nivel 3 **sí** se actualizaron en el plan | Esos documentos describen clases, carpetas y flujos que dependen de la **forma final del código**; escribirlos hoy obliga a rehacerlos tras la implementación y el plazo (2026-12-15, 23:00) no admite el retrabajo. Ninguno cambia una decisión ya registrada | Actualizarlos todos en el plan: se descartó por el retrabajo. **Condición de cierre**: T112, T113 y **T116 (obligatoria)** deben estar cerradas **antes de integrar el PR** (T115 lo verifica); T117 (SVG) sigue opcional y, si se omite, se anota en `validacion.md` |
