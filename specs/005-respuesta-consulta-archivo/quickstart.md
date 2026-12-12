# Guía de validación: Respuesta del área, consulta de seguimiento y archivo (005-lite)

**Plan**: [plan.md](plan.md) · **Contratos**: [contracts/](contracts/) · **Modelo**: [data-model.md](data-model.md)

Cómo comprobar, fase por fase, que la funcionalidad cumple. **Este documento no se ejecutó al
escribir el plan** (sin Docker ni k6): los comandos son los que se usarán al implementar. Cada fase se
da por buena solo con su criterio y con la **CI en verde**.

## Requisitos previos

- Node.js 26, Docker Desktop (Testcontainers y Compose) y las dependencias instaladas (`npm ci` en
  `backend/`, `frontend/` y `e2e/`). **Sin dependencias nuevas** (research D9).
- El archivo `.env` de la raíz completo (los secretos de 002 ya existen; esta funcionalidad no agrega
  ninguno).
- Las variables nuevas son opcionales y tienen valor inicial (research D10).

```bash
# Backend: comprobaciones estáticas (cada fase)
cd backend
npm run typecheck
npm run lint
npm run depcruise              # sin ciclos, sin imports entre módulos fuera de index.ts

# Pruebas por capa
npm run test:unit
npm run test:integration       # Testcontainers: PostgreSQL y Redis reales
npm run test:contract          # rutas contra specs/005-.../contracts/openapi.yaml
```

```bash
# Entorno completo para E2E y k6 (Compose de pruebas: Mailpit incluido)
docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build
cd e2e && npx playwright test respuesta consulta archivo conformidad
```

Datos de prueba: los usuarios sembrados de 001 a 003 (Mesa de Partes, Secretaría Académica, Dirección)
y los expedientes que crean los propios E2E. La clave de consulta de un expediente de prueba se obtiene
de su cargo, como en 002 (nunca se lee de la base: solo se guarda su hash).

---

## Fase 0 — Base

| Comprobación | Resultado esperado |
|---|---|
| `npm run typecheck && npm run lint && npm run depcruise` | Sin errores; `respuestas` y `consulta` aparecen con sus capas |
| Arranque del backend sin variables nuevas | Usa los valores iniciales (research D10) |
| Arranque con `RESPUESTA_EXIGE_CONFORMIDAD=true` | **No arranca**, con un mensaje en español (regla aún no definida) |
| Suites de 001, 002 y 003 | Siguen en verde, sin cambios |

## Fase 1 — Respuesta (historia 1)

1. Con un expediente derivado para atención y recibido por Secretaría Académica, un usuario de esa área
   registra una respuesta con texto y un PDF (`POST /respuestas/expedientes/{id}/respuestas`).
2. **Se espera**: `201`; la respuesta queda en el historial con área, responsable y fecha
   (`RESPUESTA_REGISTRADA`, `DOCUMENTO_RESPUESTA_INCORPORADO`); en Mailpit llega **un** aviso al
   administrado que **no** contiene el texto, los documentos ni la clave; el aviso figura con su estado
   en el detalle.

| Caso | Resultado esperado |
|---|---|
| Usuario de otra área, área de conocimiento, Mesa de Partes | `403` y `ACCESO_DENEGADO` (escenario 4) |
| Sin texto, o PDF que no pasa la validación | `422`; **no** se registra nada (escenarios 5 y 6) |
| Correo caído | La respuesta queda registrada; el envío se reintenta (escenario 3) |
| Doble clic (misma `Idempotency-Key`) | Una sola respuesta; el reintento devuelve `200` con la misma |
| Corrección | Una respuesta nueva con `corrigeId`; la anterior intacta (escenario 7) |
| Después de responder, la derivación | Sigue `RECIBIDA`; el área aún puede derivar, devolver o archivar (escenario 8) |
| Expediente archivado | `409 EXPEDIENTE_ARCHIVADO` (escenario 9; se prueba en la fase 3) |
| `npm run verificar-documentos` con un documento de respuesta | Lo verifica y **no** lo informa como huérfano (FR-027) |

Medición **SC-001**: 10 respuestas cronometradas con texto y un documento, 2 minutos o menos cada una.

## Fase 2 — Consulta de seguimiento (historia 3)

1. En la pantalla pública `/seguimiento`, con el código y la clave del expediente de la fase 1.
2. **Se espera**: estado «Respondido», área actual, recorrido con fecha, hora y área
   («Recibido en Mesa de Partes» → «Enviado a Secretaría Académica» → «Recibido en Secretaría
   Académica» → «Respondido»), la respuesta con su texto y el documento descargable.

| Caso | Resultado esperado |
|---|---|
| Clave incorrecta | `401 CONSULTA_NO_AUTORIZADA`, mensaje «El código o la clave no son correctos» |
| Código inexistente | **Exactamente la misma** respuesta (cuerpo y cabeceras idénticos) |
| 6 intentos fallidos seguidos sobre un código | Del sexto en adelante, `429 CONSULTA_BLOQUEADA`; al vencer el bloqueo vuelve a funcionar con la clave correcta (SC-006) |
| 100 intentos en paralelo sobre un código | A lo sumo 5 llegan a verificarse (límite exacto) |
| 21+ fallos desde un mismo origen sobre códigos distintos | Bloqueo por origen **antes de 25 intentos** (SC-005) |
| `X-Forwarded-For` falsificado | No cambia el origen contado (research D3) |
| Documento de otro expediente | `401`, igual que clave incorrecta (escenario 7) |
| Documento alterado en disco | No se entrega; error genérico y aviso a TI (`DOCUMENTO_ALTERADO`) |
| Expediente aún no derivado | Estado «Recibido», área actual Mesa de Partes (escenario 9) |
| La clave en los registros | Una búsqueda de la clave en la salida de `pino` y en el historial **no** la encuentra |

**Pruebas de seguridad (SC-005, SC-007)**, automáticas:

- *Indistinguibilidad*: N repeticiones de «código inexistente» y de «clave incorrecta»; los cuerpos son
  idénticos campo a campo y las distribuciones de tiempo no se distinguen dentro del margen de medición.
- *Lista blanca*: se siembra un expediente con nombres de personal, un motivo de devolución,
  indicaciones, un voucher, un documento presentado, un documento de identidad y un correo; ninguno
  aparece en la respuesta de consulta.

Medición **SC-003**: el 90 % de los participantes encuentra su estado y su área en 30 s o menos.

## Fase 3 — Archivo (historia 4)

1. Un área archiva con motivo un expediente que atendió; Mesa de Partes archiva un oficio informativo
   que ingresó y no derivó.
2. **Se espera**: ambos salen de las bandejas (pendientes y enviados) y de «por derivar»; aparecen en la
   vista de archivados (`GET /derivacion/archivados`); su historial y sus documentos siguen intactos;
   el detalle no ofrece ninguna acción.

| Caso | Resultado esperado |
|---|---|
| Archivar sin motivo | `400`; no se registra (escenario 9) |
| Área sin atención vigente (cerrada, conocimiento o ninguna) | `403` y registro del intento (escenario 4) |
| Mesa de Partes sobre un expediente ya derivado | `403` y registro (escenario 3) |
| Derivación pendiente de recepción | `409 DERIVACION_PENDIENTE_DE_RECEPCION` (escenario 5) |
| Derivar, confirmar, devolver, responder, conformidad o archivar de nuevo | `409 EXPEDIENTE_ARCHIVADO` (escenario 6, RN-04) |
| Archivar y responder a la vez (dos conexiones) | Solo una aplica; la otra recibe `409` y no crea registros (SC-010) |
| El administrado consulta un archivado | Ve «Archivado», su recorrido y sus respuestas; descarga los documentos |
| Un área con solo expedientes archivados | Puede desactivarse (ya no tiene acción pendiente) |

### Regresión de 003 y 002 (obligatoria al cerrar esta fase)

```bash
cd backend
npm run test:unit && npm run test:integration && npm run test:contract   # TODA la suite, no solo 005
cd ../e2e
npx playwright test derivacion- bandeja-virtual registro-presencial presentacion-virtual
```

| Qué comprobar | Prueba existente que debe seguir en verde |
|---|---|
| `accesoDeArea` de un expediente archivado da lo **mismo** que antes para `datos`, `documentos`, `voucher`, `motivo` | `tests/integration/derivacion` (consulta de acceso) y `derivacion-acceso.spec.ts` |
| Bandeja y enviados con expedientes **no** archivados: mismos resultados y conteos | `derivacion.contract.test.ts`, `derivacion-bandeja.spec.ts` |
| Plan de ejecución de la bandeja con 20 000 derivaciones sembradas: usa el índice parcial nuevo | Prueba de integración con `EXPLAIN` (nueva) |
| Desactivar un área con derivaciones vigentes **no** archivadas sigue negado | Pruebas de Administración de 003 |
| Disparadores: la columna nueva solo pasa de nula a un valor; lo demás sigue inmutable | `migraciones.test.ts`, `migraciones-recepcion.test.ts` (ampliadas) |
| Lista «por derivar» y descarga de Mesa de Partes | Pruebas de Recepción de 002 y 003 |
| Verificación de documentos con dos fuentes | Prueba de FR-033 de 003 (ampliada) |

Rendimiento: se vuelve a correr `perf/derivacion.k6.js` (SC-008 de 003) y se compara con
`specs/003-derivacion-expedientes/resultados-rendimiento.md`; no debe empeorar más del margen de
medición.

## Fase 4 — Cierre

```bash
# E2E de punta a punta: responder → consultar → archivar → consultar
cd e2e && npx playwright test respuesta consulta archivo

# Rendimiento (SC-011): 30 usuarios del personal + 30 consultas a la vez
k6 run perf/respuestas.k6.js
k6 run perf/consulta.k6.js
```

- **SC-011**: el 95 % de las respuestas de consulta, respuesta, conformidad y archivo en 2 s o menos y sin
  errores. Si `consulta.k6.js` no lo cumple, la palanca es el costo de la ruta pública (research D13).
- **SC-002 y SC-003**: prueba manual con personal y administrados de nivel básico de computación; se
  anota en `validacion.md`.
- Se completan los documentos que este plan dejó para el cierre (diseño interno, componentes y diagramas).
- Se redacta `validacion.md` de la 005 con las cifras reales (como la 003).

## Fase 5 — Conformidad del voucher (historia 2; recortable)

| Caso | Resultado esperado |
|---|---|
| Trámite con costo, atención vigente | `201`; «conforme» o «no conforme» con motivo; quién, área, fecha y hora en el historial |
| «No conforme» sin motivo | `422 MOTIVO_OBLIGATORIO` |
| Expediente «recibido sin voucher» | Solo `NO_CONFORME` (`422 SIN_VOUCHER_SOLO_NO_CONFORME`) |
| Trámite sin costo | `ofrece: false`; no se muestra la acción |
| Solo conocimiento, o sin derivación | `403` y registro (escenario 5) |
| Cambiar la conformidad | Una conformidad nueva; rige la última; las anteriores quedan |
| Consulta del administrado | **No** la muestra (escenario 7) |

**Si se recorta la fase 5**: no se integra su rama ni la migración `013`; el resto de las fases no
cambia. Se anota en `validacion.md` y la historia 2 queda **pendiente**.

## Criterio de «hecho» de la funcionalidad

- CI en verde (unitarias, integración, contrato y E2E).
- SC-001 a SC-011 con evidencia en `validacion.md` (o, para lo recortado, con la anotación de qué falta).
- Ninguna prueba de 001, 002 o 003 modificada **para que pase**: solo ampliadas.
- Sin secretos en el diff.
