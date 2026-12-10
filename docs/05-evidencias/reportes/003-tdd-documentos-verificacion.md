# TDD en la funcionalidad 003: documentos de derivación en la verificación semanal

**Fecha**: 2026-12-09 · **Alcance**: T175 a T182 de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md)
(FR-033 de la 003 y nota en FR-009 de la 002).

## Qué se hizo

- Spec: FR-033 (003) y nota fechada en FR-009 (002), aprobados por el responsable.
- Recepción declara el puerto `DocumentosExternos` (`domain/documentos-externos.port.ts`); su
  `VerificarDocumentosUseCase` suma esos documentos a los propios. La dependencia es **obligatoria**.
- Derivación entrega `crearConsultaDocumentos(pool)` (solo lectura: ruta y huella); `aplicacion.ts`
  la inyecta. Recepción no importa Derivación. `depcruise`: sin violaciones.
- Documentación: `diseño-interno-de-modulos.md`, `Nivel3-Diagrama-de-Componentes.md` y
  `contracts/api-publica-modulos.md`. No cambia ninguna ruta HTTP, así que **no se tocó
  `openapi.yaml`**.

## Escritas antes y vistas fallar

| Prueba | Resultado antes del código |
|---|---|
| `unit/recepcion/bandeja.use-cases.test.ts`, bloque "con documentos de derivación" (T177) | Se quitó temporalmente la implementación del caso de uso y fallaron **2 pruebas** (el archivo con fila de derivación se informaba como huérfano y no se verificaba su huella) |

### Pruebas que nacieron en verde

- El caso existente "separa alterados, faltantes y huérfanos…" sigue en verde: se le agregó el
  puerto con una lista vacía y verifica que el resultado de la 002 no cambia.

## Escritas pero no ejecutadas (necesitan Docker)

- `integration/recepcion/verificar-documentos-derivacion.test.ts` (T176): **no se vio fallar ni
  pasar**. Cubre íntegro, alterado, faltante, huérfano real, evento `DOCUMENTOS_VERIFICADOS` y que
  no se borra nada. T180 (el adaptador SQL) solo tiene esta prueba como cobertura.

## Desviaciones y observaciones

- `tests/unit/recepcion/descarga-desde-area.modulo.test.ts` construye el módulo completo: se le
  agregó `documentosExternos` por ser obligatorio. No se cambió ninguna aserción.
- `accesoDocumentos` sigue siendo opcional en `DependenciasRecepcion` ("sin ella, todo se
  permite"), como estaba. Con `documentosExternos` obligatorio no hay ese riesgo; el de
  `accesoDocumentos` es previo y no se tocó.
- Los diagramas `img/*.drawio.svg` no se actualizaron (T168, manual): falta mostrar este puerto.
- El texto de ADR-015 no se modificó: sigue aprobada y el puerto nuevo sigue su mismo patrón.

## Verificación local

`prettier --write` sobre los archivos tocados de `backend/src` y `backend/tests`, `lint`,
`prettier --check`, `typecheck` y `depcruise` en verde; unitarias: 46 suites, 610 pruebas en verde.
Frontend y e2e no se tocaron.
