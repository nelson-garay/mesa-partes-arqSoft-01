# Guía de validación: Observación y subsanación (004-lite)

**Plan**: [plan.md](plan.md) · **Contratos**: [contracts/](contracts/) · **Modelo**: [data-model.md](data-model.md)

Cómo comprobar, fase por fase, que la funcionalidad cumple. **Este documento no se ejecutó al escribir el
plan** (sin Docker ni pruebas de integración): los comandos son los que se usarán al implementar. Cada fase se
da por buena solo con su criterio y con la **CI en verde**. No contiene código ni la migración.

## Requisitos previos

- Node.js 26, Docker Desktop (Testcontainers y Compose) y las dependencias instaladas (`npm ci` en `backend/`,
  `frontend/` y `e2e/`). **Sin dependencias nuevas**.
- El `.env` de la raíz completo (la 004 no agrega secretos). `SUBSANACION_MAX_ARCHIVOS` es opcional (valor
  inicial 10, **[DECISIÓN]**: límite técnico, FR-038).
- Mailpit del Compose de pruebas para ver el aviso (`SMTP_SERVIDOR` vacío no envía nada en el `.env` normal).

```bash
# Comprobaciones estáticas (cada fase)
cd backend
npm run typecheck
npm run lint
npm run depcruise        # 0 violaciones, con las 5 reglas nuevas de contracts/api-publica-modulos.md §6

# Pruebas por capa
npm run test:unit
npm run test:integration # Testcontainers: PostgreSQL y Redis reales
npm run test:contract    # contra backend/openapi/openapi.yaml ya fusionado

cd ../frontend && npm run typecheck && npm run lint && npm test
```

```bash
# Entorno completo para E2E y k6 (Compose de pruebas: Mailpit incluido)
docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build
cd e2e && npx playwright test observacion subsanacion
```

Datos: los usuarios sembrados de 001 a 003 (Mesa de Partes, Secretaría Académica, Dirección) y los
expedientes que crean las propias pruebas. La clave de consulta de un expediente de prueba sale de su cargo,
como en 002 (en la base solo está su hash).

---

## Fase A — Migración, dominio, observar y su aviso

**Criterio**: un usuario de un área con atención vigente observa un expediente; queda el evento y el aviso
(sin motivo ni clave); Mesa de Partes no puede; nada cambió en las derivaciones.

| # | Escenario | Cómo se comprueba | Resultado esperado |
|---|---|---|---|
| A1 | La 013 se aplica y se revierte | `npm run migrar:dev`; `migraciones-observaciones.test.ts` | Esquema `observaciones` con 3 tablas; `envio_plantilla_valida` con 4 plantillas; `app_mesa_partes` solo con `SELECT, INSERT`; `UPDATE`, `DELETE` y `TRUNCATE` fallan por el disparador |
| A2 | Observar con atención vigente (FR-001, FR-002) | Integración: derivar y recibir; `POST /observaciones/expedientes/{id}/observaciones` con motivo | `201`; fila con área, responsable, rol, motivo y hora del servidor; evento `OBSERVACION_REGISTRADA` |
| A3 | Motivo inválido (FR-002) | `""`, `"   "` y 2001 caracteres | `400 ENTRADA_INVALIDA`; no queda fila |
| A4 | Mesa de Partes y áreas sin atención (FR-003, FR-010) | Operador; área solo con conocimiento; área sin recepción; sin derivación | `403` con `ROL_SIN_PERMISO`, `SOLO_CONOCIMIENTO`, `SIN_ATENCION_VIGENTE`; `ACCESO_DENEGADO` sin contenido |
| A5 | Archivado (FR-004) | Archivar y observar | `409 EXPEDIENTE_ARCHIVADO` |
| A6 | Segunda con una vigente (FR-005) | Observar dos veces; y dos peticiones simultáneas (SC-010) | La segunda `409 OBSERVACION_YA_VIGENTE`; exactamente una fila; el disparador la rechaza aunque se salte el bloqueo |
| A7 | Aviso con correo (FR-011, SC-002) | Expediente virtual con correo; leer el envío en Mailpit y en `notificaciones.envio` | Envío `PENDIENTE`→`ENVIADO`; asunto con el código; **el motivo y la clave no aparecen** en el cuerpo; evento `NOTIFICACION_PROGRAMADA` |
| A8 | Sin correo (FR-012) | Expediente presencial sin correo | `201`; `aviso.estado = SIN_CORREO`; sin error; sin envío |
| A9 | Fallo del envío (FR-013) | SMTP caído en la prueba | La observación sigue vigente; envío `FALLIDO` con su causa; evento `NOTIFICACION_FALLIDA`; el área ve `FALLIDO` (sin reenvío manual) |
| A10 | **[OPCIONAL, fuera de la primera entrega]** Reenvío del aviso | `POST …/aviso/reenvio` sobre uno `FALLIDO`, y sobre uno `ENVIADO` | `202` y nuevo envío con contenido de aviso (no cargo); el segundo `409 ENVIO_NO_FALLIDO` |
| A11 | Todo o nada (FR-009) | Historial caído; cola caída | No queda observación, aviso ni evento |
| A12 | Derivaciones intactas (FR-007, SC-008) | Comparar `derivacion.derivacion` antes y después | Sin diferencias |
| A13 | Repetición (FR-009) | Misma `Idempotency-Key` | `200`, misma observación, un solo aviso |

**Demostrable al cierre de A**: la observación y su correo, por la API y con Mailpit.

## Fase B — Consulta pública y subsanación (backend)

**Criterio**: el administrado ve la observación con su motivo, subsana con código y clave en una sola
petición, y los límites de la consulta se aplican.

| # | Escenario | Cómo se comprueba | Resultado esperado |
|---|---|---|---|
| B1 | Consulta con observación (FR-015, FR-017) | `POST /publico/seguimiento` | `observacion` con `desde`, `motivo` y la lista de documentos vigentes (nombre, clase y fecha); `estado` sigue siendo uno de los cuatro; **sin** nombre de personal ni huella |
| B2 | Sin observación vigente (FR-015) | Consultar uno nunca observado y uno ya subsanado | **No** hay clave `observacion`; la lista blanca de 005 sigue idéntica (prueba sin editar) |
| B3 | Subsanación válida (FR-018 a FR-024) | `multipart`: `codigo`, `clave`, `declaraciones`, 2 archivos (uno AGREGA y otro REEMPLAZA) | `201`; mismo código; la observación queda cerrada; el reemplazado sigue existiendo; 1 `SUBSANACION_RECIBIDA`, 1 `DOCUMENTO_SUBSANACION_INCORPORADO`, 1 `…_REEMPLAZADO` |
| B4 | Orden de campos (ADR-025) | Un archivo antes de `codigo` | `400 ORDEN_DE_CAMPOS_INVALIDO`; **0 bytes** en `temporal/` ni en `documentos/` |
| B5 | Credenciales | Código inexistente, clave errónea, forma inválida | `401` **idéntica** en los tres (cuerpo, cabeceras y tiempo dentro del margen de 005); suman a los mismos contadores |
| B6 | Clave bloqueada (SC-007) | 5 fallos y un sexto intento | `429 CONSULTA_BLOQUEADA` igual que la consulta; sin `Retry-After`; con código existente o no |
| B7 | Archivo inválido (FR-021, FR-035, SC-006) | PDF dañado, protegido, con contenido activo, ZIP cifrado o anidado, un `.txt`, 11 MB, 31 MB en total, 11 archivos (FR-038) | `422` o `413`; **todo** el envío se rechaza; la observación sigue vigente; **el contador de intentos no sube** |
| B8 | Reemplazo inválido (FR-023) | Reemplazar uno inexistente, de otro expediente, o ya reemplazado | `409 REEMPLAZO_NO_VIGENTE`; nada incorporado |
| B9 | Sin observación vigente / archivado (FR-025) | Subsanar uno sin observación; uno archivado | `409 SIN_OBSERVACION_VIGENTE` / `409 EXPEDIENTE_ARCHIVADO`; nada incorporado |
| B10 | Sin archivos o declaraciones que no cuadran | Sin archivos; 2 archivos y 1 declaración | `400 ENTRADA_INVALIDA` |
| B11 | Reemplazos simultáneos (SC-010) | Dos subsanaciones a la vez sobre el mismo documento | Exactamente una prospera |
| B12 | Repetición (FR-026) | Misma `Idempotency-Key` | `200`, una sola subsanación |
| B13 | Todo o nada (FR-026, SC-006) | Falla el segundo documento al confirmar; historial caído | No queda subsanación, ni documentos en `documentos/`, ni eventos; la observación sigue vigente |
| B14 | Integridad (FR-027) | `npm run verificar-documentos` | Los de subsanación se verifican y no se informan como huérfanos; alterar uno da `DOCUMENTO_ALTERADO` |
| B15 | Una sola reserva (ADR-025) | Contar reservas de `consulta.contador_intento` en una subsanación con 3 archivos | Una reserva por contador y devuelta al acertar |

**Demostrable al cierre de B**: observar → consultar → subsanar con `curl` o una prueba de integración, con el
historial completo.

## Fase C — Frontend de observar y de subsanar

**Criterio**: el flujo completo funciona desde el navegador, sin la API a mano.

| # | Escenario | Cómo se comprueba | Resultado esperado |
|---|---|---|---|
| C1 | Diálogo Observar (SC-001) | Prueba de componente y E2E: abrir el detalle, «Observar», escribir el motivo | El botón solo aparece con `puedeObservar`; contador de 2000; tras registrar se ve el estado del aviso; menos de 1 minuto |
| C2 | Mesa de Partes no ve «Observar» (FR-003) | `bandeja.test.tsx` **sin modificarse**; E2E con el Operador | Ningún botón de observar en `/recepcion/bandeja` |
| C3 | Apartado y formulario en Seguimiento (SC-003) | Prueba de componente con un seguimiento observado | Se ve la observación como **aviso destacado** (motivo y fecha) y el formulario; el recorrido no cambia; sin observación, nada |
| C4 | Declaración y envío | Elegir 2 archivos, declarar uno REEMPLAZA con su lista de documentos | `FormData` con `codigo`, `clave`, `declaraciones` y `archivos` **en ese orden**; la `Idempotency-Key` va en la cabecera |
| C5 | Errores | 401, 429, 422 por archivo, 409 | Mensajes en español sin códigos internos; los archivos elegidos se conservan |
| C6 | La clave no se guarda | Prueba existente de 005 más un caso con el formulario | Sin `localStorage`, `sessionStorage`, cookies ni URL |
| C7 | E2E completo (Playwright) | `e2e/observacion-subsanacion.spec.ts`: ingreso → derivar → recibir → observar → consulta → subsanar → ver el cierre | Sin errores de consola; el aviso visible en Mailpit |

**Demostrable al cierre de C**: el recorrido completo desde el navegador. **Es el mínimo para el corte.**

## Fase D — Vista del área, historial de observaciones y Mesa de Partes de solo lectura

**Criterio**: el área ve qué cambió y Mesa de Partes ve la condición sin poder actuar.

| # | Escenario | Cómo se comprueba | Resultado esperado |
|---|---|---|---|
| D1 | Marca en las bandejas (FR-028) | `GET /derivacion/bandeja` y `/enviados` con un observado | `observado: true` solo en ese; **una** consulta por página (plan de consulta); filtros y etiquetas intactos |
| D2 | Detalle con subsanación (FR-029) | `GET /observaciones/expedientes/{id}/observaciones` | Por documento: AGREGA o REEMPLAZA, a cuál reemplaza, huella; fecha de recepción |
| D3 | Versión anterior (FR-029, FR-033) | Descargar una versión de subsanación; y una original por la ruta de Derivación | Huella verificada; evento **antes** de entregar; con el historial caído: `503 AUDITORIA_NO_DISPONIBLE` y ningún archivo |
| D4 | Sin acceso (FR-029) | Un área sin derivación vigente | `403`, `ACCESO_DENEGADO`, sin contenido |
| D5 | Historial de observaciones (FR-030) | Dos observaciones sucesivas | Las dos con motivo, fechas y si fueron subsanadas |
| D6 | Mesa de Partes solo lectura (FR-030) | Detalle del Operador de un observado | Se ve «Observado» como texto; **ninguna** acción nueva |
| D7 | SC-012 | `perf/consulta.k6.js` con expedientes observados y versiones | Sin degradación medible frente a la línea base de 005 |

## Reportes: demostración de que no cambian (todas las fases)

| # | Comprobación | Comando o prueba | Resultado esperado |
|---|---|---|---|
| R1 | Archivos de 007 intactos | `git diff main -- backend/src/modules/reportes backend/src/modules/consulta/domain/estado-publico.ts backend/tests/unit/reportes/filtros-esquema.test.ts backend/tests/integration/reportes/equivalencia-con-seguimiento.test.ts` | **Vacío** |
| R2 | Filtro `OBSERVADO` (FR-037) | `npm run test:unit -- filtros-esquema` | Pasa, sin editarse |
| R3 | Equivalencia con casos observados (SC-009) | `equivalencia-con-observacion.test.ts` | El reporte y la consulta coinciden en En trámite, Respondido y Archivado, antes, durante y después de subsanar; los conteos por estado no cambian |
| R4 | `OBSERVADO` por la API | Mismo archivo | `GET /reportes/expedientes?estado=OBSERVADO` → `400` |
| R5 | `reportes` no menciona `observaciones` | `reportes-no-menciona-observaciones.test.ts` | Pasa |

## Antes de entregar

1. `npm run typecheck`, `lint`, `depcruise` y las cuatro capas de pruebas, en verde.
2. La CI de GitHub, en verde (no se integra con la CI en rojo).
3. `backend/openapi/openapi.yaml` con las rutas y esquemas de [contracts/openapi.yaml](contracts/openapi.yaml);
   la prueba de contrato lo valida.
4. Documentación del [plan](plan.md#documentación-a-actualizar-en-la-entrega) actualizada.
5. `specs/004-observacion-subsanacion/validacion.md` con lo realmente ejecutado y lo que **no** se ejecutó.
