# Validación final de la funcionalidad 002 (T115, T116, T121)

**Fecha**: 2026-12-08 · **Estado global**: **EN CURSO.** La validación automática (T116) está en
verde en la CI. El recorrido manual, las comprobaciones con el sistema levantado y lo que depende
del instituto figuran como **PENDIENTE**, con el motivo. No se da por validada la funcionalidad
hasta cerrar esos puntos.

## Suites

| Suite | Resultado | Cuándo |
|---|---|---|
| Backend: tipos, lint y `dependency-cruiser` | Sin errores ni violaciones (216 módulos) | 2026-12-07, local; en verde en la CI |
| Backend: unitarias | **367/367** (31 archivos) | 2026-12-07, local; en verde en la CI |
| Frontend: tipos, lint y componentes | **95/95** (8 archivos) | 2026-12-07, local; en verde en la CI |
| Backend: integración (PostgreSQL, Redis y Mailpit reales) | **251/251** (27 archivos) | última corrida completa de la fase 5, con Docker; en verde en la CI |
| Backend: contrato (contra `openapi.yaml`) | **55/55** (8 archivos) | ídem |
| End-to-end (002 y 001) | **36** pruebas en verde, ya corregidos los operadores duplicados y el límite de inicio de sesión de las pruebas (ver evidencias) | CI |
| Rendimiento (k6) | SC-008 cumplido en el entorno de desarrollo (p95 194,19 ms y 820,27 ms, 0 % de errores); SC-007 cumplido (870 cargos, p95 11,17 s); **PENDIENTE** de repetir en el servidor del instituto ([resultados-rendimiento.md](resultados-rendimiento.md)) | 2026-12-07 |
| Seguridad | Revisión hecha con puntos pendientes ([checklists/seguridad.md](checklists/seguridad.md)) | 2026-12-07 |
| `gitleaks` y `npm audit` | `gitleaks`: en verde. `npm audit --omit=dev --audit-level=high`: 0 altas; backend: 2 moderadas en `node-pg-migrate` → `glob` → `minimatch` (herramienta de migraciones, no del servidor en ejecución), riesgo aceptado ([seguridad](checklists/seguridad.md)) | `gitleaks`: CI; `npm audit`: 2026-12-07 |
| CI en verde | Sí, tras el commit de la fase 6 y los posteriores | 2026-12-08 |

## Los 23 escenarios del quickstart (T115)

El recorrido manual de la [guía](quickstart.md) está **incompleto**. La tabla indica la **prueba
automática** que cubre cada escenario (completa o parcialmente) y el estado de su comprobación a
mano. La cobertura sale de leer el código de las pruebas; el resultado de cada suite está en
"Suites". Abreviaturas: e2e, int. (integración), unit.
(unitaria) y comp. (componentes del frontend).

| # | Escenario | Cobertura | Prueba automática | Comprobación manual |
|---|---|---|---|---|
| 1 | Catálogo público | Parcial | int. `portal-publico.test.ts`: "el catálogo público no expone el área destino (FR-002)" | **verificación manual pendiente**: que excluya los tipos no ofrecibles |
| 2 | Trámite gratuito: cargo, clave y correo | Completa | e2e `presentacion-virtual.spec.ts`: "trámite gratuito: cargo en pantalla con clave y correo con el cargo en PDF (H1-E1)" | No recorrido a mano |
| 3 | Código incorrecto y pedir otro | Parcial | comp. `portal.test.tsx`: "un código incorrecto muestra el motivo y los intentos, y conserva los datos y los archivos" | **verificación manual pendiente**: pedir otro código y conservar los archivos ya subidos |
| 4 | Archivos rechazados | Completa | unit. `validador-documento.test.ts`: grupo "rechazados"; e2e `limites-proxy.spec.ts`: "12 MB a /publico/adjuntos reciben 413 de Caddy, sin problem+json" | No recorrido a mano |
| 5 | Con costo sin voucher | Completa | e2e `presentacion-virtual.spec.ts`: "trámite con costo: el voucher es obligatorio (H1-E2)" | No recorrido a mano |
| 6 | Fuera del catálogo (Denuncia y Oficio) | Parcial | int. `portal-publico.test.ts`: "\"Otro documento\" con clase DENUNCIA" y "\"Otro documento\" OFICIO por una entidad: razón social y RUC juntos; con uno solo, 400" | **verificación manual pendiente**: que los dos aparezcan en la bandeja |
| 7 | Doble envío | Completa | int. `portal-publico.test.ts`: "idempotencia: el segundo envío con la misma clave es 200, el mismo expediente y sin clave" | No recorrido a mano |
| 8 | Costo congelado | Parcial | int. `registrar-expediente.test.ts`: "condiciones congeladas por id y por copia (FR-018) y clave solo como Argon2id" | **verificación manual pendiente**: cambiar el costo desde la administración y abrir el detalle |
| 9 | Correo caído al presentar | Parcial | int. `envio-correo.test.ts`: "con el correo caído reintenta y, al volver, termina ENVIADO; un evento por intento" | **verificación manual pendiente**: presentar un trámite con el correo caído |
| 10 | Presencial sin correo | Completa | e2e `registro-presencial.spec.ts`: "sin correo y con un PDF escaneado: cargo con clave en 60 s o menos, sin contar la subida (H2-E1, SC-002)" | Cronometrado (ver 2.1); impresión e historial no anotados |
| 11 | Presencial con costo sin voucher | Completa | e2e `registro-presencial.spec.ts`: "con costo y sin voucher: se recibe y queda \"Recibido sin voucher\"; impresión y reimpresión sin clave (H2-E3, H2-E4)" | No recorrido a mano |
| 12 | Oficio con entidad en ventanilla | Completa | e2e `registro-presencial.spec.ts`: "un oficio fuera del catálogo con razón social y RUC (H2-E2)" | No recorrido a mano |
| 13 | Reimpresión del cargo | Completa | int. `registro-presencial.test.ts`: "la reimpresión sale sin clave, con la leyenda y la misma fecha y hora, y registra CARGO_REIMPRESO (FR-017)" | No recorrido a mano |
| 14 | Bandeja virtual | Completa | e2e `bandeja-virtual.spec.ts`: "el operador ve los trámites virtuales del más antiguo al más reciente" y "abre uno, descarga su documento sin cambios y lo marca como revisado" | No recorrido a mano |
| 15 | Sin rechazo, devolución ni borrado | Completa | int. `bandeja-virtual.test.ts`: "no hay rechazo, devolución, borrado ni modificación: 404 o 405" | No recorrido a mano |
| 16 | Otro rol: 403 | Completa | int. `registro-presencial.test.ts`: "otro rol → 403 y ACCESO_DENEGADO en el historial (H2-E6)" | No recorrido a mano |
| 17 | Destinatario rechazado y reenvío | Completa | int. `bandeja-virtual.test.ts`: "reenviar crea un envío nuevo SIN la clave y registra NOTIFICACION_REENVIO_SOLICITADO" | No recorrido a mano |
| 18 | Cuarto código en una hora | Completa | int. `limites-publicos.test.ts`: "el cuarto código del mismo correo en una hora es 429, aunque cambie la IP" | No recorrido a mano |
| 19 | Clave SMTP errónea | Completa | int. `envio-correo.test.ts`: "clave SMTP errónea → sigue PENDIENTE, reintenta y alerta (causa CONFIGURACION)" | No recorrido a mano |
| 20 | Operador con sesión usa el portal | Completa | int. `rutas-publicas-sin-sesion.test.ts`: "con la cookie válida de un operador, el portal sigue siendo anónimo" | No recorrido a mano |
| 21 | Caracteres fuera de WinAnsi | Parcial | unit. `win-ansi.test.ts`: "\"Łódź Ğüneş 中文 😀 Ñandú\" → \"Lódz Günes ?? ? Ñandú\"" | Verificado completo: "Łukasz Ğüneş" se guardó intacto, el registro no falló y el PDF del cargo muestra "Lukasz Günes"; en un registro aparte con un emoji en el asunto, el PDF muestra "?" en su lugar |
| 22 | Aviso de finalidad | Parcial | e2e `aviso-datos.spec.ts`: "el aviso se ve antes de los datos, con su marca y el texto del archivo de configuración" | **verificación manual pendiente**: cambiar el texto y reconstruir el backend |
| 23 | Correo caído al pedir el código | Parcial | comp. `portal.test.tsx`: "después de pedir el código siempre avisa qué hacer si no llega" | **verificación manual pendiente**: que la petición responda igual con Mailpit detenido |

### 2.1 Registro presencial cronometrado (SC-002)

Medición manual del desarrollador (2026-12-08): operador sembrado de pruebas (`perf.op.*`),
cronómetro de teléfono, PDF ya listo y datos distintos en cada registro. El tiempo va desde el
formulario vacío hasta ver el cargo. Se hizo en el entorno de desarrollo del desarrollador (laptop
con Docker Desktop y Mailpit), no en el servidor del instituto.

| Registro | Tipo (catálogo / fuera del catálogo) | Con correo | Tiempo (s) |
|---|---|---|---|
| 1 | Catálogo | Sí | 41 |
| 2 | Catálogo | Sí | 36 |
| 3 | Fuera del catálogo | No | 37 |
| 4 | Fuera del catálogo | Sí | 43 |
| 5 | Catálogo | No | 30 |
| 6 | Fuera del catálogo | Sí | 45 |
| 7 | Fuera del catálogo | No | 40 |
| 8 | Catálogo | Sí | 38 |
| 9 | Catálogo | Sí | 34 |
| 10 | Fuera del catálogo | No | 43 |

**Resultado**: promedio 38,7 s, mediana 39 s, mínimo 30 s, máximo 45 s. **Cumple SC-002** (los 10
tiempos son de 60 s o menos). Hay 5 registros fuera del catálogo y 4 sin correo.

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

- Completar el recorrido de la guía: escenarios sin recorrer, verificaciones manuales pendientes
  (1, 3, 6, 8, 9, 22 y 23), sección 3 y capturas de las E2E.
- Hacer la prueba de usabilidad (T121), cuando el instituto fije la fecha.
