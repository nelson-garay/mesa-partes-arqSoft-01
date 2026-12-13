# ADR-028 · «Observado» es una condición leída por puertos de cada consumidor; el estado público no cambia

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA04 Seguridad; DA01
Trazabilidad e integridad; DA05 Mantenibilidad · **Relacionada con**: ADR-015, ADR-018, ADR-024

## Contexto

«Observado» **no es una etapa ni un estado**: no cambia el estado público (Recibido, En trámite, Respondido,
Archivado) ni toca derivaciones (spec 004, FR-007, FR-008, FR-016; spec 007, línea 293; spec 003, FR-029). Pero
tres lugares tienen que mostrarla: la consulta pública (con motivo y fecha), las bandejas y el detalle del
área, y la vista de solo lectura de Mesa de Partes.

**Lo que ya hay** (verificado):

- `calcularEstado` (`consulta/domain/estado-publico.ts`) recibe `{ derivaciones, respuestas, archivo }` y
  aplica Archivado > Respondido > En trámite > Recibido. Reportes tiene una copia deliberada
  (`reportes/domain/estado-reporte.ts`, ADR-018) y la mitigación 5 de ADR-018 dice que quien cambie los hechos
  del estado debe actualizar Reportes. **Aquí los hechos del estado no cambian.**
- `SeguimientoPublico` (`consulta/domain/seguimiento-publico.ts`) es la **lista blanca** del administrado;
  `armarRecorrido` y `textos-publicos.ts` arman el recorrido y los textos; `consulta.controller.ts` serializa;
  el contrato está en `backend/openapi/openapi.yaml` y `frontend/src/api/consulta.ts`. Los hechos de Derivación
  y de las respuestas llegan por puertos que declara Consulta (`SeguimientoDeDerivacion`, `RespuestasPublicas`).
- `consulta` no importa de `respuestas` ni de `derivacion` (dependency-cruiser, 005).

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **Cada consumidor declara su puerto de lectura de observaciones; `observaciones` entrega fábricas que `aplicacion.ts` inyecta; `calcularEstado` y `estado-reporte.ts` no se tocan** | Mismo patrón que respuestas; el estado queda intacto por construcción; la prueba de equivalencia de 007 sigue valiendo sin cambios | Tres puertos pequeños (consulta, derivación, recepción) |
| B | Añadir un quinto estado `OBSERVADO` a `calcularEstado` | Muestra la condición con el mecanismo de estados | Contradice la spec y ADR-018 (se rechaza el filtro `OBSERVADO`); obliga a cambiar Reportes |
| C | Guardar `observado` como columna del expediente | Lectura barata | Exige `UPDATE` (ADR-024) y toca tablas de 002/003 |
| D | El frontend llama aparte a un endpoint de observaciones por expediente | Sin tocar bandeja ni consulta | N+1 en la bandeja; la regla de acceso la decidiría cada llamada; la consulta pública tendría dos peticiones con credenciales |

## Decisión

**Alternativa A.**

**1. Consulta pública** (núcleo, fase B).

- Puerto nuevo en `consulta/domain/observaciones-publicas.port.ts`:
  `ObservacionesPublicas { vigenteDe(id): Promise<ObservacionPublica | null>; documentosVigentes(id):
  Promise<DocumentoVigentePublico[]> }`, con `ObservacionPublica { id, motivo, registradaEn }` y
  `DocumentoVigentePublico { id, nombre, clase, presentadoEn }`. Lo cumple `crearObservacionesPublicas(pool)` de
  `observaciones`, inyectado por `aplicacion.ts`. Solo se lee la **vigente**: el recorrido no cambia.
- `ConsultarSeguimientoUseCase` lee `vigenteDe` en paralelo con los otros hechos; **solo si hay una vigente**
  pide `documentosVigentes`. **No pasa nada de esto a `calcularEstado`**: su firma y su prueba no cambian.
- `SeguimientoPublico` añade `observacion?: { desde, motivo, documentos }`, **opcional y ausente cuando no
  hay una observación vigente** (FR-015: «sin observación vigente no muestra nada»). Así, la prueba de lista
  blanca de 005 (`consulta-lista-blanca.contract.test.ts:82`, que compara las claves exactas del cuerpo) y
  `seguimiento.test.tsx` del frontend (que construye un `SeguimientoPublico` sin el campo) **siguen pasando
  sin editarse**, porque sus escenarios no tienen observación. La lista blanca se amplía **a propósito** con
  una prueba nueva para el caso observado (claves exactas incluida `observacion`); el comentario del archivo,
  que dice «no hay motivos», se corrige: **el motivo de una observación se redacta para el administrado**
  (spec, términos). No se muestran nombres de personal ni el área en este campo.
- **El recorrido público no cambia** **[DECISIÓN]** (2026-12-13): `armarRecorrido` y `recorrido-publico.ts` no
  se tocan y **no se agregan pasos** «Observación registrada» ni «Subsanación recibida» en esta entrega. La
  observación vigente se muestra como un **aviso destacado** de la consulta (campo `observacion`, con su motivo y
  su fecha); lo ya subsanado no aparece en la consulta pública.
- `textos-publicos.ts` agrega los textos del aviso destacado; `consulta.schema.ts` valida el cuerpo de
  la subsanación (ADR-025); `consulta.controller.ts` serializa con `aIsoLima`.
- Contratos: `openapi.yaml` (el esquema de seguimiento y la ruta nueva) y `frontend/src/api/consulta.ts`.
  La frase «No hay estado «Atendido» ni «Observado»» de `openapi.yaml` se conserva y se completa: «Observado
  es una condición, no un estado».

**2. Bandejas y detalle del área** (fase D).

- Derivación declara `CondicionObservado { observadosEntre(expedienteIds: string[]): Promise<Set<string>> }`
  y `ConsultarBandeja` y `ConsultarEnviados` marcan `observado: boolean` por fila con **una sola consulta
  por página** (máximo 50 ids). Sin N+1. No cambia el filtro ni el orden ni las etiquetas de estado y
  finalidad de la derivación.
- El detalle y el historial de observaciones de un expediente salen de las rutas de `observaciones`
  (`/observaciones/expedientes/{id}/observaciones`), como el detalle de respuestas sale de las de Respuestas;
  **no se amplía** `ConsultarExpedienteAreaUseCase`.

**3. Mesa de Partes** (fase D, recortable). Recepción declara el mismo puerto `CondicionObservado` y marca
`observado` en la bandeja y el detalle del Operador, **solo de lectura**: ninguna acción nueva. La prueba que
prohíbe botones de rechazo, devolución, eliminación u «observar» en la bandeja de Mesa de Partes
(`frontend/tests/bandeja.test.tsx:215`) sigue pasando **sin modificarse**: la marca es un texto, no un botón
(ver el plan, fase D).

**4. Reportes: sin cambios.** Ni `estado-reporte.ts` ni sus consultas SQL se tocan (ADR-031).

**5. Reglas de dependencia nuevas** (dependency-cruiser): `consulta-sin-observaciones`,
`derivacion-sin-observaciones`, `recepcion-sin-observaciones`, `observaciones-sin-pares` y
`respuestas-sin-observaciones` (texto en [api-publica-modulos.md](../contracts/api-publica-modulos.md)).

## Consecuencias

- **Positivas**: el estado público y el del reporte coinciden por construcción; añadir la condición no
  cambia ninguna función de estado; cada consumidor define lo que necesita y nada más.
- **Negativas**: la lista blanca de la consulta crece y exige actualizar la prueba de contrato
  (`consulta-lista-blanca.contract.test.ts`); la bandeja de Derivación gana un puerto y una consulta por
  página.
- **Riesgo**: que una persona, al ampliar la lista blanca, añada por error otro dato. Lo cubre la prueba de
  lista blanca (cualquier campo no previsto la rompe) y la revisión del contrato OpenAPI.

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.