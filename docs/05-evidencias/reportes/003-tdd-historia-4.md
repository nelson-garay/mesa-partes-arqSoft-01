# TDD en la funcionalidad 003: historia 4 (devolver una derivación)

**Fecha**: 2026-12-09 · **Alcance**: T130 a T146 de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md).

Las pruebas se escribieron antes que el código. Las que necesitan Docker (integración, contrato y
E2E) **no se ejecutaron: no se vieron fallar ni pasar**.

## Escritas antes y vistas fallar

| Prueba | Cómo falló antes del código |
|---|---|
| `unit/derivacion/derivacion.test.ts`, bloque `devolver` (T130) | Fallaron todos los casos del bloque: `d.devolver is not a function` |
| `unit/derivacion/politica-derivacion.test.ts`, bloque "devolución en Mesa de Partes" (T139) | Fallaron los casos nuevos: faltaban `motivoNoPuedeDerivarDevolucion` y el cierre de Mesa de Partes en `cierraAlDerivar`; el operador recibía `SIN_PERMISO_DERIVAR` al derivar desde una devolución |
| `unit/derivacion/devolver-derivacion.use-case.test.ts` (T131) | La suite no cargaba: faltaba `DevolverDerivacionUseCase` |
| `frontend/tests/devolver.test.tsx` (T136) | La suite no cargaba: faltaba `DialogoDevolver` |

En la primera corrida de backend se vieron 20 pruebas fallar en 3 suites, más la suite nueva sin cargar;
los fallos eran por falta de código, no por las propias pruebas.

### Pruebas que nacieron en verde

- Ninguna de las pruebas nuevas de backend o frontend nació en verde: todas dependían de código nuevo.
- En `frontend/tests/devolver.test.tsx`, los casos de "Mesa de Partes no ve «Devolver»" y "no se ofrece a otra área"
  habrían pasado igual sin el botón (todavía no existía). Verifican la ausencia; su valor es proteger
  contra una regresión una vez existe el botón, y se comprobaron junto con el caso positivo
  (`el área de destino la devuelve…`), que sí falló antes.

## Escritas antes, pero no vistas fallar (necesitan Docker)

| Prueba | Código que cubre |
|---|---|
| `integration/derivacion/devolucion.test.ts` (T133) | H4-E1 a E6 contra Postgres: una sola operación `DEVOLUCION`, datos de la original intactos, motivo, sin límite, el ingreso no cambia, acceso del que devuelve cortado y del que recibe restablecido, Mesa de Partes ve la devolución en su bandeja, descarga con devolución vigente y deja de poder al volver a derivar, `MESA_PARTES_NO_DEVUELVE`, `AREA_INACTIVA`, 403, 404, 409 y la Idempotency-Key |
| `integration/derivacion/concurrencia.test.ts`, tres casos nuevos (T134) | Confirmar contra devolver, dos devoluciones a la vez, y desactivar el área de origen contra devolver hacia ella (nunca una devolución pendiente hacia un área desactivada) |
| `integration/derivacion/atomicidad.test.ts`, caso nuevo (T135) | Un fallo del historial al devolver no deja cierre, derivación nueva ni operación |
| `contract/derivacion.contract.test.ts`, bloque "Historia 4" (T132) | 201, 200, 400, 401, 403, 404, 409 (tres códigos) y 428 de `POST …/devolucion` |
| `e2e/derivacion-devolucion.spec.ts` (T137) | Devolver sin confirmar y con motivo, Mesa de Partes recibe, descarga, vuelve a derivar con el área sugerida, `MESA_PARTES_NO_DEVUELVE` forzado, documentos no disponibles después y recorrido completo |

**Lo que solo se verifica con base de datos real** (los dobles unitarios no lo reemplazan): el orden
insertar-la-nueva-y-luego-cerrar-la-original (la clave foránea `cerrada_por_derivacion_id`), los
`CHECK` y disparadores de la migración 009 para esas filas, el bloqueo por expediente y la
actualización condicional bajo concurrencia, el bloqueo `FOR SHARE` del área de origen contra su
desactivación, el filtro SQL de la bandeja de Mesa de Partes (FR-010) y la atomicidad con el historial.

## Resultado de lo que sí se ejecutó

- Backend: 46 suites y 608 pruebas unitarias en verde; `lint`, `prettier --check`, `typecheck` y
  `depcruise` sin hallazgos.
- Frontend: 13 suites y 148 pruebas en verde; `lint`, `prettier --check` y `typecheck` sin hallazgos.
  El frontend no tiene `depcruise`.
- E2E: `prettier --check` y `tsc --noEmit` sin hallazgos (no tiene `lint`).

## Cambios a pruebas existentes (no son aserciones debilitadas)

- `backend/tests/unit/derivacion/dobles.ts`: la bandeja en memoria pasa `incluirDevolucionesRecibidas`
  a `pendienteEnBandeja`. Es infraestructura del doble; la regla vive en el dominio y en el SQL.
- Ninguna otra prueba de US1, US2 o US3 cambió.

## Contrato

- `POST /derivacion/derivaciones/{id}/devolucion`, `ResultadoOperacion` (con `cerrada` DEVUELTA) y los
  409 `DERIVACION_CAMBIO_ESTADO | MESA_PARTES_NO_DEVUELVE | AREA_INACTIVA` **ya estaban** en el contrato
  (T004). No hay endpoints, campos ni códigos de error nuevos.
- Se completaron dos descripciones, con el mismo texto en `specs/003-derivacion-expedientes/contracts/openapi.yaml`
  y en `backend/openapi/openapi.yaml`: la de `GET …/preparacion` (Mesa de Partes sobre un expediente ya
  derivado: `desdeDerivacionId` es la devolución recibida; con una pendiente, `RECEPCION_NO_CONFIRMADA`;
  el área del tipo vuelve a sugerirse) y la de `GET /derivacion/bandeja` (en Mesa de Partes se agregan las
  devoluciones recibidas, FR-010). Verificado con un script: las 12 rutas `/derivacion/*` y los esquemas
  de Derivación son idénticos en las dos copias; los únicos esquemas distintos son los compartidos de
  la 002 (`Problema`, `DetalleExpediente002`, etc.), que el archivo de la 003 solo referencia.
- `contracts/api-publica-modulos.md` no cambia: no se agregó nada a `index.ts` de ningún módulo.

## Desviaciones y decisiones de interpretación

1. **Una derivación pendiente de recepción también se devuelve** (FR-019: "antes o después de confirmar").
   Quien devuelve no queda registrado como receptor: `recibida_*` de la original sigue en `NULL`.
2. **Orden de las reglas en `devolver`**: área distinta del destino (403 `NO_ES_AREA_DESTINO`) → rol
   Operador de Mesa de Partes (409 `MESA_PARTES_NO_DEVUELVE`) → estado cerrado (409 con el estado actual)
   → motivo (400). El 403 va primero para no revelar el estado de una derivación ajena. El 409 de área
   desactivada se comprueba después, bajo el bloqueo del área (`bloquearActivas`).
3. **Idempotency-Key**: se resuelve antes de las demás reglas, como en derivar; reutilizada sobre otra
   derivación responde 400 `Idempotency-Key`.
4. **La inversa** guarda `area_sugerida_id = NULL` y `deriva_desde_id = NULL` (el vínculo es `devuelve_id`).
5. **Mesa de Partes vuelve a derivar** una devolución recibida con el mismo endpoint de derivar y
   `desdeDerivacionId`; solo se admite si es una devolución dirigida a su área (otra derivación: 403
   `SIN_PERMISO_DERIVAR`). La cierra como DERIVADA con cualquier finalidad y también si el destino es
   solo para conocimiento (FR-018). Sin `desdeDerivacionId` sobre un expediente ya derivado sigue siendo
   409 `EXPEDIENTE_YA_DERIVADO` (H1-E6).
6. **Vista por defecto de Mesa de Partes (FR-010)**: se agregan las devoluciones **recibidas** de
   cualquier finalidad. La decide el rol del usuario (`OPERADOR_MESA_PARTES`), no un nombre de área.
7. **Hueco a vigilar, no resuelto (FR-015 en `false`)**: con `DERIVACION_CONOCIMIENTO_CONFIRMA=false`, una
   devolución **pendiente** de conocimiento (por ejemplo, hacia Mesa de Partes) no aparece en la vista por
   defecto, porque se aplica la regla común de D8. La spec no dice qué hacer; con el valor inicial (`true`)
   no ocurre. Se deja anotado, sin cambiar la regla.
8. **Voucher para Mesa de Partes ante una devolución de conocimiento**: por la ruta de Derivación (research
   D5) el voucher solo se entrega con una derivación vigente de ATENCION; una devolución de conocimiento
   hacia Mesa de Partes no lo entrega. La spec (FR-026) habla de "documentos" para Mesa de Partes sin
   distinguir el voucher. No se cambió; **[PENDIENTE]** de validación.
9. **T146**: el botón "Devolver" se agregó a `DetalleDerivacion.tsx` (oculto para Mesa de Partes). La
   etiqueta "Devolución" ya existía en `DetalleDerivacion.tsx` y `BandejaArea.tsx` (historias 2 y 3), así
   que `BandejaArea.tsx` no cambió; la bandeja no ofrece "Devolver": se hace desde el detalle.
10. **Datos de las E2E**: se sembró un área nueva, `Oficina E2E de devoluciones` (sin personal), como destino
    de lo que Mesa de Partes vuelve a derivar, para no sumar derivaciones a Dirección General ni a las
    áreas de US1 a US3. Ningún nombre existente es subcadena de ella ni al revés (`Secretaría Académica`,
    `Dirección General`, `Unidad Administrativa`, `Área E2E con personal`, `Secretaría Académica E2E`,
    `Tecnologías de la Información`). Devolver usa a la Secretaría existente y cada prueba registra su
    propio expediente.
11. **Riesgo de las pruebas de integración y contrato que desactivan áreas**: el caso `AREA_INACTIVA` de
    `contract/derivacion.contract.test.ts` desactiva por SQL el área de origen de la derivación, que es el
    área compartida de los operadores de prueba (`Área de Pruebas`), y la reactiva en un `finally`. Las
    pruebas de un mismo archivo corren en serie; si falla a mitad, el `finally` la restablece.

## Defectos encontrados

Ninguno en lo ejecutado. Hay que vigilar, en la primera corrida con Docker: los dos casos de concurrencia
de `concurrencia.test.ts` que dependen de la desactivación por la API (`AREA_EN_USO` / 200) y el caso
`AREA_INACTIVA` del contrato.

## Fallo de la E2E de la 001 durante la corrida de US4 (corregido en la prueba)

`gestion-areas.spec.ts` › "reasignado el usuario, el área se desactiva y ya no se ofrece (H4-E3)" falló una
vez: la pantalla mostraba "El usuario ya tiene ese rol en esa área." y el select seguía en el área actual.
**Causa: carrera de interfaz y de prueba, anterior a US4.** `Formulario.tsx:196-199` (`mostrar()`)
restablece rol y área al llegar el usuario; si llega después de `selectOption`, pisa la selección y se envía
el área actual (regla de `usuario.ts:162`). US4 no tocó Administración, ni el sembrado nuevo participa.

- **Prueba corregida** (sin cambiar la aserción de `status` ni la condición de H4-E3): antes de
  `selectOption`, espera a que exista una `<dd>` con el área actual (una sola; las `<option>` no tienen
  rol `definition`), señal de que el usuario ya cargó.
- **Pendiente para la fase final**: en `Formulario.tsx:196-199`, no restablecer los campos en `mostrar()`
  si el usuario ya los editó.
- **Otras pruebas con el mismo patrón posible** (solo listadas, sin corregir):
  `gestion-usuarios.spec.ts:151` (mismo `Formulario`, edición de usuario) y `tipos-tramite.spec.ts:59` y
  `:73` (formularios de tipo que cargan datos del servidor; por confirmar si restablecen al cargar).
  Los `selectOption` de formularios nuevos no recargan datos del servidor sobre lo elegido.
