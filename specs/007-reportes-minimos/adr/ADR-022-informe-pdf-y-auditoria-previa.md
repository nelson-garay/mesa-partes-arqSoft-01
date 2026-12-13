# ADR-022 · Informe PDF con `@cantoo/pdf-lib` y evento de auditoría registrado antes de generarlo

**Estado**: **Aceptada** (2026-12-12) · **aprobada con prueba de historial caído** · **Funcionalidad**: 007 (prioridad 2,
recortable) · **Atributos**: DA01 Trazabilidad e integridad; DA05 Mantenibilidad · **Relacionada con**:
ADR-011, ADR-012, ADR-018

## Contexto

El Operador puede descargar el reporte como PDF (FR-017 a FR-020). La spec exige: la librería de PDF que
el proyecto ya usa y **ninguna dependencia nueva**; quién lo generó, cuándo y con qué filtros; la leyenda
de que **no es un documento firmado digitalmente**; un evento de auditoría **nuevo** registrado **antes**
de generar el PDF, de modo que si no se puede registrar, no se entregue. `reportes` no puede importar de
otros módulos.

**Lo que ya existe** (verificado): `recepcion/infrastructure/cargo-pdf.ts` (`@cantoo/pdf-lib` 2.11.1, A4,
Helvetica, todo texto por `aWinAnsi`); `generar-cargo.use-case.ts:46-61` (el evento `CARGO_REIMPRESO` se
registra **antes** de generar; si falla, sube la excepción y no hay PDF); `recepcion.controller.ts`
(`Cache-Control: no-store`, `Content-Disposition: attachment`); `win-ansi.ts` es puro y lo usan
`cargo-pdf.ts` y su prueba.

**Catálogo de eventos**: `ACCIONES` y `TIPOS_ENTIDAD` están en **código** (`historial/domain/evento.ts`).
`historial.evento.accion` y `entidad_tipo` son `text NOT NULL` **sin `CHECK`** (`004_historial.sql`); la
`005_historial-actor-administrado.sql` solo tocó el `CHECK` de `actor_tipo`. **Agregar una acción o un tipo
de entidad no necesita migración.**

## Alternativas

**Dónde queda el helper `win-ansi`**

| | Alternativa | Veredicto |
|---|---|---|
| **A** | **Moverlo a `src/shared/pdf/win-ansi.ts`; `recepcion/infrastructure/win-ansi.ts` lo reexporta** | **Propuesta**: es puro, `shared` no importa módulos, y no cambian `cargo-pdf.ts` ni su prueba |
| B | Copiarlo en `reportes` | Dos copias de una tabla de caracteres que mantener |
| C | Importarlo desde `recepcion/index.ts` | Rompe FR-022 (`reportes` no importa de otros módulos) |

**Cómo se traduce el fallo del evento**

| | Alternativa | Veredicto |
|---|---|---|
| **A** | **503 `AUDITORIA_NO_DISPONIBLE` con un mensaje claro** (nuevo error en `shared/errores.ts` y su mapeo en el middleware de errores) | **Propuesta**: cumple «el usuario ve un aviso claro» |
| B | Dejar subir la excepción (500 genérico), como el cargo | Menos código, pero la spec pide un aviso claro |

**Entidad del evento**

| | Alternativa | Veredicto |
|---|---|---|
| **A** | **Tipo nuevo `REPORTE`, sin id** | **Propuesta**: un informe no tiene identificador; no mezcla usos |
| B | Reutilizar `HISTORIAL` | Es de la verificación de integridad |
| C | Reutilizar `EXPEDIENTE` | Falso: no es un expediente |

## Decisión propuesta

1. **Generador** `informe-pdf.ts` en `reportes/infrastructure`, detrás del puerto
   `GeneradorInformeReporte`. El contenido se arma en una **función pura de líneas** (como
   `lineasDelCargoConEstilo`), probada aparte; el dibujo es lo único que toca la librería. `@cantoo/pdf-lib`
   ya está prohibido en el dominio por dependency-cruiser.
2. **Contenido**: institución, título, periodo (tipo, valor y rango en hora de Lima), filtros aplicados
   (estado, área o «todas»), alcance, tabla de conteos (cuatro estados, «Pendientes» y total), **quién lo
   generó** (nombre completo y rol de la sesión), **fecha y hora de generación** (Lima, del `Reloj`),
   el aviso de que **los estados son los actuales** y la leyenda **«Este informe no es un documento firmado
   digitalmente.»** Ningún nombre del administrado ni dato personal.
3. **Mismo reporte que la pantalla**: el PDF se arma con el `Reporte` que devuelve el caso de uso de
   consulta; el generador **no** consulta la base.
4. **Evento nuevo**: `REPORTE_EXPEDIENTES_GENERADO` en `ACCIONES`; `REPORTE` en `TIPOS_ENTIDAD`. Entidad sin
   id; etiqueta «Reporte de expedientes <periodo> <valor>». Detalle: periodo, valor, estado y área
   filtrados, `formato: 'PDF'`, `generadoEn`. Actor: el usuario de la sesión (rol y área de ese momento).
5. **Orden** (como `CARGO_REIMPRESO`): (1) conteos, (2) **registrar el evento**, (3) generar el PDF. Si el
   paso 2 falla, el caso de uso **no** llama al generador; la presentación responde **503
   `AUDITORIA_NO_DISPONIBLE`**.
6. **Respuesta**: `GET /reportes/expedientes/informe`, `application/pdf`, `Cache-Control: no-store`,
   `Content-Disposition: attachment; filename="reporte-expedientes.pdf"`. Solo el Operador
   (`requerirRol`); los demás, 403 y `ACCESO_DENEGADO` sin evento de informe.
7. **Ver el reporte en pantalla no se audita** (FR-016, igual que las bandejas).
8. **Migración: no hace falta.** Ni por el evento ni por el tipo de entidad ni por el PDF.
9. **Recorte** (FR-021): los archivos del informe son aparte; `ACCIONES`, `TIPOS_ENTIDAD` y
   `shared/pdf/win-ansi.ts` son aditivos y quedan sin uso si se recorta.

**Pruebas**: unitaria de las líneas (quién, cuándo, filtros, aviso, leyenda, sin datos personales,
`aWinAnsi` con un nombre de área con caracteres fuera de WinAnsi); integración (el evento queda **antes**
del PDF; con el registro fallando no hay PDF y la respuesta es 503; los otros roles reciben 403); la
prueba existente de `evento-acciones-005.test.ts` se replica para la acción nueva.

## Consecuencias

- **Positivas**: patrón conocido (cargo); sin dependencias; el recorte es limpio.
- **Negativas**: toca tres piezas de código ya entregado, pequeñas y aditivas (`evento.ts`,
  `shared/errores.ts` con su middleware, y el movimiento de `win-ansi.ts` con reexporte). Necesita que
  `aplicacion.ts` pase la institución (hoy `INSTITUCION` no se exporta de Recepción; **[PROPUESTA H]** la
  exporta por su `index.ts`).
- **Un `GET` que deja un evento** es coherente con `EXPEDIENTE_CONSULTADO` y `CARGO_REIMPRESO`.
- **[PENDIENTE]** No hay firma digital (fuera de alcance); el PDF lo dice expresamente.

## Aprobación

Aprobada el 2026-12-12 con una condición: **prueba de historial caído que devuelve 503** (con el registro de eventos fallando no se entrega ningún PDF y la respuesta es 503 `AUDITORIA_NO_DISPONIBLE`). `INSTITUCION` llega a `reportes` **inyectada desde `aplicacion.ts`, nunca importada**.
