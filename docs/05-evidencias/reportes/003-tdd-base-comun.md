# TDD en la funcionalidad 003: preparación y base común

**Fecha**: 2026-12-08 · **Alcance**: T001a a T030 y T169 a T171 de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md).

Ninguna prueba nueva se escribió después de su código. Hay, en cambio, pruebas que **no se vieron
fallar** porque necesitan Docker.

## Escritas antes y vistas fallar

| Prueba | Cómo falló antes del código |
|---|---|
| `unit/shared/config-derivacion.test.ts` (T005) | `config.derivacion` no existía |
| `unit/historial/catalogos-derivacion.test.ts` (T006) | Faltaban las cuatro acciones |
| `unit/administracion/area.test.ts` (T009) | No se contaban las derivaciones |
| `unit/shared/errores-derivacion.test.ts` (T014) | La suite no cargaba: faltaban las clases |
| `unit/derivacion/dominio-base.test.ts` (T018 a T020) | La suite no cargaba: faltaba el módulo |
| `unit/derivacion/consulta-acceso.test.ts` (T021, T022) | La suite no cargaba: faltaba el módulo |
| `frontend/tests/areas.test.tsx` (T030) | El aviso no mencionaba las derivaciones |

Las tres pruebas de T014 y T018 a T022 no figuran en `tasks.md`; se agregaron para que ese código
tuviera una prueba previa que se pueda ejecutar sin Docker.

## Escritas antes, pero no vistas fallar (necesitan Docker)

El "falla primero" queda **sin comprobar**. La integración la ejecutó después el responsable (ver
abajo); la de contrato (T011) todavía no consta.

| Prueba | Código que cubre |
|---|---|
| `integration/migraciones-recepcion.test.ts` (T007) | Migración 008 (T016) |
| `integration/derivacion/migracion.test.ts` (T008) | Migración 009 (T017) |
| `integration/administracion/areas.test.ts` (T010) | Desactivación con derivaciones (T024 a T027) |
| `contract/areas.contract.test.ts` (T011) | Contrato del 409 (T028, T029) |
| `integration/derivacion/consulta-acceso.test.ts` (T012) | SQL de `crearConsultaAcceso` (T021) |
| `integration/administracion/crear-administrador-inicial.test.ts` (T171) | Inyección del puerto |

Como las de integración pasaron a la primera, conviene romper temporalmente la regla que prueba y verla fallar, como en
la [comprobación de la 002](002-desviacion-tdd-y-mutaciones.md).

## Sin prueba propia previa

- Los guiones `crear-admin-inicial.ts` y `sembrar-usuarios-perf.ts` (T169, T170): solo los verifica
  `typecheck`.
- Documentos, `.env.example`, `docker-compose.yml` y la fusión del contrato (T001a a T004): no tienen
  pruebas. En el contrato se comprobó que no queden referencias sin resolver.

## Diferencia con `tasks.md`

T030 señalaba `frontend/src/paginas/areas/Lista.tsx`, pero el aviso de "área en uso" está en
`Formulario.tsx` y arma su propio texto. Se cambió `Formulario.tsx`; `Lista.tsx` no se tocó.

## Primera ejecución de la integración (2026-12-08)

278 de 280 pruebas pasaron. Las dos que fallaron comparaban de forma exacta el detalle del 409
`AREA_EN_USO`, que ahora trae `derivacionesPendientes: 0` (el cambio planificado):

| Aserción | ¿Estaba en el plan? |
|---|---|
| `integration/administracion/areas.test.ts` | El archivo sí (T010); esta aserción anterior no se actualizó |
| `integration/administracion/catalogo.test.ts` | **No**: se descubrió al ejecutar la integración |

Al buscar más comparaciones exactas apareció una tercera en `contract/areas.contract.test.ts`
(archivo de T011), corregida antes de ejecutar las pruebas de contrato. Las tres aserciones se
actualizaron **después** del código.
