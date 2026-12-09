# TDD en la funcionalidad 003: historia 2 (bandeja del área y confirmación de recepción)

**Fecha**: 2026-12-08 · **Alcance**: T087 a T107, T172 a T174 de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md).

Ninguna prueba se escribió después de su código. Ninguna de las ejecutables nació en verde. Las que
necesitan Docker **no se vieron fallar ni pasar**.

## Escritas antes y vistas fallar

| Prueba | Cómo falló antes del código |
|---|---|
| `unit/derivacion/derivacion.test.ts`, bloque `confirmarRecepcion` (T087) | `confirmarRecepcion` no existía en `Derivacion` |
| `unit/derivacion/recepcion-y-bandeja.use-cases.test.ts` (T088) | La suite no cargaba: faltaban los seis casos de uso |
| `frontend/tests/bandeja-area.test.tsx` (T093) y `detalle-derivacion.test.tsx` (T173) | Las suites no cargaban: faltaban las páginas y las llamadas de `api/derivacion` |

Resultado final: backend 43 suites y 497 pruebas unitarias en verde; frontend 11 suites y 121
pruebas en verde.

## Escritas antes, pero no vistas fallar (necesitan Docker)

| Prueba | Código que cubre |
|---|---|
| `integration/derivacion/bandeja.test.ts` (T090) | SQL de la bandeja, filtros en hora de Lima, `EXPLAIN` con los índices de D7 |
| `integration/derivacion/acceso.test.ts` (T091) | Detalle y descargas con `origen: DERIVACION`, `ACCESO_DENEGADO`, huella alterada |
| `integration/derivacion/concurrencia.test.ts`, caso nuevo (T092) | Bloqueo por expediente y `UPDATE` condicional (D2): un 200 y un 409 |
| `integration/derivacion/voucher.test.ts` (T172) | Voucher y `sinVoucher` solo con atención (D5) |
| `integration/derivacion/atomicidad.test.ts`, caso nuevo (T174) | Fallo del historial al confirmar: nada cambia |
| `contract/derivacion.contract.test.ts`, bloque "Historia 2" (T089) | Las seis rutas nuevas y sus errores |
| `e2e/derivacion-bandeja.spec.ts` (T094) | Recorrido completo y otra área sin acceso |

## Cambios a pruebas después de verlas fallar

- `frontend/tests/bandeja-area.test.tsx`: el ayudante que muestra la dirección usaba `<output>`, que
  tiene el rol `status` y chocaba con el aviso de éxito ("Found multiple elements with the role
  status"). Pasó a `<span>`. La aserción no cambió.
- `backend/tests/unit/recepcion/bandeja.use-cases.test.ts` (002): el doble de `obtenerDocumento`
  recibió `clase: 'SOLICITUD'`, porque `DocumentoGuardado.clase` pasó a ser obligatorio. Es solo un
  arreglo de compilación; ninguna aserción cambió.

## Desviaciones respecto del plan y del contrato

1. **API pública de Recepción**: se agregó `documentos.obtener(expedienteId, documentoId)` →
   `{id, clase}`, ya documentado en `contracts/api-publica-modulos.md` (2026-12-08). Derivación lo necesita para
   saber si el documento es un voucher antes de descargarlo (D5). `detalleParaPersonal` recibe el
   contexto `{origen, derivacionIds}` y es Recepción quien registra `EXPEDIENTE_CONSULTADO`, dentro
   de la transacción de quien llama.
2. **Lote de D7**: `resumenesPorIds` se pide para **todos** los expedientes de la página, no solo los
   vigentes. Así las cerradas conservan el tipo de trámite. El nombre del administrado solo se
   devuelve en las vigentes (FR-009, FR-026).
3. **Tamaño de página de la bandeja**: máximo 50 (por defecto 20), como fija research D7. El
   contrato heredaba el parámetro de la 002 (máximo 100); ahora `/derivacion/bandeja` usa
   `TamanoPaginaBandejaArea` (máximo 50). Corregido el 2026-12-08.
4. **Códigos 403 nuevos**. Ninguno contradice una FR ni un escenario (H2-E5 y FR-026 piden negar y
   registrar). Se documentaron en `contracts/openapi.yaml` y en su copia `backend/openapi/` el
   2026-12-08:
   - `NO_ES_AREA_DESTINO`: otra área intenta confirmar.
   - `AREA_NO_PARTICIPA`: ver una derivación o su documento sin ser área de origen ni de destino.
   - `SIN_DERIVACION_VIGENTE`: detalle y descargas sin una derivación vigente.

   Todos registran `ACCESO_DENEGADO` en su propia transacción.
5. **Documento de derivación**: lo descarga un área de origen o destino de la operación **y** con una
   derivación vigente sobre el expediente (regla de `calcularAcceso`). Para este documento coincide
   con research D6: el expediente ya está derivado, así que Mesa de Partes solo lo descarga con una
   devolución vigente, que es una derivación vigente hacia su área. Solo cambia el código del 403:
   `SIN_DERIVACION_VIGENTE` en vez de `DOCUMENTOS_NO_DISPONIBLES`. D6 en las rutas de Recepción se
   cubrió en la historia 1 (T034, T036, T038, T045, T054, T055). En `GET /derivacion/derivaciones/{id}`, los datos del documento solo
   aparecen si el área puede ver los documentos.
6. **Nombre en la bandeja**: la consulta por lote usa la razón social si existe; la bandeja de la 002
   usa siempre `nombres apellidos`.
7. **FR-015 en false**: confirmar una de conocimiento sigue permitido (research D8: "confirmarlas es
   opcional"). No se agregó ninguna restricción.
8. **Tipos**: `DerivacionVista` pasó a basarse en `DatosDerivacion` (sin métodos), porque
   `Derivacion` ya tiene el método `confirmarRecepcion`.
9. **Frontend**: `ROLES_DERIVACION` vive en `src/sesion/roles-derivacion.ts`, no en `Guardas.tsx`
   (regla `react-refresh/only-export-components`). Se agregó `estadoActual` al tipo `Problema`.

## Verificaciones ejecutadas

- **backend**:
  - `prettier --write` y luego `prettier --check`: sin cambios pendientes.
  - `lint`: 0 problemas (se corrigieron 2 variables sin uso).
  - `typecheck`, `depcruise` (257 módulos, sin violaciones) y unitarias: en verde.
- **frontend**: `prettier --write` y luego `--check`, `lint` (0 problemas), `typecheck` y
  componentes en verde. Los componentes se ejecutaron con `--runInBand`: en paralelo, 6 suites de
  la 001 y la 002 que no se tocaron fallaron por tiempo de espera. Solas o en serie, pasan.
- **e2e**: `prettier --write`, `prettier --check` y `tsc --noEmit` en verde.

**Sin ejecutar** (sin Docker, por instrucción): integración, contrato, E2E y k6.

## Defecto encontrado por la integración (2026-12-08)

La primera ejecución de la integración, hecha por el responsable, falló en 4 casos
(`acceso.test.ts:67` y `:159`, `voucher.test.ts:48` y `:91`): un área recibía 403
`DOCUMENTOS_NO_DISPONIBLES` al descargar un documento del expediente que le habían derivado.

- **Causa** (error de la historia 2): para la descarga desde un área se reutilizó
  `DescargarDocumentoUseCase`, la de Mesa de Partes, con un `accesoDocumentos` que siempre respondía
  que sí. Pero no se pasaba `areaId`, y `documentosDisponibles` responde que no **sin consultar** ese
  puerto cuando el expediente está derivado y no hay área.
- **Por qué la unitaria no lo vio**: `DescargarDocumentoAreaUseCase` se probaba con un doble de
  `ConsultaExpedientes` que reemplazaba toda la descarga de Recepción. Ninguna prueba sin Docker
  ejecutaba la composición real, que es donde estaba el fallo.
- **Prueba nueva** (`unit/recepcion/descarga-desde-area.modulo.test.ts`): arma el módulo real de
  Recepción con la base y el historial simulados. Se escribió antes de la corrección, contra el
  método de entonces: sus dos casos de área fallaron con `DocumentosNoDisponiblesError`. El caso de
  Mesa de Partes (la ruta HTTP sigue respondiendo 403) **nació en verde**: es de regresión.
- **Cambio a esa prueba después de verla fallar**: solo el nombre del método
  (`documentos.descargar` → `documentos.descargarYaAutorizado`).
- **Corrección**: caso de uso aparte, `DescargarYaAutorizadoUseCase`, expuesto solo en la API pública
  del módulo; el controlador HTTP no lo recibe. La huella y los eventos pasaron a
  `entregarDocumento`, común a las dos descargas. Ninguna aserción de integración se cambió.
- **Verificado tras la corrección**: `prettier --check`, `lint`, `typecheck`, `depcruise` (259
  módulos) y 500 pruebas unitarias en 44 suites.
- **Pendiente**: repetir la integración y ejecutar contrato y E2E.

## Choques de datos hallados por la E2E (2026-12-08)

Primera corrida E2E de la historia 2: 36 pruebas pasaron, 2 fallaron y 3 no corrieron. Ningún
fallo era del código.

- **QS-9 a QS-11 (`derivacion-bandeja.spec.ts`)**: la aserción esperaba "Mesa de Partes" como
  origen. El origen de una derivación es el área del responsable que deriva (`area_origen_id`,
  data-model.md), y el operador de prueba nace en el área del administrador ('Tecnologías de la
  Información'). Corrección en la prueba: usa `OPERADOR.area` (constante nueva en `datos.ts`).
- **H1-E4 (`derivacion-ingreso.spec.ts`)**: esa prueba usa `UNIDAD` como "área sin personal activo".
  El sembrado de la historia 2 dejó allí a `derivacion.unidad`, y el aviso dejó de aparecer.
  Corrección en el sembrado: el usuario pasa a un área propia de prueba, `AREA_CON_PERSONAL`
  ('Área E2E con personal'); `UNIDAD` queda sin personal y H1-E4 no se tocó.
- **Las 3 pruebas que no corrieron** son las de `alerta-integridad.spec.ts`: su proyecto
  (`historial-alterado`) depende de `general` y no corre si `general` falla. Consecuencia de los
  dos fallos, sin otra causa.
- **Pendiente**: repetir la E2E con base nueva.

## Hallazgo sin resolver (de la historia 1)

La verificación semanal de documentos de la 002 sigue informando como huérfanos los documentos de
derivación. No se cambió.
