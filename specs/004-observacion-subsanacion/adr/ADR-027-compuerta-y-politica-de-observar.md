# ADR-027 · Observar con la política y la compuerta de Respuestas copiadas: bloqueo por expediente, una sola vigente

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA01 Trazabilidad e
integridad; DA04 Seguridad; DA05 Mantenibilidad · **Relacionada con**: ADR-015, ADR-011, ADR-024

## Contexto

Quién puede observar es **el mismo criterio que responder** (spec 004, FR-001): rol USUARIO_AREA o
DIRECCION_GENERAL, y una derivación de atención ya recibida del área sobre el expediente. Mesa de Partes
nunca observa (FR-003; constitución, Principio V). No se observa un expediente archivado (FR-004) y hay a lo
sumo una observación vigente (FR-005), también con peticiones simultáneas.

**Lo que ya hay**: `PoliticaRespuesta` (`respuestas/domain/politica-respuesta.ts`) decide en el orden rol →
competencia → archivado; sus errores son `SinCompetenciaRespuestaError` y `ExpedienteArchivadoError`. El
bloqueo `derivacion:<id>` lo toma `crearCompuertaExpediente(pool).adquirir(expedienteId, areaId)` y lo
comparten Derivación y Respuestas; cada consumidor declara su propio puerto y `aplicacion.ts` inyecta la
fábrica (ADR-015). La competencia por tipo de trámite (D-03) sigue **[PENDIENTE]**.

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **`PoliticaObservacion` copia de `PoliticaRespuesta`; puerto de compuerta propio de `observaciones`; la misma fábrica de Derivación inyectada; el bloqueo se toma antes de leer y de decidir** | Sigue el patrón probado; no hay imports entre módulos; el mismo bloqueo serializa observar, responder, archivar y subsanar | La política está duplicada (rol y competencia) y debe mantenerse igual a la de Respuestas |
| B | `observaciones` importa `PoliticaRespuesta` | Sin copia | Importa de un módulo par (ADR-015); `respuestas` es de otra funcionalidad |
| C | Subir la política a `shared/` | Una sola | Edita código de 005 ya entregado y mezcla reglas de dos funcionalidades que pueden divergir (D-03 puede dar competencias distintas para observar y responder) |
| D | Un bloqueo propio de `observaciones` | Independiente | No serializa contra archivar ni derivar: un expediente podría archivarse mientras se observa |

## Decisión

**Alternativa A.**

1. **Política** `PoliticaObservacion.exigirPuedeObservar(usuario, estado, { yaHayVigente })` con el orden:
   `ROL_SIN_PERMISO` → (sin atención vigente) `SOLO_CONOCIMIENTO` o `SIN_ATENCION_VIGENTE` →
   `EXPEDIENTE_ARCHIVADO` → `OBSERVACION_YA_VIGENTE`. Un área sin competencia recibe 403 aunque el expediente
   esté archivado, para no revelarle su estado (igual que Respuestas). Errores: los de `shared/errores.ts`
   que ya existen (`SinCompetenciaRespuestaError` se **generaliza** con un nombre neutro o se añade
   `SinCompetenciaObservacionError`; se decide en la implementación sin cambiar el código HTTP 403) y un
   `ObservacionYaVigenteError` nuevo (**409** `OBSERVACION_YA_VIGENTE`). El rol «Operador de Mesa de Partes»
   ni siquiera pasa la ruta: `requerirRol('USUARIO_AREA', 'DIRECCION_GENERAL')` responde 403 y registra
   `ACCESO_DENEGADO`.
2. **Puerto `CompuertaExpediente`** declarado en `observaciones/domain/` con dos operaciones:
   `adquirir(expedienteId, areaId)` (observar; igual que el de Respuestas) y `bloquear(expedienteId)`
   (subsanar: no hay área, devuelve `{ archivado }`). **Derivación** añade `bloquear` a
   `crearCompuertaExpediente` (cambio aditivo en 003: toma el mismo `pg_advisory_xact_lock` y lee la marca
   `archivada_en`); `aplicacion.ts` inyecta la misma fábrica.
3. **Sección crítica**: `RegistrarObservacionUseCase` abre la unidad de trabajo, toma el bloqueo, **lee
   después** la observación vigente y el estado, decide con la política y solo entonces escribe. Con dos
   solicitudes simultáneas, la segunda espera, ve la primera ya registrada y recibe 409 (SC-010).
4. **Defensa en profundidad**: si el bloqueo fallara, `UNIQUE (expediente_id, numero)` y el trigger de
   ADR-024 hacen fallar la segunda inserción; el repositorio la traduce a `ObservacionYaVigenteError`.
5. **Idempotencia**: `Idempotency-Key` por responsable (`UNIQUE (responsable_id, clave_idempotencia)`); repetir
   la misma solicitud devuelve la observación ya registrada sin duplicar ni reenviar el aviso.
6. **Acceso de lectura** para el área (listado, versiones): el puerto `AccesoDeArea` (copia del de Respuestas)
   cumplido por `crearConsultaAcceso(pool)`; sin derivación vigente, 403 y `ACCESO_DENEGADO` (FR-029).
7. **Fuera de la regla**: nada impide responder o archivar con una observación vigente (spec, **[PENDIENTE]** 3).
   La política de Respuestas y la de Archivo **no se tocan**.

## Consecuencias

- **Positivas**: una sola sección crítica por expediente para todos los actos; el patrón es el que ya conoce
  el equipo; D-03 se cambia en un solo sitio por acto.
- **Negativas**: la duplicación de rol y competencia obliga a una prueba que compare las dos políticas con la
  misma tabla de casos (si divergen sin querer, falla); `crearCompuertaExpediente` gana un método.
- **[PENDIENTE]** D-03: cuando el docente defina la competencia por tipo de trámite, se cambia la regla de
  competencia de observar sin tocar el resto.

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.