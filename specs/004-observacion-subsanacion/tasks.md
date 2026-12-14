---
description: "Lista de tareas de la funcionalidad 004-observacion-subsanacion"
---

# Tareas: Observación y subsanación de expedientes (004-lite)

**Entrada**: documentos de diseño de `specs/004-observacion-subsanacion/`
([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md),
[contracts/](contracts/), [quickstart.md](quickstart.md), [ADR-024 a ADR-031](adr/), aprobados el 2026-12-13).

**Plazo**: corte el **lunes 2026-12-14 a las 14:00**; cierre del proyecto el martes 2026-12-15 a las 23:00
**[SUPUESTO]** (plan 005).

**Alcance de este archivo**: solo planifica. **No se escribe código en este paso.** Todas las tareas empiezan en
`[ ]`; `[X]` se reserva para trabajo **verificado** (ejecutado y en verde, o revisado por el responsable).

**Pruebas**: se incluyen por pedido y **se escriben primero** (deben fallar antes de implementar, comprobado en la
primera corrida con Docker, o anotado como **no comprobado** en `validacion.md`).

## Formato: `- [ ] T### [P?] [USn] Descripción con ruta`

- **[P]**: paralelizable (archivos distintos, sin dependencias pendientes).
- **[USn]**: historia de la spec. **US1** observar · **US2** el administrado se entera (aviso y consulta) · **US3**
  subsanar con el mismo código · **US4** vista del área · **US5** el reporte no cambia. La fase F (cierre) no lleva
  historia.
- **[CC]**: la **ejecuta Claude Code** (sin Docker): `prettier --check`, `typecheck`, `lint`, `depcruise`, pruebas
  **unitarias** y de **componentes**.
- **[MANUAL]**: la **corre el responsable**, con Docker (integración, contrato, E2E, k6) o a mano. **Claude no la
  ejecuta.**
- **Escribir prueba de integración / contrato / E2E / k6**: la escribe Claude y **no la ejecuta**; se corre en la
  tarea `[MANUAL]` de cierre de su fase.
- **Citas al modelo**: `data-model.md › tabla.campo` remite a la definición canónica de la restricción; la tarea no
  la repite.
- **Hn / An / Bn / Cn / Dn / Rn**: escenarios de [quickstart.md](quickstart.md). **FR / SC**: spec.
- Rutas desde la raíz del repositorio. `B/` = `backend/src/modules`, `BT/` = `backend/tests`, `F/` =
  `frontend/src`, `FT/` = `frontend/tests`.

## Qué se ejecuta dónde

| Quién | Qué | Comandos |
|---|---|---|
| **Claude Code** [CC] | prettier, lint, typecheck, depcruise, unitarias y de componentes | `cd backend && npm run typecheck && npm run lint && npm run depcruise && npm run test:unit` · `cd frontend && npm run typecheck && npm run lint && npm test` · `npx prettier --check <rutas tocadas>` |
| **Responsable** [MANUAL] | integración y contrato (Testcontainers → Docker), E2E (Playwright), k6, demostración con Mailpit | `cd backend && npm run test:integration` · `npm run test:contract` · `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build` y `cd e2e && npx playwright test observacion` · `k6 run perf/consulta.k6.js` y `perf/subsanacion.k6.js` |

## Fases y orden de recorte

| Fase | Contenido | Núcleo |
|---|---|---|
| **A** | Migración 013, dominio, observar y aviso por correo | Sí |
| **B** | Consulta pública y subsanación (backend), descarga de versiones por API, reporte sin cambios | Sí |
| **C** | Frontend de observar y de subsanar, E2E | Sí |
| **D** | Detalle de la subsanación y descarga de versiones (**núcleo mínimo**), k6 | Sí (no se recorta en silencio) |
| **E1 → E4** | **Recortables, en este orden de recorte**: E1 marca de solo lectura en Mesa de Partes · E2 historial de observaciones anteriores en pantalla · E3 marca «observado» en bandejas · E4 reenvío manual del aviso (**opcional**) | No |
| **F** | Cierre: `docs/`, specs 002/003/005/007, `validacion.md` | Sí |

**No entran**: pasos nuevos del recorrido público (FR-015, ADR-028) ni bloqueo de responder/archivar con
observación vigente ([PENDIENTE] 3). **Si no hay tiempo ni para C**: se entrega A + B demostrados por API y Mailpit,
y se declara.

---

## Fase A: Migración 013, dominio, observar y aviso por correo (US1, US2) 🎯 núcleo

**Meta**: un usuario de un área con atención vigente observa un expediente por la API; el aviso llega a Mailpit sin
motivo ni clave; Mesa de Partes recibe 403; las derivaciones no cambian.

### Pruebas primero (deben fallar)

- [X] T001 [US1] Volver a listar `backend/migrations/` y confirmar que el último archivo es `012_archivo.sql` (la 013 sigue libre; la reserva `013_conformidad.sql` de 005 pasaría a la 014). Si hay otra 013, parar y avisar al responsable.
- [X] T002 [P] [US1] Escribir prueba de integración `BT/integration/observaciones/migraciones-observaciones.test.ts`: esquema con 3 tablas, `app_mesa_partes` solo con `SELECT, INSERT`, `UPDATE`/`DELETE`/`TRUNCATE` fallan, `UNIQUE` y disparadores de «una sola vigente» (`data-model.md › observacion.numero`, `observacion.clave_idempotencia`, `subsanacion.observacion_id`, `documento_subsanacion.reemplaza_documento_id`), CHECK `envio_plantilla_valida` con 4 plantillas, `Down` (A1). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `migraciones-observaciones.test.ts` (esquema, permisos, UNIQUE y disparadores, inalterabilidad, CHECK de plantillas, Down); integración 81 suites y 695 pruebas pasadas._
- [X] T003 [P] [US1] Escribir prueba unitaria `BT/unit/observaciones/politica-observacion.test.ts`: tabla de casos (rol, solo conocimiento, sin recepción, sin derivación, archivado, ya vigente) **y la misma tabla contra `PoliticaRespuesta`** para detectar divergencias (FR-001, FR-003, FR-004).
- [X] T004 [P] [US1] Escribir prueba unitaria `BT/unit/observaciones/observacion.test.ts`: motivo de 1, 2000 y 2001 caracteres, con espacios de los extremos y solo espacios (`data-model.md › observacion.motivo`); `responsable_rol` válido (`data-model.md › observacion.responsable_rol`) (A3).
- [X] T005 [P] [US2] Escribir prueba unitaria `BT/unit/observaciones/plantilla-aviso-observacion.test.ts`: el cuerpo **no contiene el motivo ni la clave**, menciona el código, escapa HTML (SC-002, FR-014, FR-036).
- [X] T006 [P] [US1] Escribir prueba unitaria `BT/unit/historial/acciones-observaciones.test.ts`: `ACCIONES` incluye las cinco acciones nuevas y el detalle no usa claves prohibidas (ADR-030).
- [X] T007 [P] [US1] Escribir prueba unitaria `BT/unit/derivacion/compuerta-bloquear.test.ts` para `bloquear(expedienteId)` aditivo (devuelve `{ archivado }`), sin editar `compuerta-expediente.test.ts` (H5, ADR-027).
- [X] T008 [US1] Crear dobles `BT/unit/observaciones/dobles.ts` (repositorio, compuerta, acceso, expedientes, notificador, historial, reloj) a imagen de `BT/unit/respuestas/dobles.ts`.
- [X] T009 [US1] Escribir prueba unitaria `BT/unit/observaciones/registrar-observacion.use-case.test.ts`: éxito, sin permiso (registra `ACCESO_DENEGADO`), archivado, ya vigente, repetición con la misma `Idempotency-Key`, todo o nada con historial o cola caídos, sin correo → `SIN_CORREO` (A2 a A8, A11, A13).
- [X] T010 [P] [US1] Escribir prueba unitaria `BT/unit/observaciones/preparar-listar-observaciones.use-case.test.ts`: `puedeObservar` y su motivo, listado con estado del aviso por la cadena `envio_id` → `reenvioDe` (ADR-029).
- [X] T011 [P] [US1] Escribir prueba de integración `BT/integration/observaciones/condicion-observado.test.ts`: `observadosEntre` con hasta 50 ids en **una** consulta, vigente vs. subsanada (ADR-028, `data-model.md` §6). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `condicion-observado.test.ts` (sin ids, vigente vs. subsanada, segunda observación, 50 ids en una consulta)._

### Implementación

- [X] T012 [US1] Escribir `backend/migrations/013_observaciones.sql`: esquema `observaciones`, función `impedir_modificacion()`, tablas `observacion`, `subsanacion` y `documento_subsanacion` con sus CHECK, `UNIQUE`, índices, disparadores y `GRANT SELECT, INSERT` (`data-model.md › observacion.*`, `subsanacion.*`, `documento_subsanacion.*`), y la ampliación de `notificaciones.envio` con `AVISO_OBSERVACION`; bloque `Down` (depende de T001). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): la 013 se aplica y la ejercitan `migraciones-observaciones.test.ts` (tablas, GRANT, disparadores, `AVISO_OBSERVACION`, `Down`) y el resto de la integración._
- [X] T013 [P] [US1] Añadir `SUBSANACION_MAX_ARCHIVOS` (por defecto 10, rango 1 a 20, límite técnico FR-038) en `backend/src/shared/config.ts` y exponerlo en la configuración de observaciones junto a `avisoUrl`.
- [X] T014 [P] [US2] Añadir `'AVISO_OBSERVACION'` al tipo `PlantillaCorreo` en `B/notificaciones/domain/mensaje-correo.ts` (y a lo que lo exporte en `B/notificaciones/index.ts`).
- [X] T015 [P] [US1] Añadir las cinco acciones nuevas (`OBSERVACION_REGISTRADA`, `SUBSANACION_RECIBIDA`, `DOCUMENTO_SUBSANACION_INCORPORADO`, `DOCUMENTO_SUBSANACION_REEMPLAZADO`, descarga de versión anterior según ADR-030) a `ACCIONES` en `B/historial/domain/evento.ts`.
- [X] T016 [US1] Crear el dominio `B/observaciones/domain/observacion.ts` (entidad, `numero`, motivo recortado, errores `OBSERVACION_YA_VIGENTE` y de entrada, según el patrón de `backend/src/shared/errores.ts`) citando `data-model.md › observacion.motivo` y `observacion.numero`.
- [X] T017 [P] [US1] Crear `B/observaciones/domain/politica-observacion.ts` copiada de `B/respuestas/domain/politica-respuesta.ts` (D-03 sigue [PENDIENTE]).
- [X] T018 [P] [US1] Declarar los puertos en `B/observaciones/domain/`: `compuerta-expediente.port.ts`, `acceso-de-area.port.ts`, `consulta-expedientes.port.ts`, `archivos-subsanacion.port.ts`, `notificador.port.ts`, `registro-historial.port.ts`, `observacion.repository.ts`, `observaciones-publicas.ts` (firmas de `contracts/api-publica-modulos.md` §2).
- [X] T019 [US1] Añadir `bloquear(expedienteId): { archivado }` a `B/derivacion/domain/compuerta-expediente.ts` y `B/derivacion/infrastructure/postgres-compuerta-expediente.ts` (bloqueo `derivacion:<id>`; cambio aditivo, sin editar pruebas existentes).
- [X] T020 [US1] Implementar `B/observaciones/infrastructure/postgres-observacion.repository.ts` (insertar observación, `vigenteDe`, `deExpediente`, búsqueda por clave de idempotencia; traduce el disparador a `OBSERVACION_YA_VIGENTE`) (depende de T012, T016, T018). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `observar.test.ts` (insertar, vigente, repetición con la misma clave, disparador → `OBSERVACION_YA_VIGENTE`) y `concurrencia-observar.test.ts`._
- [X] T021 [P] [US1] Implementar `B/observaciones/infrastructure/postgres-condicion-observado.ts` (`crearCondicionObservado(pool)`, una consulta, ADR-028); base compartida de E1 y E3. — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `condicion-observado.test.ts`._
- [X] T022 [P] [US1] Implementar `B/observaciones/infrastructure/historial.adapter.ts` (entidad `EXPEDIENTE`, registra antes de confirmar, ADR-030). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `observar.test.ts` (evento `OBSERVACION_REGISTRADA`; `ACCESO_DENEGADO` sin el motivo) y `aviso-observacion.test.ts` (historial caído → nada queda)._
- [X] T023 [P] [US2] Implementar `B/observaciones/infrastructure/plantilla-aviso-observacion.ts` y `notificaciones.adapter.ts` (programar el aviso, `envioId` generado antes de guardar, estados PENDIENTE/ENVIADO/FALLIDO/SIN_CORREO, ADR-029), copiados de `B/respuestas/infrastructure/`.
- [X] T024 [P] [US1] Implementar `B/observaciones/infrastructure/recepcion-expedientes.adapter.ts` (`obtener`, `datosParaAviso`) sobre el `index.ts` de Recepción. — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `aviso-observacion.test.ts` (A7 y A8: `datosParaAviso`, con y sin correo) y `observar.test.ts` (expediente inexistente 404, archivado 409: `obtener`). No cubre `documentosPresentados` ni `identidadParaHistorial` (T060)._
- [X] T025 [US1] Implementar los casos de uso `B/observaciones/application/preparar-observacion.ts`, `registrar-observacion.ts`, `listar-observaciones.ts` y `estado-aviso.ts` (política tras el bloqueo, todo o nada, aviso y evento en la misma transacción) (depende de T015, T017, T019, T020, T022 a T024).
- [X] T026 [US1] Implementar `B/observaciones/presentation/observaciones.controller.ts`, `observaciones.routes.ts` y `observaciones.schema.ts` para `GET …/preparacion`, `POST …/observaciones` (con `Idempotency-Key`, `requerirRol`) y `GET …/observaciones` (contrato `contracts/openapi.yaml`). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `observar.test.ts` (rutas HTTP, roles, `Idempotency-Key`) y `observaciones.contract.test.ts` (preparación, POST y GET)._
- [X] T027 [US1] Crear `B/observaciones/observaciones.module.ts` e `index.ts` (fábricas `crearObservacionesPublicas`, `crearCondicionObservado`, `crearDocumentosSubsanacion` solo como las vaya habilitando cada fase; `crearModuloObservaciones`). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): el módulo lo ejercitan todas las suites de `integration/observaciones` y el E2E; no tiene prueba propia._
- [X] T028 [US1] Componer en `backend/src/aplicacion.ts`: `crearCompuertaExpediente(pool)` y `crearConsultaAcceso(pool)` inyectadas, módulo creado después de `respuestas` y antes de `consulta`, `observaciones.rutas` montado tras `cambioContrasenaObligatorio` junto a `respuestas.rutas`. — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): la composición de `aplicacion.ts` la ejercitan `observar.test.ts` (403 por rol y 428 sin `Idempotency-Key`, ya dentro de la aplicación compuesta) y el E2E `observacion-subsanacion.spec.ts` sobre el sistema real; no tiene prueba propia del orden de montaje._
- [X] T029 [P] [US1] Añadir las cinco reglas de dependency-cruiser en `backend/.dependency-cruiser.cjs` (`observaciones-sin-pares`, `consulta-`, `derivacion-`, `recepcion-` y `respuestas-sin-observaciones`; `contracts/api-publica-modulos.md` §6).
- [X] T030 [US1] Fusionar en `backend/openapi/openapi.yaml` las rutas `/observaciones/expedientes/{expedienteId}/preparacion` y `…/observaciones` (GET y POST) y sus esquemas de `contracts/openapi.yaml`.
- [X] T031 [P] [US1] Escribir prueba de contrato `BT/contract/observaciones.contract.test.ts` contra `openapi.yaml` (201, 400, 403, 409). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `observaciones.contract.test.ts`; contrato 20 suites y 146 pruebas pasadas._
- [X] T032 [US1] Escribir prueba de integración `BT/integration/observaciones/observar.test.ts` (A2 a A6, A12, A13): permisos por rol, archivado, ya vigente, derivaciones intactas antes y después (SC-008). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `observar.test.ts` (A2 a A6, A12, A13 y listado/acceso FR-029)._
- [X] T033 [P] [US2] Escribir prueba de integración `BT/integration/observaciones/aviso-observacion.test.ts` con Mailpit (A7 a A9, A11): sin motivo ni clave, SIN_CORREO, SMTP caído → FALLIDO con la observación vigente, historial o cola caídos → nada queda. — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `aviso-observacion.test.ts` (A7 a A9 y A11, con Mailpit)._
- [X] T034 [P] [US1] Escribir prueba de integración `BT/integration/observaciones/concurrencia-observar.test.ts`: dos observaciones simultáneas, exactamente una prospera (A6, SC-010). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `concurrencia-observar.test.ts` (dos y ocho observaciones simultáneas, una sola prospera)._

### Verificación de la fase A

- [X] T035 [CC] [US1] Ejecutar `npx prettier --check` sobre lo tocado, `typecheck`, `lint`, `depcruise` (0 violaciones) y `npm run test:unit` en `backend/`; deben pasar T003 a T010.
- [X] T036 [MANUAL] [US1] Correr `npm run migrar:dev`, `npm run test:integration` (T002, T011, T032 a T034) y `npm run test:contract` (T031) en `backend/`; anotar resultados y la primera corrida en rojo. — _ejecutada por el responsable: integración 63 pruebas en 5 suites y contrato 7 pruebas, verdes_
- [X] T037 [MANUAL] [US2] **Punto de verificación A**: levantar Compose de pruebas, observar un expediente por la API con un usuario de área y ver el aviso en Mailpit sin motivo ni clave; Mesa de Partes recibe 403; las derivaciones no cambian (quickstart A1 a A13). — _Cerrada con CI #105 (commit 3dddf85, verde, 2026-12-13): el E2E `observacion-subsanacion.spec.ts` (66 pruebas pasadas en 2,4 min) recorre observar, aviso en Mailpit sin motivo ni clave, consulta pública y subsanación sobre el sistema real. Mesa de Partes 403 y derivaciones intactas: `observar.test.ts` (A4, A12). El límite de Caddy ya estaba verificado con el stack real._
  - _Verificación con el stack real (por el responsable)_: **hecha** — Caddy arranca con la configuración nueva (healthy); un envío de 34 000 000 bytes a `/api/v1/publico/seguimiento/subsanacion` recibe `413` sin cuerpo de Caddy y uno de 32 000 000 bytes pasa a la aplicación (`403 CSRF_RECHAZADO` por falta de cabecera). **Diferido al E2E de la fase C**: el recorrido observar, consultar y subsanar con Mailpit; por eso la tarea sigue sin marcar.

---

## Fase B: Consulta pública y subsanación en backend (US2, US3, US5) 🎯 núcleo

**Meta**: el administrado ve la observación con su motivo y subsana con código y clave en una sola petición; los
límites de la consulta se aplican; el área puede bajar versiones por API; el reporte no cambia.

### Pruebas primero (deben fallar)

- [X] T038 [P] [US3] Escribir prueba unitaria `BT/unit/observaciones/documento-version.test.ts`: vigencia, reemplazo de inexistente, de otro expediente, ya reemplazado, de una versión de subsanación, `AGREGA` con documento y `REEMPLAZA` sin él (`data-model.md › documento_subsanacion.accion`, `reemplaza_documento_id`, `reemplaza_origen`). _Verificada: unitaria verde._
- [X] T039 [US3] Escribir prueba unitaria `BT/unit/observaciones/subsanar-expediente.use-case.test.ts`: éxito, repetida, sin observación vigente, archivado, reemplazo no vigente, todo o nada, un envío rechazado descarta temporales (B3, B8 a B13) (amplía `dobles.ts`). _Verificada: unitaria verde._
- [X] T040 [P] [US2] Escribir prueba unitaria `BT/unit/consulta/seguimiento-con-observacion.test.ts`: `observacion` ausente sin vigente, textos del aviso destacado, recorrido sin cambios, **`calcularEstado` sin cambios** (B1, B2, FR-015, FR-016). _Verificada: unitaria verde._
- [X] T041 [P] [US3] Escribir prueba unitaria `BT/unit/consulta/subsanar.use-case.test.ts`: autentica y delega, `401` indistinguible, `ORDEN_DE_CAMPOS_INVALIDO` (B4, B5). _Verificada: unitaria verde._
- [X] T042 [P] [US3] Escribir prueba unitaria `BT/unit/recepcion/subida-multiple.test.ts`: `crearSubidaMultiple`, `antesDelPrimerArchivo` corre antes de escribir, tope `maximoArchivos` (FR-038) y 0 bytes con campos en mal orden (ADR-025). _Verificada: unitaria verde._
- [X] T043 [P] [US3] Escribir prueba unitaria `BT/unit/observaciones/descargar-documento-subsanacion.use-case.test.ts`: evento **antes** de entregar, historial caído → `503 AUDITORIA_NO_DISPONIBLE` sin archivo, sin acceso → `ACCESO_DENEGADO` (D3, D4, FR-033). _Verificada: unitaria verde._
- [ ] T044 [P] [US2] Escribir prueba de integración `BT/integration/consulta/consulta-observacion.test.ts` (B1, B2): `observacion` con `desde`, `motivo` y documentos vigentes; ausente si nunca observado o ya subsanado; sin nombres de personal ni huella. _escrita, sin correr._
- [ ] T045 [US3] Escribir prueba de integración `BT/integration/observaciones/subsanar.test.ts` (B3, B7 a B10, B12, B13) con los `BT/fixtures/archivos` de 002: válida, archivos inválidos, 11 archivos, reemplazo no vigente, sin observación, archivado, repetición, todo o nada; el contador de intentos no sube con archivos inválidos. _escrita, sin correr._
- [ ] T046 [P] [US3] Escribir prueba de integración `BT/integration/observaciones/subsanar-credenciales.test.ts` (B4 a B6, B15), con la forma de `BT/integration/consulta/tiempo-respuesta.test.ts`: indistinguibilidad (SC-007), bloqueo `429`, orden de campos, **una sola reserva** de contadores. _escrita, sin correr._
- [ ] T047 [P] [US3] Escribir prueba de integración `BT/integration/observaciones/concurrencia-reemplazo.test.ts` (B11, SC-010): dos subsanaciones sobre el mismo documento, una prospera. _escrita, sin correr._
- [ ] T048 [P] [US3] Escribir prueba de integración `BT/integration/observaciones/verificar-documentos-subsanacion.test.ts` (B14): los documentos de subsanación se verifican, no se informan como huérfanos, la alteración da `DOCUMENTO_ALTERADO`. _escrita, sin correr._
- [ ] T049 [P] [US4] Escribir prueba de integración `BT/integration/observaciones/descarga-version.test.ts` (D2 a D4) sobre la API: listado por documento con AGREGA/REEMPLAZA y huella, descarga de versión de subsanación y de la original, sin acceso → 403. _escrita, sin correr._
- [ ] T050 [P] [US5] Escribir prueba de integración `BT/integration/reportes/equivalencia-con-observacion.test.ts` (R3, R4, SC-009): En trámite, Respondido y Archivado con observación vigente coinciden con la consulta antes, durante y después de subsanar; `?estado=OBSERVADO` → `400`. _escrita, sin correr._
- [X] T051 [P] [US5] Escribir prueba unitaria `BT/unit/reportes/reportes-no-menciona-observaciones.test.ts` (R5, ADR-031). _Verificada: unitaria verde._
- [ ] T052 [P] [US5] Escribir prueba de contrato nueva `BT/contract/reportes-observado.contract.test.ts` (`OBSERVADO` → 400) **sin editar** `reportes.contract.test.ts` (H4). _escrita, sin correr._
- [ ] T053 [P] [US3] Escribir prueba de contrato `BT/contract/subsanacion.contract.test.ts`: multipart, `201`/`200`, `401` y `429` idénticos a la consulta, `ORDEN_DE_CAMPOS_INVALIDO`, `409`, `413`, `422`. _escrita, sin correr._
- [ ] T054 [P] [US2] Escribir prueba de contrato `BT/contract/consulta-observacion.contract.test.ts` (nuevo caso de lista blanca con `observacion`) **sin editar** `consulta-lista-blanca.contract.test.ts` ni `consulta-indistinguible.contract.test.ts`. _escrita, sin correr._

### Implementación

- [ ] T055 [US3] Añadir en Recepción `expedientes.documentosPresentados(expedienteId)` e `identidadParaHistorial(expedienteId)` (puerto en `B/recepcion/domain/expediente.repository.ts`, consulta en `B/recepcion/infrastructure/postgres-expediente.repository.ts`, exposición en `B/recepcion/recepcion.module.ts`); aditivo. _escrita, sin correr; typecheck, lint y depcruise sin errores._
- [ ] T056 [US3] Añadir en Recepción `archivos.crearSubidaMultiple`, `subirTemporalDeEnvio` y `confirmarDeEnvio` con dueño efímero `token_envio_hash` (ADR-026): `B/recepcion/presentation/subida.middleware.ts`, `B/recepcion/application/subir-adjunto.use-case.ts`, `confirmar-adjunto.use-case.ts` y `recepcion.module.ts`; sin cambios de esquema en `recepcion`. _escrita, sin correr; el middleware está cubierto por T042, la composición en recepcion.module.ts solo por integración._
- [ ] T057 [US3] Implementar `B/observaciones/infrastructure/postgres-documentos-subsanacion.ts` (`crearDocumentosSubsanacion(pool)`) y conectarlo como `documentosExternos` en `B/recepcion/application/verificar-documentos.use-case.ts` y `B/recepcion/domain/documentos-externos.port.ts` (FR-027). _escrita, sin correr; sin cambios en verificar-documentos (ya aceptaba lista de fuentes), solo composición._
- [X] T058 [P] [US3] Crear `B/observaciones/domain/documento-version.ts` (dominio puro de versiones y reemplazos) citando `data-model.md › documento_subsanacion.accion`, `documento_subsanacion.reemplaza_documento_id`, `documento_subsanacion.reemplaza_origen`, `documento_subsanacion.clase`. _Verificada: cubierta por T038; typecheck, lint y depcruise sin errores._
- [ ] T059 [US3] Ampliar `B/observaciones/infrastructure/postgres-observacion.repository.ts` con `insertarSubsanacion`, `insertarDocumento` y búsqueda por clave de idempotencia de subsanación (`data-model.md › subsanacion.clave_idempotencia`, `documento_subsanacion.nombre_original`, `tipo_mime`, `tamano_bytes`, `sha256`, `ruta`). _escrita, sin correr._
- [ ] T060 [P] [US3] Implementar `B/observaciones/infrastructure/recepcion-archivos.adapter.ts` (`subirTemporal`, `confirmar`, `descartar`, `leerVerificado` con dueño efímero) y ampliar `recepcion-expedientes.adapter.ts` (`documentosPresentados`, `identidadParaHistorial`). _escrita, sin correr._
- [X] T061 [US3] Implementar `B/observaciones/application/subsanar-expediente.ts` (`bloquear` → validar → confirmar archivos → insertar → eventos en una transacción; idempotente; actor `ADMINISTRADO`) (depende de T058 a T060). _Verificada: cubierta por T039; typecheck, lint y depcruise sin errores._
- [ ] T062 [US3] Implementar `B/observaciones/application/descargar-documento-subsanacion.ts` y las rutas `GET …/subsanaciones/{subsanacionId}/documentos/{documentoId}` en `B/observaciones/presentation/` (evento antes de entregar, huella verificada, acceso por derivación vigente) (D-mínima por API). _escrita, sin correr; el caso de uso está cubierto por T043, las rutas solo por integración (T049)._
- [ ] T063 [P] [US2] Implementar `B/observaciones/infrastructure/postgres-observaciones-publicas.ts` (`crearObservacionesPublicas(pool)`: `vigenteDe` y `documentosVigentes`). _escrita, sin correr._
- [ ] T064 [US2] En Consulta añadir puertos `B/consulta/domain/observaciones-publicas.port.ts` y `subsanaciones.port.ts`; campo opcional `observacion` en `B/consulta/domain/seguimiento-publico.ts`; lectura en `B/consulta/application/consultar-seguimiento.use-case.ts`; textos del aviso destacado en `B/consulta/domain/textos-publicos.ts` (no se toca `estado-publico.ts` ni el recorrido). _escrita, sin correr; el caso de uso está cubierto por T040, la serialización por integración y contrato (T044, T054)._
- [ ] T065 [US3] En Consulta añadir `B/consulta/application/subsanar.use-case.ts` y la ruta `POST /publico/seguimiento/subsanacion` en `B/consulta/presentation/consulta.routes.ts`, `consulta.controller.ts` y `consulta.schema.ts` (`antesDelPrimerArchivo` autentica con `AutenticadorConsulta`, devuelve reservas al acertar, `ORDEN_DE_CAMPOS_INVALIDO`) (depende de T056, T064). _escrita, sin correr; el caso de uso está cubierto por T041, la ruta por integración y contrato (T046, T053)._
- [ ] T066 [US3] Completar la composición en `backend/src/aplicacion.ts` (`crearObservacionesPublicas`, `crearDocumentosSubsanacion`, `observaciones.subsanaciones` hacia `consulta`) y exponer las fábricas en `B/observaciones/index.ts`; verificar el orden de montaje (ruta pública antes de `autenticacion`). _escrita, sin correr._
- [X] T067 [P] [US3] Fusionar en `backend/openapi/openapi.yaml`: `POST /publico/seguimiento/subsanacion`, la descarga de versión, el campo `observacion` en `/publico/seguimiento` y sus esquemas. _Verificada: YAML válido, todas las referencias resuelven y prettier pasa; la validación contra respuestas reales la hace T053/T054 (T069)._

### Verificación de la fase B

- [X] T068 [CC] [US3] Ejecutar `prettier --check`, `typecheck`, `lint`, `depcruise` y `npm run test:unit` en `backend/`; deben pasar T038 a T043 y T051. Ejecutar además `git diff main -- backend/src/modules/reportes backend/src/modules/consulta/domain/estado-publico.ts backend/tests/unit/reportes/filtros-esquema.test.ts backend/tests/integration/reportes/equivalencia-con-seguimiento.test.ts` y comprobar que está **vacío** (R1, ADR-031). _Verificada: prettier --check, typecheck, lint, depcruise sin errores; 94 suites y 1355 pruebas unitarias en verde; diff vacío de reportes/, estado-publico.ts, filtros-esquema.test.ts y equivalencia-con-seguimiento.test.ts._
- [X] T069 [MANUAL] [US3] Correr `npm run test:integration` (T044 a T050) y `npm run test:contract` (T052 a T054) y `npm run verificar-documentos`; las pruebas existentes de 002, 003 y 005 deben pasar **sin editarse**. Incluye `BT/integration/observaciones/observar-derivacion-otra-area.test.ts` (repone los dos casos quitados de `observar.test.ts` en la fase A; escrita; corrió en CI #105). — _Cerrada con CI #105 (commit 3dddf85, verde, 2026-12-13): integración (81 suites, 695 pruebas, incluidas `observar-derivacion-otra-area`, `subsanar`, `subsanar-credenciales`, `concurrencia-reemplazo`, `descarga-version`) y contrato (20 suites, 146 pruebas, incluidas `subsanacion` y `consulta-observacion`) pasadas, con las pruebas de 002, 003 y 005 sin editar. **`npm run verificar-documentos` NO se ejecutó con el stack**; lo cubre la suite `verificar-documentos-subsanacion.test.ts` (íntegro, alterado, faltante, huérfano)._
- [X] T070 [MANUAL] [US3] **Punto de verificación B**: con `curl` o la prueba de integración, observar → consultar → subsanar (un AGREGA y un REEMPLAZA) y ver el historial completo; el reporte y la consulta coinciden (quickstart B1 a B15, R1 a R5). — _Cerrada con CI #105 (commit 3dddf85, verde, 2026-12-13): el E2E recorre observar → consultar → subsanar con un AGREGA y un REEMPLAZA; `subsanar.test.ts` (B3: tres eventos de más) y `reportes-observado.contract.test.ts` y las de equivalencia de reportes cubren historial y R1 a R5. El límite de Caddy ya estaba verificado con el stack real._
  - _Verificación con el stack real (por el responsable)_: **hecha** — Caddy arranca con la configuración nueva (healthy); un envío de 34 000 000 bytes a `/api/v1/publico/seguimiento/subsanacion` recibe `413` sin cuerpo de Caddy y uno de 32 000 000 bytes pasa a la aplicación (`403 CSRF_RECHAZADO` por falta de cabecera). **Diferido al E2E de la fase C**: el recorrido observar, consultar y subsanar con Mailpit; por eso la tarea sigue sin marcar.
  - _Nota (límite de Caddy)_: al levantar el stack, el responsable debe confirmar que Caddy arranca con la configuración nueva (`@subsanacion` con `SUBSANACION_MAXIMO_CUERPO`, 32MiB = 33 554 432 bytes) y que un envío de unos 31 MiB llega a la aplicación y uno de más de 32 MiB lo corta Caddy con `413`. Solo escrito, sin levantar Docker ni `caddy`.
  - _Deuda (no corregida)_: el margen de adjuntos con `ADJUNTO_MAXIMO_CUERPO=11MB` (decimal, 11 000 000 bytes) es de 514 240 bytes frente a los 10 MiB (10 485 760 bytes) de la aplicación.

---

## Fase C: Frontend de observar y de subsanar (US1, US2, US3) 🎯 núcleo

**Meta**: el recorrido completo desde el navegador, sin la API a mano.

### Pruebas primero (deben fallar)

- [X] T071 [P] [US1] Escribir prueba de componente `FT/dialogo-observar.test.tsx`: botón solo con `puedeObservar`, contador de 2000, aviso «lo verá el administrado y no viaja por correo», estado del aviso tras registrar (C1). _Verificada: 11 pruebas en verde (diálogo y botón en el detalle)._
- [X] T072 [P] [US3] Escribir prueba de componente `FT/formulario-subsanacion.test.tsx`: orden del `FormData` (`codigo`, `clave`, `declaraciones`, `archivos`), `Idempotency-Key` en la cabecera, declaración AGREGA/REEMPLAZA con la lista de documentos, errores por archivo con los archivos conservados (C4, C5). _Verificada: 14 pruebas en verde._
- [X] T073 [P] [US2] Escribir prueba de componente `FT/seguimiento-observacion.test.tsx`: aviso destacado con motivo y fecha, formulario, recorrido sin cambios, nada sin observación; la clave no va a `localStorage`, `sessionStorage`, cookies ni URL (C3, C6); **sin editar** `FT/seguimiento.test.tsx`. _Verificada: 6 pruebas en verde; `seguimiento.test.tsx` sin editar._
- [X] T074 [P] [US3] Escribir prueba `FT/cliente-formulario.test.ts` de `enviarFormulario` (`credentials: 'omit'`, sin `Content-Type` manual, `X-Requested-With`). _Verificada: 5 pruebas en verde._

### Implementación

- [X] T075 [P] [US1] Crear `F/api/observaciones.ts` con tipos y clientes de `preparacion`, `registrar` y `listar`. _Verificada: typecheck y lint sin errores; cubierta por T071._
- [X] T076 [P] [US3] Añadir `enviarFormulario` en `F/api/cliente.ts` y `SeguimientoPublico.observacion?` (opcional) más `subsanar` en `F/api/consulta.ts`. _Verificada: typecheck y lint sin errores; cubierta por T072, T073 y T074._
- [X] T077 [US1] Crear `F/componentes/DialogoObservar.tsx` a imagen de `DialogoResponder.tsx` (depende de T075). _Verificada: cubierta por T071._
- [X] T078 [US1] Integrar `DialogoObservar` en `F/paginas/derivacion/DetalleDerivacion.tsx` solo con `puedeObservar`; Mesa de Partes no ve «Observar» (FR-003; `FT/bandeja.test.tsx` sin editar). _Verificada: cubierta por T071; `bandeja.test.tsx` sin editar y en verde. Mesa de Partes ni consulta la preparación._
- [X] T079 [US3] Crear `F/componentes/FormularioSubsanacion.tsx` (depende de T076). _Verificada: cubierta por T072. No reutiliza `SubidaAdjuntos.tsx` (sube un archivo por petición con token); solo reutiliza `mensajeDeRechazo`._
- [X] T080 [US2] Mostrar en `F/paginas/publico/Seguimiento.tsx` el aviso destacado y el `FormularioSubsanacion` solo si hay `observacion`; sin ruta nueva y sin pasos nuevos en `RecorridoPublico.tsx` (FR-015). _Verificada: cubierta por T073; sin ruta nueva ni pasos nuevos en `RecorridoPublico.tsx`._
- [X] T081 [P] [US2] Ajustar `F/estilos.css` solo si el aviso destacado lo exige. _Verificada: sin cambios; la clase `.aviso` existente basta para el aviso destacado._
- [X] T082 [US3] Escribir prueba E2E `e2e/observacion-subsanacion.spec.ts` (C7): ingreso, derivar, recibir, observar, correo en Mailpit, consulta, subsanar y ver el cierre; Mesa de Partes sin «Observar»; sin errores de consola. Sin editar `respuesta.spec.ts` ni `consulta.spec.ts`. — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): `e2e/observacion-subsanacion.spec.ts` pasó en el E2E de 66 pruebas._

### Verificación de la fase C

- [X] T083 [CC] [US3] Ejecutar `prettier --check`, `typecheck`, `lint` y `npm test` en `frontend/` (T071 a T074 en verde; pruebas existentes sin editar) y `typecheck` y `depcruise` en `backend/`. _Verificada: prettier --check, typecheck y lint sin errores; 25 suites y 244 pruebas de componentes en verde con `--maxWorkers=2` (pruebas existentes sin editar); `typecheck` y `depcruise` del backend sin errores._
- [X] T084 [MANUAL] [US3] Levantar el Compose de pruebas y correr `cd e2e && npx playwright test observacion-subsanacion` (T082). — _Cerrada con CI #105 (commit 3dddf85, verde, 2026-12-13): E2E 66 pruebas pasadas en 2,4 min, entre ellas `observacion-subsanacion.spec.ts` y las 3 de `alerta-integridad.spec.ts`._
- [ ] T085 [MANUAL] [US3] **Punto de verificación C**: recorrido completo desde el navegador (quickstart C1 a C7), cronometrando SC-001 y, si se puede, SC-003. **Mínimo para el corte.** — _Sigue abierta, parcial (2026-12-14, sesión manual; `validacion.md` 2.7). Hecho: recorrido manual en `EXP-2026-000001` (C1 a C4, C2, D2 a D4) y cronometraje por el desarrollador, no por un usuario externo: SC-001 35 s, 42 s y 39 s (umbral 1 min); SC-003 4 min 40 s y 4 min 20 s (umbral 5 min, poco margen). Falta: la prueba con 5 usuarios de SC-003 (0 de 5, sin personas disponibles; pendiente de validar con el docente) y los errores de C5 y la comprobación de C6 a mano (los cubre el E2E de CI #105)._

---

## Fase D (núcleo mínimo): Detalle de la subsanación y descarga de versiones (US4) 🎯 núcleo

**Meta**: el área ve qué cambió tras la subsanación y descarga la versión anterior; SC-012 medido. **No se recorta
en silencio** (plan, paso 4 de recorte).

### Pruebas primero (deben fallar)

- [X] T086 [P] [US4] Escribir prueba de componente `FT/detalle-subsanacion.test.tsx`: observación vigente con motivo y quién, fecha de recepción, por documento AGREGA/REEMPLAZA, cuál reemplazó, enlace a la versión anterior; sin acceso, sin contenido (D2, D3). _(Hecha: 9 pruebas en verde; la primera corrida en rojo no se observó, se escribieron junto a la implementación.)_
- [X] T087 [P] [US4] Escribir prueba de componente `FT/marca-observado.test.tsx`: texto «Observado» que **no** es `button` ni `role="button"` (compatible con `FT/bandeja.test.tsx`, que busca `/observ/i` entre botones). _(Hecha: 2 pruebas en verde.)_

### Implementación

- [X] T088 [US4] Añadir a `F/api/observaciones.ts` el cliente del detalle (`listar` con subsanaciones y documentos) y la URL de descarga de versión (misma pieza que T075; depende de T075). _(Hecha y verificada.)_
- [X] T089 [US4] Crear `F/componentes/MarcaObservado.tsx` (etiqueta de texto, sin acción; reutilizada por E1 y E3). _(Hecha y verificada.)_
- [X] T090 [US4] En `F/paginas/derivacion/DetalleDerivacion.tsx` mostrar la observación vigente (motivo, área, fecha, estado del aviso), la subsanación recibida y, por documento, la acción, la versión reemplazada y la descarga de la versión anterior (FR-028, FR-029). _(Hecha y verificada.)_
- [ ] T091 [P] [US4] Escribir `perf/precargar-observaciones.sql` a imagen de `perf/precargar-respuestas.sql` (expedientes observados y versiones). _(Escrita; se usó como precarga 3d el 2026-12-13, noche: 200 observaciones vigentes, 0 subsanaciones, 0 documentos. **Sigue abierta**: 3d no es coherente con 3b y por eso se corrió después de 3b; ver `validacion.md` 2.6.)_
- [X] T092 [P] [US4] Escribir `perf/subsanacion.k6.js` (carga baja, un PDF pequeño por usuario virtual, meta [SUPUESTO] de 005) y dejar `perf/consulta.k6.js` **sin editar** (SC-012). _(Cerrada, 2026-12-13, noche, [MANUAL]: las dos primeras corridas fallaron (3 de 20 y 8 de 20 con 400 `ORDEN_DE_CAMPOS_INVALIDO`) porque k6 no garantiza el orden de los campos del multipart; no era defecto del producto (ADR-025). Se armó el multipart a mano. Tres corridas seguidas: 20 de 20, 144 de 144 checks, p95 525,58, 454,39 y 543,09 ms. `consulta.k6.js` sin editar. La corrección está sin confirmar en un commit. Ver `validacion.md` 2.6.)_
- [X] T093 [US4] Ampliar `e2e/observacion-subsanacion.spec.ts` con el detalle tras la subsanación y la descarga de la versión anterior (depende de T082, T090). — _Verificada en CI #105 (commit 3dddf85, verde, 2026-12-13): el mismo E2E recorre D2 y D3 (detalle subsanado, descarga de la versión anterior y de `dni.pdf` con su contenido)._

### Verificación de la fase D

- [X] T094 [CC] [US4] Ejecutar `prettier --check`, `typecheck`, `lint` y `npm test` en `frontend/`; `typecheck`, `lint` y `depcruise` en `backend/`. _(Hecha y verificada.)_
- [X] T095 [MANUAL] [US4] Correr `npx playwright test observacion-subsanacion` y los k6: `perf/precargar-observaciones.sql`, `k6 run perf/consulta.k6.js` (p95 ≤ 2000 ms, `http_req_failed` 0) y `k6 run perf/subsanacion.k6.js`; anotar si hubo degradación (D7, SC-012). — _Cerrada (2026-12-13): E2E pasó en la CI #105 (commit 3dddf85); k6 medidos la noche del 2026-12-13 (`validacion.md` 2.6, fila D7 de 3.5). `consulta.k6.js` (SC-012, 5 min, 30 VU): p95 346,77 ms, 0 de 7232 fallos, base de la 005 381,99 ms, sin degradación. `subsanacion.k6.js` (20 VU): p95 454 a 543 ms, 3 corridas de 20 de 20. **Limitación**: SC-012 mide solo 200 observaciones (0 subsanaciones, 0 documentos) y los 30 expedientes de consulta no tienen observaciones; no mide el armado de la respuesta de un expediente observado._
- [X] T096 [MANUAL] [US4] **Punto de verificación D**: el área abre un expediente subsanado, ve qué se agregó y reemplazó y descarga la versión anterior con la huella verificada (quickstart D2 a D4). — _Cerrada con CI #105 (commit 3dddf85, verde, 2026-12-13) por pruebas automáticas (no fue un recorrido manual): D2 y D3 en el E2E; D3 y D4 en `descarga-version.test.ts` (200 con los mismos bytes y evento, 403 sin derivación vigente, 403 para Mesa de Partes) y el caso del historial caído → 503 `AUDITORIA_NO_DISPONIBLE` sin entregar archivo (línea 99)._

---

## Fase E1 (recortable 1.º): Marca de solo lectura en Mesa de Partes (US4)

**Meta**: el Operador ve «Observado» como texto, sin ninguna acción nueva (FR-030, D6). Si se recorta: el Operador
no ve la condición; no afecta a nada más.

- [ ] T097 [P] [US4] Escribir prueba unitaria `BT/unit/recepcion/bandeja-observado.test.ts`: la bandeja y el detalle marcan `observado` por el puerto `CondicionObservado`, sin romper los filtros.
- [ ] T098 [P] [US4] Escribir prueba de componente `FT/mesa-partes-observado.test.tsx`: texto «Observado» y ninguna acción nueva; `FT/bandeja.test.tsx` sin editar (D6).
- [ ] T099 [P] [US4] Escribir prueba de integración `BT/integration/recepcion/bandeja-observado.test.ts`: `observado: true` solo en el observado, una consulta por página.
- [ ] T100 [US4] Declarar el puerto `CondicionObservado` en `B/recepcion/domain/` y marcar `observado` en `B/recepcion/application/consultar-bandeja.use-case.ts` y `consultar-expediente.use-case.ts` (y su presentación en `B/recepcion/presentation/recepcion.controller.ts`); aditivo.
- [ ] T101 [US4] Inyectar `crearCondicionObservado(pool)` en Recepción desde `backend/src/aplicacion.ts`.
- [ ] T102 [US4] Mostrar `MarcaObservado` en `F/paginas/recepcion/Bandeja.tsx` y `DetalleExpediente.tsx`, nunca como botón ni enlace (depende de T089).
- [ ] T103 [P] [US4] Escribir prueba de contrato `BT/contract/recepcion-observado.contract.test.ts` y fusionar el campo `observado` en `backend/openapi/openapi.yaml` (sin editar `recepcion-bandeja.contract.test.ts`).
- [ ] T104 [CC] [US4] Ejecutar `prettier --check`, `typecheck`, `lint`, `depcruise` y las pruebas unitarias y de componentes (T097, T098).
- [ ] T105 [MANUAL] [US4] **Punto de verificación E1**: correr T099 y T103 (`test:integration`, `test:contract`) y ver, con el Operador, «Observado» sin acciones en la bandeja y el detalle.

---

## Fase E2 (recortable 2.º): Historial de observaciones anteriores en pantalla (US4)

**Meta**: el área ve en el detalle las observaciones previas con motivo, fechas y si fueron subsanadas (FR-030,
D5). Si se recorta: la API lo sigue devolviendo en `GET …/observaciones`.

- [ ] T106 [P] [US4] Escribir prueba de componente `FT/historial-observaciones.test.tsx`: dos observaciones sucesivas con motivo, fechas y estado subsanada.
- [ ] T107 [US4] Añadir la sección de observaciones anteriores a `F/paginas/derivacion/DetalleDerivacion.tsx` (depende de T090).
- [ ] T108 [US4] Ampliar `e2e/observacion-subsanacion.spec.ts` con una segunda observación y el historial visible (D5).
- [ ] T109 [CC] [US4] Ejecutar `prettier --check`, `typecheck`, `lint` y `npm test` en `frontend/` (T106 en verde).
- [ ] T110 [MANUAL] [US4] **Punto de verificación E2**: correr el E2E (T108) y ver el historial de dos observaciones en el detalle.

---

## Fase E3 (recortable 3.º): Marca «observado» en las bandejas (US4)

**Meta**: la bandeja y «Enviados» marcan el expediente observado sin cambiar etiquetas de estado ni de finalidad
(FR-028, D1). Si se recorta: el área lo ve solo al abrir el expediente.

- [ ] T111 [P] [US4] Escribir prueba unitaria `BT/unit/derivacion/bandeja-observado.test.ts`: marca por el puerto, filtros y etiquetas intactos; **sin editar** las pruebas existentes de bandeja.
- [ ] T112 [P] [US4] Escribir prueba de integración `BT/integration/derivacion/bandeja-observado.test.ts` (D1): `observado: true` solo en el observado, **una** consulta por página (máx. 50 ids) con el plan `EXPLAIN` documentado.
- [ ] T113 [P] [US4] Escribir pruebas de componente `FT/bandeja-area-observado.test.tsx` y `FT/enviados-observado.test.tsx` (sin editar `bandeja-area.test.tsx` ni `enviados.test.tsx`).
- [ ] T114 [US4] Declarar el puerto `CondicionObservado` en `B/derivacion/domain/` y marcar `observado` en `B/derivacion/application/consultar-bandeja.use-case.ts`, `consultar-enviados.use-case.ts`, `vista-derivacion.ts` y `B/derivacion/presentation/derivacion.schema.ts` y `derivacion.controller.ts`; aditivo.
- [ ] T115 [US4] Inyectar `crearCondicionObservado(pool)` en Derivación desde `backend/src/aplicacion.ts`.
- [ ] T116 [US4] Mostrar `MarcaObservado` en `F/paginas/derivacion/BandejaArea.tsx` y `Enviados.tsx` (depende de T089).
- [ ] T117 [P] [US4] Escribir prueba de contrato `BT/contract/derivacion-observado.contract.test.ts` y fusionar el campo `observado` de `/derivacion/bandeja` y `/enviados` en `backend/openapi/openapi.yaml` (sin editar `derivacion.contract.test.ts`).
- [ ] T118 [CC] [US4] Ejecutar `prettier --check`, `typecheck`, `lint`, `depcruise` y las pruebas unitarias y de componentes (T111, T113).
- [ ] T119 [MANUAL] [US4] **Punto de verificación E3**: correr T112 y T117, repetir `k6 run perf/derivacion.k6.js` (sin editar) y ver la marca en ambas bandejas.

---

## Fase E4 (recortable 4.º, OPCIONAL): Reenvío manual del aviso (US2)

**Meta**: el personal reenvía un aviso `FALLIDO` con contenido de aviso, no de cargo (H1, A10). **Solo si sobra
tiempo**; si se omite, se declara como limitación (ADR-029, FR-013).

- [ ] T120 [P] [US2] Escribir prueba unitaria `BT/unit/observaciones/reenviar-aviso.use-case.test.ts`: solo sobre `FALLIDO` (`ENVIO_NO_FALLIDO` en otro caso), plantilla `AVISO_OBSERVACION`, evento antes de reenviar.
- [ ] T121 [P] [US2] Escribir prueba de integración `BT/integration/observaciones/reenvio-aviso.test.ts` (A10): `202` con nuevo envío de aviso y `409` sobre `ENVIADO`.
- [ ] T122 [US2] Implementar `B/observaciones/application/reenviar-aviso.ts`, ampliar `notificaciones.adapter.ts` (`reenviarAviso`), el `Pick<ModuloNotificaciones, 'programar' | 'enviosDe' | 'reenviar'>` y la ruta `POST …/observaciones/{observacionId}/aviso/reenvio` en `B/observaciones/presentation/`.
- [ ] T123 [P] [US2] Escribir prueba de contrato (caso nuevo en `BT/contract/observaciones.contract.test.ts`) y fusionar la ruta en `backend/openapi/openapi.yaml`.
- [ ] T124 [US2] Añadir el botón «Reenviar aviso» (solo con aviso `FALLIDO`) en `F/paginas/derivacion/DetalleDerivacion.tsx`, el cliente en `F/api/observaciones.ts` y su prueba `FT/reenviar-aviso.test.tsx`.
- [ ] T125 [CC] [US2] Ejecutar `prettier --check`, `typecheck`, `lint`, `depcruise` y las pruebas unitarias y de componentes (T120, T124).
- [ ] T126 [MANUAL] [US2] **Punto de verificación E4**: correr T121 y T123 y reenviar un aviso `FALLIDO` visible en Mailpit.

---

## Fase F: Cierre, documentación y validación

**Meta**: `docs/`, las specs afectadas y `validacion.md` reflejan lo realmente entregado y lo que no.

- [X] T127 [P] Actualizar `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md`: fila **Observaciones** con responsabilidades reales; relaciones Observaciones → Recepción (usa su volumen y validador, guarda su metadato en su esquema), → Notificaciones y → Historial; Derivación ◄ Observaciones (compuerta y acceso por puertos), Consulta ◄ Observaciones, Derivación y Recepción ◄ Observaciones (condición y documentos externos); declarar que Observaciones **no** es hoja (ADR-015) y las cinco reglas de dependency-cruiser. — _Hecha (2026-12-13): fila, relaciones reales y reglas; sin las relaciones de condición «observado» (E1 y E3 no implementadas)._
- [X] T128 [P] Actualizar `docs/04-modelo-c4/Nivel4-DiagramadeCodigo.md`: estructura del módulo `observaciones` y de la subida múltiple. — _Hecha (2026-12-13): sección 3.2 con las clases y la secuencia de subsanar._
- [X] T129 [P] Anotar en `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md` que **no hay cambios** (sin contenedores nuevos). — _Hecha (2026-12-13): anotado que no hay cambios de contenedores._
- [X] T130 [P] Actualizar la fila de Observaciones en `docs/02-arquitectura-software/componentes-arquitectonicos.md` con sus colaboradores reales. — _Hecha (2026-12-13)._
- [X] T131 [P] Añadir el diseño interno de `observaciones` y el patrón de sección crítica por expediente y de «condición leída por puerto» en `docs/03-diseño-de-software/diseño-interno-de-modulos.md` y `patrones-de-diseno.md` (abrirlos antes para ubicar el apartado). — _Hecha (2026-12-13): sección 9 del diseño interno y dos patrones._
- [X] T132 [P] Actualizar `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md`: filas ADR-024 a ADR-031 y la sección «Estado de las decisiones de la funcionalidad 004» (comprobar que ya estén y completar). — _Hecha (2026-12-13): filas ya estaban; se actualizó el estado de ADR-024, 027, 028 y 029._
- [X] T133 [P] Actualizar la trazabilidad de **HU11** (RF17) y **HU12** (RF18, RF19, RF20) hacia la 004, y cualquier estado «pendiente», en `docs/01-analisis-de-sistema/02-historias-de-usuario.md` y `03-requisitos-funcionales.md`, indicando qué fases recortables quedaron fuera. — _Hecha (2026-12-13): `03-requisitos-funcionales.md`; `02-historias-de-usuario.md` no lleva estado y no cambió._
- [X] T134 [P] Verificar que `backend/openapi/openapi.yaml` contiene todas las rutas y esquemas de `specs/004-observacion-subsanacion/contracts/openapi.yaml` realmente entregados y completar la frase «No hay estado «Atendido» ni «Observado»» con «Observado es una condición, no un estado»; quitar lo recortado. — _Hecha (2026-12-13): solo se corrigió la nota de `observado` (E1/E3) y la frase de EstadoPublico; no se fusionaron rutas recortadas._
- [X] T135 [P] En `specs/002-recepcion-expedientes/spec.md`, donde diga que la observación es **fuera de alcance** o se hará en la 004 (buscar «observ»), remitir a la 004 como implementada. — _Hecha (2026-12-13)._
- [X] T136 [P] En `specs/003-derivacion-expedientes/spec.md` (FR-029: «cómo se muestra un expediente observado en las bandejas queda [PENDIENTE]» y menciones afines) y en `specs/003-derivacion-expedientes/validacion.md` (FR-029 **Parcial**), pasar a **Cumplido** con la evidencia de A12 y D1 **solo si E3 se hizo**; si no, dejar **Parcial** con el motivo. — _Hecha (2026-12-13): FR-029 queda **Parcial** (E3 no implementada); no pasa a Cumplido._
- [X] T137 [P] En `specs/005-respuesta-consulta-archivo/spec.md` (conformidad del voucher comunicada con una observación) remitir a la 004; la conformidad sigue sin implementar. — _Hecha (2026-12-13)._
- [X] T138 [P] Añadir en `specs/007-reportes-minimos/validacion.md` una línea: mitigación 5 de ADR-018 demostrada por la 004 (ADR-031), con el nombre de las pruebas T050 a T052. — _Hecha (2026-12-13): sin dar por demostradas T050 y T052 (T069 abierta)._
- [X] T139 [P] Actualizar `README.md` y `docs/05-evidencias/README.md` solo si listan funcionalidades entregadas. — _Hecha (2026-12-13): solo `README.md` (variables de la 004); `docs/05-evidencias/README.md` no lista funcionalidades por spec y no cambió._
- [X] T140 Actualizar `specs/004-observacion-subsanacion/spec.md` (estado) y declarar como limitaciones lo recortado y lo que no entra: sin reenvío manual (si no se hizo E4), sin pasos nuevos del recorrido, responder y archivar con observación vigente no se impide, sin aviso al área, sin descarga por el administrado. — _Hecha (2026-12-13)._
- [ ] T141 Crear `specs/004-observacion-subsanacion/validacion.md`: por escenario del quickstart (A1 a D7, R1 a R5) qué se ejecutó, con qué resultado y fecha, y lo **no ejecutado** (incluida la primera corrida en rojo), plan `EXPLAIN` de la bandeja, resultados de k6 y recortes aplicados (depende de T037, T070, T085, T095, T096 y de las fases E hechas). — _Creado (2026-12-13) y actualizado con CI #105 (commit 3dddf85, verde, 2026-12-13); **sigue incompleto**: T085 quedó parcial (sesión manual del 2026-12-14, `validacion.md` 2.7; falta la prueba con 5 usuarios de SC-003); los k6 están en `validacion.md` 2.6._
- [X] T142 [CC] Ejecutar `prettier --check` sobre todo lo tocado, `typecheck`, `lint`, `depcruise` y `test:unit` en `backend/`, y `typecheck`, `lint` y `npm test` en `frontend/`. — _Hecha (2026-12-13, Claude): backend 96 suites y 1360 unitarias, frontend 27 suites y 256 pruebas, `typecheck`, `lint` y `depcruise` sin errores; `prettier`: ver `validacion.md` 2.4._
- [X] T143 [MANUAL] Correr la suite completa (`test:integration`, `test:contract`, E2E, k6) y comprobar la **CI de GitHub en verde** antes de integrar. — _Cerrada (2026-12-13): CI #105 (commit 3dddf85, verde): integración 81 suites y 695 pruebas, contrato 20 suites y 146, unitarias del backend 96 suites y 1360, E2E 66 pruebas en 2,4 min; k6 medidos la noche del 2026-12-13 (`validacion.md` 2.6). Reservas: las unitarias del frontend (27 suites, 256 pruebas) son corrida LOCAL; la CI #105 no incluye la corrección de `perf/subsanacion.k6.js` (sin commit)._
- [ ] T144 [MANUAL] Revisar `validacion.md` y marcar `[X]` en este archivo solo las tareas con evidencia; las demás quedan en `[ ]`.

---

## Dependencias y orden de ejecución

```text
A ──► B ──► C ──► D(núcleo) ──► E1 → E2 → E3 → E4 (recortables, cualquier subconjunto) ──► F
      └─────────────┘  (B entrega la API del detalle y de la descarga que usa D)
```

- **A** no depende de nada; **B** necesita A; **C** necesita los contratos de A y B (los clientes y pruebas de
  componente pueden empezar sin esperar al backend); **D** necesita B y C (`DetalleDerivacion.tsx`).
- **E1 a E4** dependen de D (`MarcaObservado`, `DetalleDerivacion.tsx`) y entre sí **no** (se pueden hacer o soltar
  en cualquier combinación; el orden E1 → E4 es el de recorte, de lo primero que se suelta a lo último).
  `crearCondicionObservado` (T021) ya existe desde A, así que E1 y E3 no dependen una de la otra.
- **F** depende de lo que se haya entregado; no se cierra con fases recortables en estado ambiguo.
- Dentro de cada fase: pruebas → dominio → repositorio y adaptadores → casos de uso → presentación → composición.
- Archivos compartidos que obligan a **no** paralelizar: `backend/src/aplicacion.ts` (T028, T066, T101, T115),
  `backend/openapi/openapi.yaml` (T030, T067, T103, T117, T123, T134), `F/paginas/derivacion/DetalleDerivacion.tsx`
  (T078, T090, T107, T124) y `e2e/observacion-subsanacion.spec.ts` (T082, T093, T108).

## Oportunidades de paralelismo

```text
Fase A, pruebas:   T002 T003 T004 T005 T006 T007 T010 T011 (a la vez; T009 espera a T008)
Fase A, código:    T013 T014 T015 T017 T018 · luego T021 T022 T023 T024 · T029 T031 T033 T034
Fase B, pruebas:   T038 T040 T041 T042 T043 T044 T046 a T054 (T039 y T045 esperan a sus dobles)
Fase B, código:    T058 T060 T063 T067 (módulos distintos); consulta (T064, T065) y Recepción (T055, T056) tocan módulos distintos
Fase C:            T071 a T074 · T075 T076 T081 (el frontend de C y el backend de D tocan árboles distintos)
Fase D:            T086 T087 · T091 T092
Fase E:            E1, E2, E3 y E4 en paralelo si hay varias personas (cuidado con aplicacion.ts y openapi.yaml)
Fase F:            T127 a T139 (documentos distintos)
```

## Estrategia de implementación

1. **Núcleo para el corte (lunes 14:00)**: A → B → C. Cada fase se da por buena solo con su punto de verificación y la
   CI en verde. Con esto el flujo está completo.
2. **D (núcleo mínimo)** cierra el hueco de los documentos subsanados inalcanzables para el área; no se recorta en
   silencio. Si no alcanza el tiempo, se deja la API (T062) y se anota en `validacion.md`.
3. **Recortes en el orden pactado**: E1, E2, E3, E4. Cada recorte deja un sistema coherente y se anota en
   `validacion.md` y en la spec (T140).
4. **F** siempre: sin `validacion.md` ni `docs/` al día no hay entrega.
5. **Regla de honestidad**: Claude escribe las pruebas de integración, contrato, E2E y k6 pero no las ejecuta;
   nada se declara verificado sin haberse ejecutado, y lo no ejecutado queda dicho en `validacion.md`.

## Notas

- Las pruebas existentes de 002, 003, 005 y 007 deben pasar **sin editarse**; los cambios en módulos entregados son
  solo aditivos (`contracts/api-publica-modulos.md` §4).
- `estado-publico.ts`, `reportes/` y `PoliticaRespuesta` **no se tocan** (ADR-028, ADR-031).
- Sin tecnologías, contenedores ni dependencias nuevas; una sola migración (013).
- Los pendientes del docente (1 a 7 de la spec) no bloquean ninguna tarea y no se resuelven aquí.
