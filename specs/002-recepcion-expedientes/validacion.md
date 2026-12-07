# Validación final de la funcionalidad 002 (T115, T116, T121)

**Fecha**: 2026-12-07 · **Estado global**: **EN CURSO.** Lo verificable sin levantar el sistema está
comprobado y se indica abajo; lo que exige el sistema levantado con Docker, la CI de este último
cambio o personas externas figura como **PENDIENTE**, con el motivo. No se da por validada la
funcionalidad hasta cerrar esos puntos.

## Suites

| Suite | Resultado | Cuándo |
|---|---|---|
| Backend: tipos, lint y `dependency-cruiser` | Sin errores ni violaciones (216 módulos) | 2026-12-07, local |
| Backend: unitarias | **367/367** (31 archivos) | 2026-12-07, local |
| Frontend: tipos, lint y componentes | **95/95** (8 archivos) | 2026-12-07, local |
| Backend: integración (PostgreSQL, Redis y Mailpit reales) | **251/251** (27 archivos) | última corrida completa de la fase 5, con Docker |
| Backend: contrato (contra `openapi.yaml`) | **55/55** (8 archivos) | ídem |
| End-to-end (002 y 001) | **36** pruebas; tras corregir los operadores duplicados y el límite de inicio de sesión de las pruebas (ver evidencias), la corrida completa está **PENDIENTE** de repetirse | — |
| Rendimiento (k6) | SC-008 cumplido en el entorno de desarrollo (p95 194,19 ms y 820,27 ms, 0 % de errores); SC-007 cumplido (870 cargos, p95 11,17 s); **PENDIENTE** de repetir en el servidor del instituto ([resultados-rendimiento.md](resultados-rendimiento.md)) | 2026-12-07 |
| Seguridad | Revisión hecha con puntos pendientes ([checklists/seguridad.md](checklists/seguridad.md)) | 2026-12-07 |
| `gitleaks` y `npm audit` | `npm audit --omit=dev --audit-level=high`: 0 altas (backend: 2 moderadas transitivas, ver seguridad); `gitleaks`: **PENDIENTE** en el primer push de la fase 6 | 2026-12-07 |
| CI en verde | **PENDIENTE**: la fase 6 todavía no se ha subido | — |

## Los 23 escenarios del quickstart (T115)

El **recorrido manual** de la [guía](quickstart.md) con el sistema levantado con
`docker-compose.pruebas.yml` está **PENDIENTE** (no se ejecuta Docker en la máquina de desarrollo
para esta fase). Mientras tanto, esta tabla indica la **prueba automática** que ejercita cada
escenario y qué parte del recorrido manual falta.

| # | Escenario | Evidencia automática | Recorrido manual |
|---|---|---|---|
| 1 | Catálogo público sin el área destino | Integración `portal-publico.test.ts`; componentes `portal.test.tsx` | Pendiente |
| 2 | Presentar un trámite gratuito: cargo, clave y correo con el PDF | E2E `presentacion-virtual.spec.ts` (H1-E1); integración `portal-publico.test.ts` | Pendiente |
| 3 | Código incorrecto: motivo e intentos, datos conservados | Integración `portal-publico.test.ts`; componentes `portal.test.tsx` | Pendiente |
| 4 | Archivos rechazados con su motivo (ejecutable, PDF con JavaScript, ZIP, 11 MB) | Unitaria `validador-documento.test.ts`; integración `portal-publico.test.ts`; E2E `presentacion-virtual.spec.ts` y `limites-proxy.spec.ts` (413) | Pendiente |
| 5 | Trámite con costo sin voucher | E2E `presentacion-virtual.spec.ts`; integración y componentes | Pendiente |
| 6 | Fuera del catálogo (Denuncia y Oficio con entidad) | E2E `presentacion-virtual.spec.ts`; integración `portal-publico.test.ts` | Pendiente |
| 7 | Doble envío: un solo expediente | Integración `registrar-expediente.test.ts` (también en paralelo) y `portal-publico.test.ts` | Pendiente |
| 8 | Costo congelado en el expediente | Integración `registrar-expediente.test.ts` ("condiciones congeladas") | Pendiente |
| 9 | Correo caído: el envío se reintenta y termina ENVIADO | Integración `envio-correo.test.ts` | Pendiente |
| 10 | Registro presencial sin correo, en 60 s o menos | E2E `registro-presencial.spec.ts` (con el cronómetro); integración `registro-presencial.test.ts` | Pendiente (ver 2.1) |
| 11 | Presencial con costo y sin voucher: "Recibido sin voucher" | E2E `registro-presencial.spec.ts` (H2-E3); integración | Pendiente |
| 12 | Oficio fuera del catálogo con entidad | E2E `registro-presencial.spec.ts` (H2-E2) | Pendiente |
| 13 | Reimpresión sin clave, con leyenda y `CARGO_REIMPRESO` | Integración `registro-presencial.test.ts` (extrae el texto del PDF); E2E | Pendiente |
| 14 | Bandeja: orden, descarga y marcar revisado | E2E `bandeja-virtual.spec.ts`; integración `bandeja-virtual.test.ts` | Pendiente |
| 15 | No hay acciones de rechazo, devolución ni eliminación | Componentes `bandeja.test.tsx` | Pendiente |
| 16 | Otro rol: 403 y `ACCESO_DENEGADO` | E2E de ambas specs; integración | Pendiente |
| 17 | Destinatario rechazado: FALLIDO y reenvío sin clave | Integración `envio-correo.test.ts` y `bandeja-virtual.test.ts`; componentes `bandeja.test.tsx` | Pendiente |
| 18 | Cuarto código por correo en una hora: 429 | Integración `limites-publicos.test.ts` | Pendiente |
| 19 | Clave SMTP errónea: sigue PENDIENTE y alerta | Integración `envio-correo.test.ts`; componentes `bandeja.test.tsx` | Pendiente |
| 20 | Sesión de operador abierta: el portal sigue siendo anónimo | Integración `rutas-publicas-sin-sesion.test.ts` | Pendiente |
| 21 | Caracteres fuera de WinAnsi en el cargo | Unitaria `win-ansi.test.ts` y `cargo-pdf.test.ts` | Pendiente |
| 22 | Aviso de finalidad con su marca; cambiar el texto y reconstruir | E2E `aviso-datos.spec.ts` (ambas pantallas); integración `portal-publico.test.ts` | Pendiente: cambiar el texto y reconstruir |
| 23 | Mailpit detenido al pedir un código | Sin prueba automática | **Pendiente: solo manual** |

### 2.1 Registro presencial cronometrado (SC-002)

La E2E mide un registro de punta a punta (sin contar la subida del archivo) con el límite de 60 s.
Los **10 registros seguidos** de la guía los hace una persona, con el sistema levantado:

| Registro | Tipo (catálogo / fuera del catálogo) | Con correo | Tiempo (s) |
|---|---|---|---|
| 1 a 10 | PENDIENTE | PENDIENTE | PENDIENTE |

Criterio: los 10 tiempos de 60 s o menos.

## Comprobaciones en la base, en el disco y en el historial (§3 de la guía)

**PENDIENTES** con el sistema levantado (consultas SQL y `npm run verificar-documentos`). Las
reglas que comprueban (clave solo como Argon2id, sin contenido cifrado en un envío terminado,
documentos de solo lectura y con su huella, huérfanos que no se borran, eventos de la
funcionalidad) las cubren las pruebas de integración indicadas en la
[revisión de seguridad](checklists/seguridad.md).

## Desviación del TDD

T083, T084 y T094–T096 se escribieron después del código. Se comprobaron rompiendo 19 reglas;
una reveló un hueco (la leyenda de la reimpresión), ya cerrado. Detalle en
[`002-desviacion-tdd-y-mutaciones.md`](../../docs/05-evidencias/reportes/002-desviacion-tdd-y-mutaciones.md).

## T121 · Prueba de usabilidad de SC-001 (manual)

**Fecha: PENDIENTE con el instituto**, que debe convocar a los participantes. No se ha hecho.

**Criterio (SC-001)**: el 90 % o más de las personas presenta un trámite gratuito con un documento
**sin ayuda** en 10 minutos o menos, sin contar la espera del correo de verificación, y lo logra
al primer intento.

**Guion**

1. Reunir de 5 a 8 personas que no hayan usado el sistema (administrados reales o parecidos).
2. Darles solo esta consigna: "Presente una solicitud de *Constancia gratuita* con este documento."
   No explicar la pantalla ni responder dudas sobre ella.
3. Entregar un PDF de ejemplo y un correo al que tengan acceso.
4. Cronometrar desde que abren `/tramites` hasta que ven el cargo en pantalla; **descontar** la
   espera del correo con el código.
5. Anotar si lo logró **al primer intento** (sin reiniciar ni pedir ayuda) y los puntos donde se
   detuvo.

| Participante | Tiempo (min) sin la espera del correo | Primer intento (sí/no) | Dónde se detuvo |
|---|---|---|---|
| 1 a 8 | PENDIENTE | PENDIENTE | PENDIENTE |

**Resultado**: PENDIENTE. Mientras no se haga, SC-001 figura como **no validado**.

## Pendiente de la persona responsable

- Ejecutar el recorrido de la guía y la prueba de usabilidad; subir la fase 6 y confirmar la CI.
