# TDD en la funcionalidad 003: historia 3 (derivar desde un área o desde Dirección)

**Fecha**: 2026-12-09 · **Alcance**: T108 a T129 de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md).

Las pruebas se escribieron antes que el código. Las que necesitan Docker (integración, contrato y
E2E) **no se ejecutaron: no se vieron fallar ni pasar**.

## Escritas antes y vistas fallar

| Prueba | Cómo falló antes del código |
|---|---|
| `unit/derivacion/politica-derivacion.test.ts`, bloque "desde un área" (T108) | La suite no compilaba: faltaban `motivoNoPuedeDerivarDesdeArea`, `exigirDerivarDesdeArea`, `cierraAlDerivar`, `exigirAtencionUnica` y el constructor con reglas |
| `unit/derivacion/derivacion.test.ts`, bloques `crear desde un área` y `cerrarPorDerivacion` (T109) | La suite no compilaba: faltaban `derivaDesdeId` en `crear` y `cerrarPorDerivacion` |
| `unit/derivacion/derivar-expediente.use-case.test.ts`, bloque "desde un área" (T109) | La suite no compilaba (errores de tipos de la política y de `cerrada` en el resultado) |
| `unit/derivacion/preparar-derivacion.use-case.test.ts`, bloque "desde un área" (T120) | La suite no compilaba |
| `unit/derivacion/enviados-y-recorrido.use-cases.test.ts` (T112, T122, T123) | La suite no cargaba: faltaban los dos casos de uso |
| `frontend/tests/enviados.test.tsx` (T114) | La suite no compilaba: faltaban `Enviados`, `Recorrido` y las llamadas de `api/derivacion` |
| `frontend/tests/detalle-derivacion.test.tsx`, bloque T128 | La suite no compilaba: faltaba `apiDerivacion.recorrido` |
| `frontend/tests/derivar.test.tsx`, bloque "desde un área" | Fallaron 2: no enviaba `desdeDerivacionId` y no había texto para `RECEPCION_NO_CONFIRMADA` |

### Pruebas que nacieron en verde

- `frontend/tests/derivar.test.tsx` › "un ingreso no envía desdeDerivacionId": **nació en verde**. Es
  una prueba de no regresión del comportamiento de la historia 1, no de código nuevo.
- En las suites que no compilaban no se llegó a ver, prueba por prueba, cuáles habrían fallado
  por comportamiento; fallaron todas juntas por compilación. Una vez implementado el código, las
  únicas correcciones fueron de las propias pruebas (ver más abajo).

## Escritas antes, pero no vistas fallar (necesitan Docker)

| Prueba | Código que cubre |
|---|---|
| `integration/derivacion/derivar-area.test.ts` (T111) | H3-E1 a E7 contra Postgres: una sola operación, datos intactos, DERIVADA, 403 posterior a datos y documentos, destino igual al origen, área desactivada |
| `integration/derivacion/enviados-recorrido.test.ts` (T112) | Enviados (orden, filtros, estado actual, sin datos del administrado) y recorrido completo y parcial |
| `integration/derivacion/concurrencia.test.ts`, dos casos nuevos (T113) | Bloqueo por expediente y `UPDATE` condicional (D2): dos personas derivan lo mismo, una gana (201) y la otra recibe 409 `DERIVACION_CAMBIO_ESTADO` |
| `contract/derivacion.contract.test.ts`, bloque "Historia 3" (T110) | `desdeDerivacionId`, `cerrada`, enviados y recorrido |
| `e2e/derivacion-bandeja.spec.ts`, caso nuevo (T115) | Secretaría deriva a Dirección y ve "Enviados" |
| `e2e/derivacion-acceso.spec.ts`, caso nuevo (T116) | 403 y solo la actuación para un área que ya derivó |

## Resultado de lo que sí se ejecutó

- Backend: 45 suites y 561 pruebas unitarias en verde; `lint`, `prettier --check`, `typecheck` y
  `depcruise` sin hallazgos.
- Frontend: 12 suites y 137 pruebas en verde; `lint`, `prettier --check` y `typecheck` sin
  hallazgos. El frontend no tiene `depcruise`.
- E2E: `prettier --check` y `tsc --noEmit` sin hallazgos (no tiene `lint`).

## Cambios a pruebas existentes (no son aserciones debilitadas)

- `backend/tests/unit/derivacion/dobles.ts`: los dobles implementan `enviados` y `recorridoDe`, y
  hay un área y un usuario de Dirección (`DIRECCION`, `DIRECTOR`). Es la infraestructura del doble.
- `backend/tests/unit/derivacion/enviados-y-recorrido.use-cases.test.ts`: el primer borrador daba al
  expediente ajeno la fecha por defecto (la más antigua) y esperaba verlo primero. El error era de
  la prueba (datos de arreglo), no de la spec; se le dio una fecha posterior.
- `frontend/tests/detalle-derivacion.test.tsx`: `DetalleDerivacion` ahora pide el recorrido y la
  preparación. Se agregaron los dos espías y el recorrido por defecto devuelve una lista vacía: con
  la misma derivación en el recorrido, las indicaciones salían dos veces y rompían las consultas
  `getByText` de las pruebas de la historia 2. Ninguna aserción cambió.
- `frontend/tests/bandeja.test.tsx`: `DetalleExpediente` ahora pide el recorrido; se agregó su espía.
- `e2e/derivacion-bandeja.spec.ts` (US2, línea 61): `getByText('Emitir el certificado.')` pasó a
  `.first()`, porque el detalle ahora muestra además el recorrido (T128) y el mismo texto aparece
  dos veces. **Es un cambio a una prueba de la historia 2 por un cambio de pantalla exigido por
  T128; no cambia sus condiciones ni el sembrado.**

## Desviaciones y decisiones de interpretación

1. **Contrato de enviados incompleto (la prueba tiene razón; el contrato está mal).**
   `contracts/openapi.yaml` (y su copia `backend/openapi/openapi.yaml`) no documenta la respuesta
   400 de `GET /derivacion/enviados`, aunque la validación de la consulta la devuelve igual que en la
   bandeja. La prueba de contrato (T110) la espera con `cumple(...)` y **fallará por eso** en la
   primera corrida; no se tocó la prueba ni el contrato. Tampoco documenta `tipoTramite`,
   `claseDocumento` ni `motivoDevolucion` en los elementos, que FR-031 exige ("devuelta, con el
   motivo"; "tipo de trámite o la clase del documento"). La API los entrega como campos extra, que
   el esquema `Derivacion` admite. Falta decidir cómo se corrige el contrato.
2. **Cierre al derivar desde una derivación de conocimiento.** FR-018 no define qué pasa si un área
   deriva *para atención* lo que recibió *para conocimiento* (posible solo con FR-016 en sí). Se
   implementó: la derivación propia se cierra solo si era de atención **y** se deriva para atención
   (`cierraAlDerivar`). Con los valores iniciales de FR-016 no ocurre. **[PENDIENTE]** de
   validación.
3. **Recorrido de un área que nunca participó.** El contrato dice que un área sin derivación
   vigente "recibe solo las derivaciones en las que fue origen o destino"; para un área sin ninguna
   se devuelve 200 con `completo: false` y la lista vacía (no 403). No expone nada más que la
   existencia del expediente.
4. **Documento de derivación en el recorrido.** Solo se informa (nombre, tamaño, huella) cuando el
   área tiene acceso a los documentos (derivación vigente). Mesa de Partes sin devolución vigente y
   las áreas sin acceso lo ven en `null`. La descarga sigue por los puntos de entrada ya autorizados
   (`descargarYaAutorizado` en Recepción); no se abrió otro camino.
5. **Derivar sin haber recibido (H3-E3) y estados desactualizados.** Una derivación ajena, de otro
   expediente o inexistente responde 403 `SIN_PERMISO_DERIVAR` con `ACCESO_DENEGADO`; una propia ya
   DEVUELTA o DERIVADA, 409 `DERIVACION_CAMBIO_ESTADO` con el estado actual (D2); una propia
   pendiente, 409 `RECEPCION_NO_CONFIRMADA`.
6. **Datos de las E2E.** No se sembró nada nuevo: la historia 3 usa Secretaría Académica y Dirección
   General con sus usuarios (`derivacion.secretaria`, `direccion.e2e`), que existían y que ninguna
   prueba de las historias 1 y 2 usaba. Cada prueba nueva registra su propio expediente.
7. **El frontend de Recorrido** escribe "Recepción confirmada por…" y no "Recibida por…", para no
   duplicar el texto que las E2E de la historia 2 buscan en el registro de la derivación.

## Hueco del contrato hallado antes de ejecutar (corregido)

Al preparar la corrida de contrato se vio que `contracts/openapi.yaml` no cubría lo implementado en
la historia 3. Fuente: FR-031. Se corrigió el **contrato**, no las pruebas, y los mismos cambios
están en `backend/openapi/openapi.yaml` (la copia que leen las pruebas):

- `GET /derivacion/enviados`: faltaba la respuesta 400 (`EntradaInvalida`) y los campos
  `tipoTramite`, `claseDocumento` y `motivoDevolucion` (todos nulables) de cada elemento. Se agregó
  el esquema `ItemEnviado`.
- `GET /derivacion/expedientes/{id}/recorrido`: faltaba el 400 por un id que no es uuid.
- Sin huecos en `POST .../derivaciones` (`desdeDerivacionId`, `cerrada`, 403 `SIN_PERMISO_DERIVAR`,
  409 `RECEPCION_NO_CONFIRMADA` y `DERIVACION_CAMBIO_ESTADO` con `estadoActual`) ni en la preparación.

Esto reemplaza el punto 1 de "Desviaciones": la prueba de contrato T110 ya no debería fallar por
esa causa. Sigue sin ejecutarse (necesita Docker).
