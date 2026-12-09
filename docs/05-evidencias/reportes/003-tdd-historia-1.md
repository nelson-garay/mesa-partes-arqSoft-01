# TDD en la funcionalidad 003: historia 1 (derivar el ingreso)

**Fecha**: 2026-12-08 · **Alcance**: T031 a T086 de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md).

Ninguna prueba se escribió después de su código. Hay pruebas que **no se vieron fallar** porque
necesitan Docker, y piezas sin prueba que se pueda ejecutar sin él.

## Escritas antes y vistas fallar

| Prueba | Cómo falló antes del código |
|---|---|
| `unit/derivacion/derivacion.test.ts`, `politica-derivacion.test.ts`, `derivar-expediente.use-case.test.ts` (T031 a T033) | Las suites no cargaban: faltaban los módulos |
| `unit/derivacion/preparar-derivacion.use-case.test.ts` | La suite no cargaba: faltaba el caso de uso |
| `unit/recepcion/bandeja.use-cases.test.ts` (T034) | 8 casos en rojo |
| `unit/recepcion/confirmar-adjunto.use-case.test.ts` | La suite no cargaba: faltaba el caso de uso |
| `frontend/tests/derivar.test.tsx` y los casos nuevos de `bandeja.test.tsx` (T044, T045) | Las dos suites no cargaban: faltaba `api/derivacion` |

`preparar-derivacion` y `confirmar-adjunto` no figuran en `tasks.md`; se agregaron para que ese
código tuviera una prueba previa ejecutable.

## Escritas antes, pero no vistas fallar (necesitan Docker)

Ni el "falla primero" ni el "pasa después" están comprobados.

| Prueba | Código que cubre |
|---|---|
| `integration/recepcion/bandeja-virtual.test.ts` y `limpiar-temporales.test.ts`, casos nuevos (T036, T037) | Consultas de Recepción y temporales de derivación |
| `integration/derivacion/derivar-ingreso`, `concurrencia`, `atomicidad` y `documento-derivacion` (T040 a T043) | Repositorio, adaptadores, bloqueo de áreas y transacción única |
| `contract/recepcion-bandeja.contract.test.ts`, casos nuevos, y `contract/derivacion.contract.test.ts` (T038, T039) | Rutas, esquemas y controlador |
| `e2e/derivacion-ingreso.spec.ts` y `derivacion-acceso.spec.ts` (T047, T048) | Recorrido completo |

Cuando pasen, conviene romper temporalmente una regla y verlas fallar, como en la
[comprobación de la 002](002-desviacion-tdd-y-mutaciones.md).

## Sin prueba ejecutable sin Docker

- `PostgresDerivacionRepository`, los adaptadores, `listarActivas`, `bloquearActivas` y
  `activosPorArea` de Administración, las rutas y la composición: solo los verifican `typecheck`,
  `depcruise` y las pruebas de la tabla anterior.
- `SubirDocumentoDerivacionUseCase`: pasa la llamada sin lógica propia.

## Comparaciones exactas

Al ejecutar las pruebas unitarias y de componentes no hubo que cambiar ninguna aserción anterior.
En las de integración, contrato y E2E **no se ha comprobado**.

## Hallazgo sin resolver

La verificación semanal de documentos de la 002 compara `documentos/` solo con
`recepcion.documento`: informará como huérfanos los documentos de derivación. No los borra. El plan
no lo prevé y no se cambió.

## Primera ejecución de las E2E (2026-12-08)

34 pasaron, 1 falló y 4 no se ejecutaron. La ejecutó el responsable.

- **Fallo**: `gestion-areas.spec.ts` (001, H4-E4). Al pulsar "Crear usuario" la pantalla respondía
  "Ya existe un usuario con ese nombre de usuario."
- **Causa**: error de la 003. La preparación global (`e2e/soporte/derivacion.ts`, T046) sembraba
  `secretaria.e2e`, el mismo nombre que esa prueba crea desde la interfaz.
- **Corrección**: el usuario sembrado pasa a llamarse `area.secretaria.e2e`. La prueba de la 001 no
  se cambió. Se hizo **después** de ver el fallo.
- **No ejecutadas**: H4-E3 (el grupo corre en serie) y las 3 de `alerta-integridad.spec.ts` (su
  proyecto de Playwright depende de que `general` pase entero).
- **Pendiente**: repetir las E2E con la base nueva.

## Segunda ejecución de las E2E (2026-12-08)

La ejecutó el responsable, con la corrección anterior.

- **Fallo**: `gestion-areas.spec.ts` (001, H4-E3): *strict mode violation*. El enlace
  `secretaria.e2e` coincidía también con `area.secretaria.e2e`, porque Playwright compara los nombres
  por subcadena.
- **Causa**: la corrección anterior fue incompleta. Solo se comprobó que no hubiera nombres
  idénticos.
- **Corrección**: el usuario sembrado por la 003 pasa a llamarse `derivacion.secretaria`, que no
  contiene a ningún otro nombre de usuario de las E2E ni está contenido en otro. `direccion.e2e`, el
  otro usuario de la 003, ya cumplía. La prueba de la 001 no se cambió.
- **Queda de antes de la 003**: `operador.e2e` (001) es subcadena de `mesa.operador.e2e` (002). Hoy
  no falla porque ninguna prueba busca a `operador.e2e` como texto parcial en la interfaz. No se
  cambió.
- **Pendiente**: repetir las E2E con la base nueva.
