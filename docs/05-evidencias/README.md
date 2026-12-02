# Evidencias del proyecto

Índice de las evidencias que respaldan cada criterio de evaluación del Sistema de Gestión Documentaria – Mesa de Partes. Las capturas se guardan en `img/evidencias/<número-criterio>/` y los reportes en texto en `docs/05-evidencias/reportes/`. Lo que ya existe en el repositorio (documentos, especificaciones, código) se enlaza, no se copia.

**Estados:** ✅ evidenciado · 🔄 en curso · ⏳ pendiente

## Índice por criterio

| # | Criterio | Evidencia | Ubicación | Estado |
|---|---|---|---|---|
| 1 | Problema y requerimientos | Visión y objetivos, actores, historias de usuario, requisitos funcionales, atributos de calidad y restricciones | [`docs/01-analisis-de-sistema/`](../01-analisis-de-sistema/) | ✅ |
| 2 | Análisis y diseño | Drivers, decisiones arquitectónicas (ADR), escenarios de calidad; diseño interno de módulos, patrones y principios SOLID | [`docs/01-analisis-de-sistema/`](../01-analisis-de-sistema/) · [`docs/03-diseño-de-software/`](../03-diseño-de-software/) | ✅ |
| 3 | Arquitectura de alto y bajo nivel | Estilo, enfoque, arquitectura inicial y componentes; modelo C4 niveles 1 a 4 | [`docs/02-arquitectura-software/`](../02-arquitectura-software/) · [`docs/04-modelo-c4/`](../04-modelo-c4/) | ✅ |
| 4 | Desarrollo basado en SDD | Constitución v1.1.0; spec 001 clarificada, plan, tareas y 3 pasadas de análisis | [`constitution.md`](../../.specify/memory/constitution.md) · [`specs/001-base-administracion/`](../../specs/001-base-administracion/) · [`reportes/`](reportes/) | 🔄 |
| 5 | Pruebas unitarias e integración | 37 unitarias y 45 de integración (PostgreSQL real) en verde, ejecutadas en la CI | [`backend/tests/`](../../backend/tests/) · [`img/evidencias/12-ci-cd/`](../../img/evidencias/12-ci-cd/) | 🔄 |
| 6 | Pruebas E2E | — | — | ⏳ |
| 7 | UI/UX | — | — | ⏳ |
| 8 | Escalabilidad del frontend y backend | Diseño: monolito modular (ADR-001), contenedores (ADR-007), nivel 2 del C4. Los 5 servicios en contenedores, sanos; solo Caddy expone puertos | [`07-decisiones-arquitectonicas.md`](../01-analisis-de-sistema/07-decisiones-arquitectonicas.md) · [`Nivel2`](../04-modelo-c4/Nivel2-DiagramadeContenedores.md) · [`img/evidencias/08-escalabilidad/`](../../img/evidencias/08-escalabilidad/) | 🔄 |
| 9 | Escalabilidad de la base de datos | — | — | ⏳ |
| 10 | Dominio o subdominio DNS y CDN | Diseño: ADR-006 (CDN) y Caddy con HTTPS automático | [`07-decisiones-arquitectonicas.md`](../01-analisis-de-sistema/07-decisiones-arquitectonicas.md) | 🔄 |
| 11 | Caché | Diseño: ADR-006 y patrón Decorator | [`patrones-de-diseño.md`](../03-diseño-de-software/patrones-de-diseño.md) | 🔄 |
| 12 | CI/CD | Pipeline de GitHub Actions en verde (CI #1) | [`img/evidencias/12-ci-cd/`](../../img/evidencias/12-ci-cd/) | 🔄 |
| 13 | Pruebas de carga con k6 | — | — | ⏳ |
| 14 | Código y base de datos en GitHub | Repositorio con ramas por funcionalidad; migraciones de base de datos | Repositorio `mesa-partes-arqSoft-01` | 🔄 |
| 15 | Informe final | — | — | ⏳ |
| 16 | Presentación y dominio del tema | — | — | ⏳ |

## Registro cronológico

| Fecha | Criterio | Evidencia | Archivo |
|---|---|---|---|
| 2026-12-01 | 4 | `/speckit-analyze` pasada 1: 2 críticas, 22 hallazgos | [`001-analyze-pasada-1.md`](reportes/001-analyze-pasada-1.md) |
| 2026-12-01 | 4 | `/speckit-analyze` pasada 2: 1 crítica, 11 hallazgos | [`001-analyze-pasada-2.md`](reportes/001-analyze-pasada-2.md) |
| 2026-12-01 | 4 | `/speckit-analyze` pasada 3: 0 críticas, listo para implementar | [`001-analyze-pasada-3.md`](reportes/001-analyze-pasada-3.md) |
| 2026-12-02 | 12 | CI #1 en verde · fase 1 de la spec 001 (esqueleto) · 1 min 42 s | ![CI #1](../../img/evidencias/12-ci-cd/001-fase1-ci.png) |
| 2026-12-02 | 8 | `docker compose ps`: 5 servicios *healthy*; solo Caddy publica los puertos 80 y 443 | ![Servicios](../../img/evidencias/08-escalabilidad/001-fase2-servicios.png) |
| 2026-12-02 | 4, 14 | Historial encadenado: primeros eventos AREA_CREADA y USUARIO_CREADO del actor SISTEMA | ![Historial](../../img/evidencias/04-sdd/001-fase2-historial.png) |
| 2026-12-02 | 5, 12 | CI #2 en verde · fase 2 de la spec 001 · 82 pruebas (37 unitarias, 45 de integración) | ![CI #2](../../img/evidencias/12-ci-cd/001-fase2-ci.png) |