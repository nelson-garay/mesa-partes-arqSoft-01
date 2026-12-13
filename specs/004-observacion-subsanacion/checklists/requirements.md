# Lista de calidad de la especificación: Observación y subsanación de expedientes (004-lite)

**Propósito**: validar que la especificación esté completa antes de planificar
**Creada**: 2026-12-13
**Funcionalidad**: [spec.md](../spec.md)

## Calidad del contenido

- [x] Sin detalles de implementación (lenguajes, marcos, API). La mención de la migración 013 está en
  *Dependencias* porque la pidió expresamente el responsable ([DECISIÓN]).
- [x] Centrada en el valor para el administrado y el instituto
- [x] Escrita para interesados no técnicos
- [x] Todas las secciones obligatorias completas

## Completitud de los requisitos

- [x] No quedan marcas [NEEDS CLARIFICATION] (0 de 3 permitidas; lo no confirmado va como [PENDIENTE] con valor inicial)
- [x] Los requisitos son comprobables y sin ambigüedad
- [x] Los criterios de éxito son medibles
- [x] Los criterios de éxito no dependen de la tecnología
- [x] Los escenarios de aceptación están definidos (5 historias, 33 escenarios)
- [x] Los casos límite están identificados (los 7 pedidos y otros 4)
- [x] El alcance está acotado (sección *Fuera de alcance*)
- [x] Se identifican dependencias y supuestos

## Preparación de la funcionalidad

- [x] Todos los requisitos funcionales (FR-001 a FR-038) tienen escenario o criterio que los respalda
- [x] Las historias cubren los flujos principales: observar, avisar, subsanar, ver en el área, reporte
- [x] La funcionalidad cumple los resultados de SC-001 a SC-012
- [x] No se filtran detalles de implementación en la especificación

## Trazabilidad con las fuentes

- [x] Constitución, líneas 29, 43, 44 y 87 → FR-003, FR-019, FR-022, FR-031
- [x] FR-029 y FR-030 de la 003 → FR-003, FR-007, historia 1 escenario 8
- [x] Spec 005 (líneas 117, 228 y 272) → Fuera de alcance, casos límite
- [x] ADR-018 (línea 86) y spec 007 (línea 293) → FR-008, FR-016, FR-037, historia 5
- [x] C4 nivel 3 (módulo Observaciones) → Dependencias

## Notas

- Siete [PENDIENTE] para el docente, con valor inicial cada uno; ninguno bloquea la planificación.
- Pendiente del plan, no de la spec: confirmar que la 013 sigue libre y qué pruebas existentes
  (la que rechaza el filtro `OBSERVADO`) se conservan tal cual.
