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
| 5 | Pruebas unitarias e integración | 89 unitarias, 73 de integración (PostgreSQL y pg-boss reales), 14 de contrato (OpenAPI 3.1) y 13 de frontend en verde, ejecutadas en la CI | [`backend/tests/`](../../backend/tests/) · [`img/evidencias/12-ci-cd/`](../../img/evidencias/12-ci-cd/) | 🔄 |
| 6 | Pruebas E2E | 7 pruebas Playwright por HTTPS: fallo genérico, acceso sin sesión, cambio obligatorio y cierre, bloqueo tras 5 intentos, y detección de una alteración del historial con alerta al administrador | [`e2e/`](../../e2e/) · [`img/evidencias/12-ci-cd/`](../../img/evidencias/12-ci-cd/) | 🔄 |
| 7 | UI/UX | Inicio de sesión con mensaje genérico, cambio obligatorio de contraseña con guía de reglas, página de inicio, verificación de integridad y alerta al administrador | [`img/evidencias/07-ui-ux/`](../../img/evidencias/07-ui-ux/) | 🔄 |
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
| 2026-12-02 | 7 | Inicio de sesión fallido: mensaje genérico (FR-006) | ![Login](../../img/evidencias/07-ui-ux/001-fase3-login-error.png) |
| 2026-12-02 | 7 | Cambio obligatorio de contraseña: rechazo por término del instituto (FR-032, FR-033) | ![Cambio](../../img/evidencias/07-ui-ux/001-fase3-cambio-contrasena.png) |
| 2026-12-02 | 7 | Página de inicio con usuario, rol y área vigentes | ![Inicio](../../img/evidencias/07-ui-ux/001-fase3-inicio.png) |
| 2026-12-02 | 4, 5 | Historial de la sesión: intentos fallidos (incluido un usuario inexistente), inicio exitoso, cambio de contraseña sin exponerla y cierre | ![Historial](../../img/evidencias/04-sdd/001-fase3-historial-sesion.png) |
| 2026-12-02 | 12 | **Incidente:** la CI #4 falló de forma intermitente en "20 escrituras simultáneas" (error 57P01: conexión inactiva del pool cortada por PostgreSQL sin manejador de errores) | ![CI fallida](../../img/evidencias/12-ci-cd/001-incidente-57p01-ci-fallida.png) ![Log](../../img/evidencias/12-ci-cd/001-incidente-57p01-log.png) |
| 2026-12-02 | 5, 6, 12 | CI #5 en verde · fase 3 (US1, MVP): unitarias, integración, contrato y 4 E2E | ![CI #5](../../img/evidencias/12-ci-cd/001-fase3-ci.png) |
| 2026-12-02 | 12 | **Incidente corregido:** manejador de errores del pool (el backend ya no se cae si PostgreSQL corta conexiones), prueba que reproduce el corte y suite estable en 5 corridas; CI en verde | ![CI corregida](../../img/evidencias/12-ci-cd/001-incidente-57p01-ci-corregida.png) |
| 2026-12-02 | 4 | Verificación de integridad a pedido: CORRECTA (9 eventos) | ![Correcta](../../img/evidencias/04-sdd/001-fase4-verificacion-correcta.png) |
| 2026-12-02 | 4 | **Ataque simulado:** evento 2 modificado como superusuario, con el disparador de protección desactivado; la verificación lo detecta (ALTERADA a partir del evento N.º 2) | ![Alterada](../../img/evidencias/04-sdd/001-fase4-verificacion-alterada.png) |
| 2026-12-02 | 7 | Alerta de alteración al iniciar sesión, visible para todo administrador hasta marcarla como revisada | ![Alerta](../../img/evidencias/07-ui-ux/001-fase4-alerta.png) |
| 2026-12-02 | 4 | Registro del incidente en el historial (verificación, alteración detectada, alerta revisada por nelson, verificación correcta) y tarea diaria programada (0 2 * * *, America/Lima) | ![Registro](../../img/evidencias/04-sdd/001-fase4-registro-incidente.png) |
| 2026-12-02 | 5, 6, 12 | CI en verde · fase 4 (US2): 196 pruebas, incluidas 7 E2E | ![CI fase 4](../../img/evidencias/12-ci-cd/001-fase4-ci.png) |