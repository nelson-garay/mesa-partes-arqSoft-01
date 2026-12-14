# ADR-031 · Reportes no cambia: la 004 demuestra que el estado del reporte sigue igual al de la consulta

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA01 Trazabilidad e
integridad; DA05 Mantenibilidad · **Relacionada con**: ADR-018, ADR-019, ADR-028

## Contexto

La mitigación 5 de ADR-018 obliga a quien cambie los **hechos** que determinan el estado a actualizar
Reportes y su matriz de equivalencia. La 004 **no cambia esos hechos**: «observado» es una condición
(ADR-028), no entra en `calcularEstado` y no se crea ningún estado. La spec 007 (línea 293) y la 004 (FR-037,
SC-009, historia 5) piden **demostrarlo**, no solo afirmarlo.

**Lo que ya hay** (verificado):

- `reportes` es una hoja: no importa de otros módulos y nadie lo importa (reglas `reportes-sin-modulos` y
  `nadie-importa-reportes`). Lee tres hechos por SQL propio: archivo, respuesta y derivación
  (`reportes/domain/estado-reporte.ts`).
- `backend/tests/unit/reportes/filtros-esquema.test.ts:102` rechaza `ATENDIDO`, `OBSERVADO`, `PENDIENTES` y
  otros valores de `estado`.
- `backend/tests/integration/reportes/equivalencia-con-seguimiento.test.ts` (T017, **obligatoria**) crea los
  expedientes con los casos de uso reales y compara el estado de `POST /publico/seguimiento` con el conteo de
  `GET /reportes/expedientes`; sus escenarios salen de `iniciarEscenarioConsulta`
  (`tests/integration/consulta/soporte.ts`).

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **No tocar `reportes/` ni `estado-publico.ts`; agregar una prueba nueva de equivalencia con casos observados que no modifica la existente; prohibir con dependency-cruiser que `reportes` mencione `observaciones`; comprobar en la entrega que el diff de esos archivos está vacío** | Es la demostración que pide ADR-018; no arriesga el T017 ya aprobado | Una prueba más |
| B | Ampliar la matriz T017 con un caso observado | Una sola prueba | Edita un archivo aprobado de 007 |
| C | Cambiar el reporte para contar observados aparte | Información de gestión extra | Está fuera de alcance (spec 004, «Reportes nuevos») |

## Decisión

**Alternativa A.**

1. **Archivos intactos** (verificación de la entrega, ver [quickstart.md](../quickstart.md)):
   `git diff main -- backend/src/modules/reportes backend/src/modules/consulta/domain/estado-publico.ts
   backend/tests/unit/reportes/filtros-esquema.test.ts backend/tests/integration/reportes/
   equivalencia-con-seguimiento.test.ts` **debe quedar vacío**.
2. **Prueba nueva** `backend/tests/integration/reportes/equivalencia-con-observacion.test.ts` (sin
   `INSERT` directos, igual que T017): con el escenario real, observa por la API y compara, **antes de
   observar, con la observación vigente y después de subsanar**, que el estado de la consulta y el estado en
   que cuenta el reporte son el mismo y que los conteos por estado y el total **no cambian**. Casos:
   - **En trámite** (derivado y recibido) observado y subsanado.
   - **Respondido** observado (la respuesta no cierra la observación, spec [PENDIENTE] 3) y subsanado.
   - **Archivado con observación vigente**: se observa, se archiva (no se impide, [PENDIENTE] 3) y se
     comprueba que cuenta como Archivado y que la consulta sigue mostrando `observacion` con el estado
     `ARCHIVADO`.
   - **Recibido** no puede observarse (sin derivación, no hay atención vigente): la prueba lo asegura con el
     403 esperado y comprueba que el conteo no cambia.
   - Expedientes observados y no observados juntos: el conteo de cada estado es el mismo que sin
     observaciones.
3. **El filtro `OBSERVADO`** sigue rechazándose: `filtros-esquema.test.ts` pasa **sin modificarse** (unitario,
   esquema). `reportes.contract.test.ts` solo prueba `ATENDIDO` como estado desconocido (línea 160), así que
   **no** hay hoy una prueba de contrato con `OBSERVADO`: la prueba nueva del punto 2 añade un caso
   `GET /reportes/expedientes?estado=OBSERVADO` → 400, sin editar el archivo existente. Se ejecutan ambas en
   la entrega.
4. **Regla de arquitectura**: dependency-cruiser ya impide que `reportes` importe de otro módulo. Se añade una
   prueba unitaria (`reportes-no-menciona-observaciones.test.ts`) que lee los archivos de
   `src/modules/reportes/` y falla si aparece el esquema `observaciones` o el texto `observad` en SQL o código:
   la regla del importador **no detecta** el SQL ajeno (ADR-018 lo reconoce).
5. **Contrato**: las rutas de `/reportes/*` del `openapi.yaml` no cambian; la frase «No hay estado «Atendido»
   ni «Observado»» se mantiene.
6. **Evidencia**: el resultado de estas pruebas se registra en `specs/004-observacion-subsanacion/
   validacion.md` al terminar (mitigación 5 de ADR-018 cumplida por demostración).

## Consecuencias

- **Positivas**: el reporte coincide con la consulta por construcción y por prueba; ninguna decisión de 007
  se reabre.
- **Negativas**: el escenario del caso «Respondido observado» y del «Archivado con observación» depende de que
  la observación esté disponible por API antes de ejecutar la prueba: **solo corre cuando la fase A está
  hecha**; si se recorta la 004, la prueba se recorta con ella.
- Si más adelante se decidiera **impedir** responder o archivar con una observación vigente ([PENDIENTE] 3), los
  casos 2 y 3 cambian, y entonces sí habría que revisar `estado-reporte.ts` (se anota en el plan).

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.