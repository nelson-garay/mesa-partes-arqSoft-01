# Validación final (T133)

**Fecha**: 2026-12-02. Ejecución local completa sobre el sistema levantado con Docker Compose
y una base nueva. La CI de GitHub Actions corre los mismos pasos en cada push (ver la última
sección).

## Suites

| Suite | Resultado |
|---|---|
| Backend: tipos, lint, Prettier y dependency-cruiser | Sin errores ni violaciones (122 módulos) |
| Backend: unitarias | **185/185** |
| Backend: integración (PostgreSQL 18 y Redis 8 reales) | **114/114** (13 archivos) |
| Backend: contrato (contra `contracts/openapi.yaml`) | **37/37** |
| Frontend: tipos, lint, Prettier, componentes y build | **42/42**; build correcto |
| End-to-end (Playwright, por Caddy con HTTPS) | **18/18**: las **cinco** pruebas (sesión, alerta de integridad, usuarios, áreas y catálogo), con captura y video de cada prueba |
| Rendimiento (k6) | Las dos pruebas cumplen SC-007 ([resultados-rendimiento.md](resultados-rendimiento.md)) |
| Seguridad | Todos los puntos aprobados ([checklists/seguridad.md](checklists/seguridad.md)) |

## Los 15 escenarios del quickstart

Cada escenario manual de la [guía de validación](quickstart.md) lo ejecuta, de punta a punta, al
menos una prueba automática.

| # | Escenario | Dónde se comprueba |
|---|---|---|
| 1 | El administrador inicial debe cambiar la contraseña; otras rutas dan 403 `CAMBIO_CONTRASENA_REQUERIDO` | E2E `inicio-sesion.spec.ts`; integración `sesion.test.ts` |
| 2 | Contraseña de 14 caracteres y bloqueada: rechazos `MUY_CORTA` y `BLOQUEADA` | E2E `inicio-sesion.spec.ts` (mínimo); unitaria `politica-contrasena.test.ts`; componentes `sesion.test.tsx` |
| 3 | Frase válida con espacios y tildes; `CONTRASENA_CAMBIADA` sin la contraseña | Integración `sesion.test.ts`; E2E `inicio-sesion.spec.ts` |
| 4 | "Mesa de Partes" y "mesa de partes ": 409 por duplicado | E2E `gestion-areas.spec.ts`; integración `areas.test.ts` |
| 5 | Crear `operador1`: 201 y cambio de contraseña pendiente | E2E `gestion-usuarios.spec.ts`; integración `usuarios.test.ts` |
| 6 | El operador abre `/administracion/usuarios`: 403 y `ACCESO_DENEGADO` | E2E `gestion-usuarios.spec.ts`; integración `usuarios.test.ts` |
| 7 | 5 fallos: mismo mensaje, bloqueo de 15 min, `INICIO_SESION_FALLIDO` × 5 y `CUENTA_BLOQUEADA` | E2E `inicio-sesion.spec.ts`; integración `sesion.test.ts` |
| 8 | Desactivar al operador con la sesión abierta: 401 en su siguiente petición | E2E `gestion-usuarios.spec.ts` (dos navegadores); integración `usuarios.test.ts` |
| 9 | Desactivar un área en uso: 409 con las cantidades, sin nombres; listado filtrado registrado | E2E `gestion-areas.spec.ts`; integración `areas.test.ts` y `catalogo.test.ts` |
| 10 | Tipo gratuito sin requisitos; cambio de costo; `vigenteEn=<antes>` devuelve la versión 1 | E2E `tipos-tramite.spec.ts`; integración `catalogo.test.ts` |
| 11 | Desactivar el tipo: ya no aparece en `/tipos-tramite/ofrecibles` | E2E `tipos-tramite.spec.ts`; integración `catalogo.test.ts` y `cache-catalogo.test.ts` |
| 12 | El mismo usuario en dos pestañas: la segunda da 412 `REGISTRO_MODIFICADO` | Integración `usuarios.test.ts`; contrato `usuarios.contract.test.ts`; componentes `usuarios.test.tsx` |
| 13 | Desactivar al único administrador: 409 | Integración `usuarios.test.ts` (incluida la carrera entre dos administradores) |
| 14 | Verificación a pedido: 202 y luego CORRECTA | E2E `alerta-integridad.spec.ts`; además, CORRECTA con 18 845 eventos tras la prueba de carga |
| 15 | Alteración por fuera: ALTERADA con la secuencia afectada y alerta al administrador | E2E `alerta-integridad.spec.ts`; integración `verificacion.test.ts` y `alertas.test.ts` |

## CI

[.github/workflows/ci.yml](../../.github/workflows/ci.yml) ejecuta las suites anteriores, las
cinco pruebas end-to-end y gitleaks en cada push. Publica como artefactos:

- `evidencia-e2e-capturas-y-videos` y `evidencia-e2e-informe-html`, 30 días, aunque todo pase;
- con el disparo manual (`workflow_dispatch`), también `evidencia-k6`, con los resúmenes de k6.

Esta validación se hizo en local con los mismos pasos. La ejecución en GitHub Actions ocurre al
hacer push de estos cambios.
