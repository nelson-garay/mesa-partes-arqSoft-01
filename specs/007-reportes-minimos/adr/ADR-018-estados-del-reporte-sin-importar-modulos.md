# ADR-018 · Los estados del reporte se obtienen con hechos leídos por `reportes`, sin importar otros módulos

**Estado**: **Propuesta** (2026-12-12; espera aprobación) · **Funcionalidad**: 007 · **Atributos**: DA04
Seguridad; DA01 Trazabilidad e integridad; DA05 Mantenibilidad · **Relacionada con**: ADR-002, ADR-015

## Contexto

El reporte cuenta expedientes por **estado actual**. El estado no se guarda: lo calcula la consulta
pública con la precedencia Archivado > Respondido > En trámite > Recibido, a partir de tres hechos que
viven en tres esquemas (`derivacion.archivo_expediente`, `respuestas.respuesta`,
`derivacion.derivacion`). El módulo `reportes` no puede importar de ningún otro módulo (FR-022, ADR-015),
y un conteo sobre decenas de miles de expedientes no puede calcularse expediente por expediente.

Riesgos a resolver: (1) cómo leer tres esquemas sin importar módulos, (2) que el reporte y la consulta
del ciudadano **no se contradigan**, (3) no abrir una puerta a datos personales.

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| A | Puerto de `reportes` implementado con **SQL en `aplicacion.ts`** | Cumple la letra de ADR-015 (la composición inyecta) | Consultas dentro de la raíz de composición, que solo conecta; no se prueba sin levantar toda la aplicación; el acoplamiento a tablas ajenas queda escondido |
| **B** | **Puerto de `reportes` implementado en `reportes/infrastructure` con una sola sentencia de solo lectura que devuelve hechos, no estados; la precedencia en el dominio; matriz de equivalencia** | Un solo archivo concentra el acoplamiento a esquemas ajenos y se puede probar; la regla es TypeScript probable sin base; una sola instantánea | Excepción a la regla 3 del C4 nivel 3; dos copias de la precedencia (se vigilan con la matriz) |
| C | Un puerto por proveedor (Recepción, Derivación, Respuestas) y combinar en memoria | Respeta la regla 3 y el patrón de `crearSeguimientoPublico` | Con AC06 (180 000 expedientes) hay que traer decenas de miles de ids por consulta, desde tres instantáneas distintas; y la precedencia se repite igual |
| D | Una **vista SQL** de `reportes` (migración) que une los tres esquemas | `reportes` solo lee su propio esquema; la base ejecuta con los privilegios del dueño | Necesita migración y número (coordinación con la 013); la precedencia queda en SQL; más difícil de probar |
| E | Mover `calcularEstado` a `shared/` y que `consulta` y `reportes` la usen | Una sola regla, sin duplicación | Edita código de 005 ya entregado y probado; el reporte igual necesita un puerto de hechos |
| F | Invocar la consulta pública por cada expediente | — | N+1, y una verificación Argon2id por expediente |
| G | Guardar el estado en una columna | Lectura trivial | La spec lo prohíbe; hay que mantenerlo sincronizado |

## Decisión propuesta

**Alternativa B.**

- Puerto `LecturaDeConteos` en `reportes/domain`, con una operación que recibe un rango de fechas de
  Lima y un alcance (global o un área) y devuelve **cuántos expedientes hay por combinación de hechos**
  (`archivado`, `conRespuesta`, `conDerivacion`), como máximo 8 filas.
- Implementación `postgres-lectura-de-conteos.ts` en `reportes/infrastructure`, con el `pool` que recibe.
  No importa nada. Solo `SELECT`, de **ocho** columnas de **cuatro** tablas
  ([data-model.md](../data-model.md), sección 1). Corre en una transacción `READ ONLY` (ADR-019).
- `reportes/domain/estado-reporte.ts` convierte las 8 combinaciones en los 4 estados con la **misma
  precedencia** que `calcularEstado`.
- **Prueba obligatoria y no recortable** (la que pidió el responsable):
  1. *Unitaria*: para las 8 combinaciones, el estado de `reportes` es igual al de `calcularEstado` de
     `consulta` (la prueba importa ambos; las pruebas no están sujetas a dependency-cruiser).
  2. *De extremo a extremo (integración)*: se crean expedientes reales en los cuatro estados con los casos
     de uso existentes; para cada uno, el estado de `POST /publico/seguimiento` coincide con el estado en
     que lo cuenta `GET /reportes/expedientes`.
  3. *De esquema*: la prueba de integración de la lectura falla si una columna leída desaparece.
- `aplicacion.ts` inyecta solo lo que es de otros módulos (auditoría y nombres de área); no contiene SQL.

## Consecuencias

- **Positivas**: el reporte y la consulta no pueden divergir sin que una prueba falle; el dominio no
  conoce SQL; el acoplamiento a esquemas ajenos tiene un solo lugar, con nombre y bajo prueba.
- **Negativas**: es una **excepción deliberada a la regla 3 del C4 nivel 3** (ADR-015 descartó que
  Recepción leyera tablas de Derivación para autorizar). Aquí se acepta porque lo que sale son
  **conteos**, no datos, y porque el lector solo hace SELECT. Si `derivacion`, `respuestas` o `recepcion`
  cambian el nombre de una columna leída, falla una prueba de `reportes` (no el runtime).
- **Se revisa** si el reporte crece (listados con detalle, más hechos): el camino natural es la
  alternativa D o E.
- **Documentación**: agregar al C4 nivel 3 el componente Reportes (hoja) y la excepción.

## Pendiente

Aprobación del responsable. Si prefiere cero duplicación de la precedencia, la alternativa E; si prefiere
la lectura en la composición, la alternativa A.
