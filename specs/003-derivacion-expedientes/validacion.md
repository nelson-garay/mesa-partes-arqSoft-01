# Validación final de la funcionalidad 003 (T162, T163)

**Fecha**: 2026-12-09 · **Estado global**: **EN CURSO.** Están en verde las comprobaciones que se
ejecutan sin Docker (tipos, lint, formato, dependencias, unitarias y componentes) y el k6 de
SC-008 en el entorno de desarrollo. Desde el 2026-12-09 también está registrada la **corrida final
automática** de integración, contrato y E2E (en verde, en la laptop del desarrollador; ver
"Suites"). Siguen **PENDIENTES** lo manual: el recorrido de los 25 escenarios (T165), la repetición
del k6 y los datos del equipo (T166), SC-001 y SC-002 (T167) y los diagramas (T168). No se da por
validada la funcionalidad hasta cerrarlo.

> Cómo leer este documento. "Cobertura" sale de **leer el código de las pruebas** y contrastarlo
> con la spec. Desde el 2026-12-09 las pruebas de integración, contrato y E2E que se citan
> **corrieron en verde** en la corrida final automática del desarrollador (cifras en "Suites"); la
> corrida no detalla qué prueba pasó, solo que **todas** pasaron. Lo que sigue pendiente es lo
> manual. Abreviaturas: unit.
> (unitaria), int. (integración), cont. (contrato), comp. (componentes del frontend), e2e.

## Suites

| Suite | Resultado | Cuándo / quién |
|---|---|---|
| Backend: `lint` | Sin errores | 2026-12-09, local (Claude) |
| Backend: `prettier --check` | Todo con el formato del proyecto | 2026-12-09, local (Claude) |
| Backend: `typecheck` | Sin errores | 2026-12-09, local (Claude) |
| Backend: `depcruise` | Sin violaciones (264 módulos, 1096 dependencias); incluye `sin-ciclos` y `modulos-por-index` | 2026-12-09, local (Claude) |
| Backend: unitarias | **643/643** (49 archivos; 614 en la primera pasada y 29 nuevas de seguridad: CSRF y eventos sin datos personales) | 2026-12-09, local (Claude) |
| Frontend: `lint`, `prettier --check` y `typecheck` | Sin errores | 2026-12-09, local (Claude) |
| Frontend: componentes | **155/155** (13 archivos; 153 en la primera pasada y 2 nuevas del diálogo de devolución) | 2026-12-09, local (Claude) |
| E2E: `prettier --check` y `typecheck` (sin `lint`, que `e2e/` no tiene) | Sin errores | 2026-12-09, local (Claude) |
| Backend: integración (PostgreSQL, Redis y Mailpit reales) | **41 suites, 359 pruebas, todas en verde.** Un primer intento falló en `seguridad.test.ts` (clave `origen` ausente de la lista de la prueba); la lista estaba incompleta (el código no tenía ningún defecto) y se corrigió; ver más abajo | 2026-12-09, laptop del desarrollador, con Docker (Claude no la ejecutó) |
| Backend: contrato (contra `openapi.yaml`) | **9 suites, 73 pruebas, todas en verde** | 2026-12-09, laptop del desarrollador, con Docker |
| End-to-end (Playwright, 001, 002 y 003) | **44 pruebas, todas en verde.** | 2026-12-09, laptop del desarrollador, con Docker |
| Rendimiento (k6), SC-008 de la 003 | **Cumplido en el entorno de desarrollo, preliminar** (ver [resultados-rendimiento.md](resultados-rendimiento.md)). **PENDIENTE** repetir en el servidor del instituto | medido por el desarrollador; registrado el 2026-12-09 |
| Rendimiento (k6) de la 001 y la 002 con el flujo nuevo | **PENDIENTE** de repetir (T166): la 003 cambió rutas de la 002 | — |
| `npm audit` | Frontend: 0. E2E: 0. Backend: **24 moderadas** (22 solo de desarrollo; **2 de producción** en `node-pg-migrate`, ver más abajo), **0 altas**, también con `--omit=dev --audit-level=high`, el umbral de la CI | 2026-12-09, local (Claude) |
| `gitleaks` | En verde en la CI (GitHub Actions) | — |
| CI en verde con la 003 | **En verde** (GitHub Actions, commit «docs(003): resultados de la corrida automática final en validacion.md (T165)»)| — |
| Seguridad | Revisión con puntos pendientes: [checklists/seguridad.md](checklists/seguridad.md) | 2026-12-09 |

**`npm audit` del backend (corregido el 2026-12-09).** Una versión anterior de este informe decía
"2 moderadas": era incorrecto, porque se leyó el final de un informe más largo. Lo correcto:

| Alcance | Resultado | De dónde vienen |
|---|---|---|
| Todo el árbol (`npm audit`) | **24 moderadas**, 0 altas, 0 críticas | 22 son **solo de desarrollo y pruebas** (`jest` y sus paquetes, `testcontainers`, `archiver`, `babel-plugin-istanbul`, `test-exclude`) y 2 son de producción |
| Solo producción (`npm audit --omit=dev`) | **2 moderadas** (`glob` y `minimatch`), 0 altas | `node-pg-migrate@9.0.0` → `glob@13.0.7` → `minimatch@10.2.6` |

**Respuesta a "¿son solo de desarrollo?": no.** Las 22 de `jest` y `testcontainers` sí lo son, pero
las 2 de `minimatch` y `glob` están en una dependencia de **producción** (`node-pg-migrate` figura en
`dependencies` y `npm ci --omit=dev` la instala en la imagen). Aun así, el servidor HTTP no la usa:
solo la importa `src/shared/db/migraciones.ts`, que carga únicamente el comando `npm run migrar`
(`scripts/migrar.ts`). Los avisos son de denegación de servicio por patrones de globs
(GHSA-c859-jr93-m5j4 y los de `glob`), y la herramienta de migraciones solo lee los archivos de
`migrations/` que escribe el equipo, no datos de usuarios. Riesgo bajo, pero **no se puede decir que
sea solo de desarrollo**. Ninguna es de la 003 ni una dependencia nueva. El arreglo que propone
`npm` (`audit fix --force`) degrada `testcontainers` con ruptura: **no se aplicó**. Decisión
pendiente: aceptarlo hasta actualizar `node-pg-migrate`, o actualizarlo.

## Requisitos funcionales (FR) y resultados medibles (SC)

Estado: **Cubierto** (hay prueba que ejercita la regla), **Parcial** (se ejercita una parte o solo
por el diseño), **Pendiente** (depende del instituto, de otra funcionalidad o de una medición
manual). En todos los casos con prueba de integración, contrato o E2E la corrida está **sin
ejecutar** (T165).

| FR | Estado | Pruebas que lo cubren | Pendiente |
|---|---|---|---|
| FR-001 (quién deriva) | Cubierto | int. `derivar-area`: "H3-E3: quien no recibió el expediente, incluida Dirección, no deriva y queda registrado", "Dirección confirma lo que recibió y puede derivarlo a su vez"; `acceso`: "el administrador del sistema recibe 403 (QS-24)"; unit. `politica-derivacion`, `derivar-expediente.use-case` | — |
| FR-002 (área sugerida) | Cubierto | int. `derivar-ingreso`: "la preparación sugiere el área congelada y avisa que falta revisar"; unit. `preparar-derivacion.use-case`; e2e `derivacion-ingreso` | — |
| FR-003 (sin sugerencia fuera del catálogo) | Cubierto | e2e `derivacion-ingreso`: "fuera del catálogo no hay sugerencia (H1-E4)"; comp. `derivar.test.tsx` | — |
| FR-004 (datos de cada derivación) | Cubierto | int. `derivar-ingreso`: "registra todos los datos…"; `migracion` (indicaciones de 1 a 2000, finalidad, estados, coherencias); unit. `derivacion`, `dominio-base` | — |
| FR-005 (documento de la derivación) | Cubierto | int. `documento-derivacion` (solo lectura, huella, ligado a la operación, atomicidad, adjunto ajeno 409); cont. `POST /derivacion/adjuntos`; unit. `derivar-expediente.use-case` | — |
| FR-006 (inmutabilidad) | Cubierto | int. `migracion`: "la aplicación no cambia ninguna columna fuera de las de estado, ni borra", "tampoco el dueño: los disparadores lo impiden"; unit. `derivacion` (las operaciones devuelven instancias nuevas) | Comprobación manual del quickstart §3 (PENDIENTE) |
| FR-007 (destino activo y distinto) | Cubierto | int. `derivar-ingreso`: "un área desactivada no se sugiere ni se acepta", "no se deriva al área de origen"; `derivar-area`: "H3-E4 y H3-E5"; `migracion`: "el destino es distinto del origen"; `concurrencia`: "desactivar un área y derivar hacia ella" | — |
| FR-008 (no altera lo presentado) | Cubierto | int. `seguridad`: "el expediente, el administrado y los documentos quedan idénticos tras todo el ciclo" y "lo único que Derivación fija… es la marca de revisado y de derivado"; disparadores y `derivado_en` fijada una vez (`migracion`, `derivar-ingreso`) | — (en verde el 2026-12-09) |
| FR-009 (bandeja por área) | Cubierto | int. `bandeja`: "cada área ve solo lo suyo, en orden y con su etiqueta", "las consultas de la bandeja usan los índices de D7"; comp. `bandeja-area.test.tsx`; e2e `derivacion-bandeja` | — |
| FR-010 (vista por defecto: lo pendiente) | Cubierto | int. `bandeja`: "…la vista por defecto es lo pendiente", "filtros por estado, finalidad y fecha…"; `devolucion`: "FR-010: una devolución recibida de conocimiento sigue en la bandeja…" | — |
| FR-011 (confirmar la recepción) | Cubierto | int. `acceso`: "confirmar la recepción guarda quién y cuándo, con su evento"; `concurrencia`: "dos confirmaciones simultáneas"; e2e `derivacion-bandeja` (QS-9 a QS-11); unit. `recepcion-y-bandeja.use-cases` | — |
| FR-012 (Mesa de Partes: por derivar y devoluciones) | Cubierto | comp. `bandeja.test.tsx` ("Por derivar"); e2e `derivacion-ingreso`; int. `devolucion`: "H4-E3 y D6: Mesa de Partes ve la devolución…" | — |
| FR-013 (atención entra al flujo de atender) | Parcial | int. `acceso`: "abrir y descargar con una derivación vigente queda auditado con origen DERIVACION"; unit. `consulta-acceso` | "Atender y responder" es la 005; aquí solo se comprueba que atención y conocimiento se distinguen |
| FR-014 (conocimiento se registra y se muestra) | Cubierto | int. `derivar-area`: "H3-E6: derivar solo para conocimiento no cierra la derivación del área"; `voucher`; unit. `politica-derivacion` | — |
| FR-015 (conocimiento confirma) | **Pendiente (instituto)** | Se implementa el valor inicial `true`: unit. `politica-derivacion`, `consulta-acceso` | Ver [003-pendientes-instituto.md](../../docs/05-evidencias/reportes/003-pendientes-instituto.md) |
| FR-016 (conocimiento deriva) | **Pendiente (instituto)** | Valor inicial `false`: unit. `politica-derivacion`; int. `derivar-area` | Ídem |
| FR-017 (varias áreas de atención) | **Pendiente (instituto)** y **no implementado** (US5) | Solo el valor inicial `false`: unit. `politica-derivacion` (más de un destino se rechaza siempre) | Ídem; las rutas de derivación múltiple no existen todavía |
| FR-018 (derivar desde un área cierra la propia) | Cubierto | int. `derivar-area`: "H3-E1: deriva a otra área para atención en una sola operación y la propia queda DERIVADA"; `atomicidad`; `concurrencia` (3 casos) | — |
| FR-019 (devolver) | Cubierto | int. `devolucion` (H4-E3, H4-E6, "otra área no devuelve", "una derivación ya devuelta o derivada responde 409"); unit. `devolver-derivacion.use-case` | — |
| FR-020 (motivo obligatorio) | Cubierto | int. `devolucion`: "H4-E2: sin motivo, o con uno en blanco, no se acepta y no queda nada"; cont. historia 4 | — |
| FR-021 (una sola operación) | Cubierto | int. `atomicidad`: "un fallo del historial al devolver no deja cierre, derivación nueva ni operación"; `concurrencia`: "confirmar y devolver a la vez", "dos devoluciones a la vez" | — |
| FR-022 (sin límite de devoluciones) | Cubierto | int. `devolucion`: "H4-E4: no hay límite de devoluciones y el historial las conserva todas" | — |
| FR-023 (comunicación a varias áreas) | **DIFERIDO (US5)** | — | T147 a T153, conservadas sin marcar |
| FR-024 (qué es un documento de comunicación) | **DIFERIDO (US5)** y pendiente del instituto | La variable `DERIVACION_CLASES_COMUNICACION` se lee, se valida y se registra en el evento de cada derivación, pero ninguna regla la usa (ver el informe `003-tdd-seguridad-y-diferida.md`) | T147 a T153; instituto |
| FR-025 (firma digital sin cambiar el modelo) | Parcial | El puerto `solicitud-firma.port.ts` está declarado en el dominio; la derivación no guarda nada que impida añadir la firma | Se implementa en la 006; no hay prueba hasta entonces |
| FR-026 (acceso por derivación vigente) | Cubierto | int. `acceso`: "otra área no ve, no confirma ni descarga, y cada intento queda registrado"; `consulta-acceso`; `derivar-area`: "H3-E7"; `enviados-recorrido`: "FR-026: un área sin derivación vigente recibe solo su actuación"; `voucher`; e2e `derivacion-acceso` | — |
| FR-027 (recorrido) | Cubierto | int. `enviados-recorrido`: "FR-027: Mesa de Partes y las áreas vigentes ven el recorrido completo, con cada actor"; comp. `detalle-derivacion.test.tsx` | — |
| FR-028 (evento por cada actuación) | Cubierto | int. `acceso`, `derivar-ingreso`, `derivar-area`, `devolucion`, `atomicidad` (el evento y el dato van juntos o no van) | — |
| FR-029 (una observación no modifica derivaciones) | Parcial | Los disparadores impiden cualquier cambio fuera del estado (int. `migracion`: "tampoco el dueño…") | La 004 construyó la observación, que no modifica derivaciones (su prueba de integración `observar` está escrita; ver `specs/004-observacion-subsanacion/validacion.md`). La marca «observado» en las bandejas (E3, escenario D1) **no se implementó** en la 004, por eso FR-029 sigue **Parcial** y no pasa a Cumplido |
| FR-030 (exigir documentos completos) | **Pendiente (instituto)** | Con `true` el backend no arranca: unit. `shared/config-derivacion.test.ts` (en verde) | Ver pendientes del instituto |
| FR-031 (enviados) | Cubierto | int. `enviados-recorrido`: "H3-E8…", "enviados va de la más reciente a la más antigua…"; comp. `enviados.test.tsx` | — |
| FR-032 (derivar un ingreso lo marca revisado) | Cubierto | int. `derivar-ingreso`: "registra todos los datos, revisa, marca derivado y deja los dos eventos" | — |
| FR-033 (verificación periódica incluye los documentos de la derivación) | Cubierto | int. `recepcion/verificar-documentos-derivacion`, `recepcion/limpiar-temporales`; `acceso`: "un documento alterado responde 500 DOCUMENTO_ALTERADO sin entregar nada" | — |

| SC | Estado | Cómo se comprueba | Pendiente |
|---|---|---|---|
| SC-001 (30 s por derivación) | **CUMPLE** | Medición del 2026-12-09, entorno local de desarrollo. Inicio: clic en «Derivar» en «Por derivar». Fin: mensaje de confirmación. Tiempos (s): 22,12; 24,2; 26,7; 28,3; 25,5; 23,6; 25,8; 26,3; 27,4; 26,5. Mínimo 22,12; máximo 28,3; promedio 25,64; mediana 26,05. Las 10 quedaron en 30 s o menos. Limitaciones: midió el desarrollador (no un operador del instituto) en una laptop | **[PENDIENTE]** repetir con un operador real en el servidor del instituto |
| SC-002 (90 % al primer intento) | **PENDIENTE (manual)** | Prueba con personal de nivel básico (T167) | Participantes y resultados |
| SC-003 (saber dónde está y quién actuó) | Cubierto | int. `enviados-recorrido`; e2e `derivacion-acceso` | — |
| SC-004 (constancia de recepción) | Cubierto | int. `acceso`: "confirmar la recepción guarda quién y cuándo"; `migracion`: "coherencia entre el estado y las columnas de recepción y cierre" | — |
| SC-005 (evento por derivación, recepción y devolución) | Cubierto | int. `atomicidad`, `derivar-area`, `devolucion`; quickstart §3 | Consulta manual de §3 (PENDIENTE) |
| SC-006 (0 accesos indebidos) | Cubierto | int. `acceso`, `voucher`, `consulta-acceso`; e2e `derivacion-acceso` | — |
| SC-007 (0 duplicados o contradicciones) | Cubierto | int. `concurrencia` (8 casos), `derivar-ingreso`/`devolucion` (idempotencia) | — |
| SC-008 (30 usuarios, p95 ≤ 2 s, sin errores) | **Cumplido, preliminar** | k6 `perf/derivacion.k6.js`: p95 de las cuatro operaciones juntas 138 ms; 0 errores de 31 206 peticiones | **PENDIENTE** repetir en el servidor del instituto |

### Hallazgo de la corrida: `origen` en `INGRESO_REVISADO`

El primer intento de integración falló en `seguridad.test.ts` (eventos sin datos personales): el
evento `INGRESO_REVISADO` tenía la clave `origen` y la lista de claves permitidas de la prueba para
esa acción estaba vacía. **Conclusión: la lista estaba incompleta; el código no tenía ningún defecto.**
`origen` vale siempre `'DERIVACION'` (fijo en `marcar-revisado.use-case.ts`) y `revisadoEn` es una
fecha ISO; ninguno lleva datos del administrado. La lista también omitía `documentoId` y
`operacionId` de `ACCESO_DENEGADO`. Se corrigió la prueba y la corrida final quedó en verde. Detalle
en [003-tdd-pulido.md](../../docs/05-evidencias/reportes/003-tdd-pulido.md).

## Los 25 escenarios del quickstart (T163)

La columna "Comprobación manual" recoge el recorrido que hizo el desarrollador el 2026-12-09 (T165).
Los escenarios 20 y la segunda mitad del 21 están DIFERIDOS (historia 5). Las pruebas automáticas citadas **corrieron en verde el 2026-12-09**; falta solo lo manual.

| # | Escenario | Cobertura | Prueba automática | Comprobación manual |
|---|---|---|---|---|
| 1 | Bandeja de Recepción "Por derivar" | Completa | comp. `bandeja.test.tsx`; e2e `derivacion-ingreso` | **OK 2026-12-09** |
| 2 | Preselección del área y aviso de revisado | Completa | int. `derivar-ingreso`: "la preparación sugiere el área congelada…"; e2e `derivacion-ingreso` | **OK 2026-12-09** |
| 3 | Derivar E1 y sus eventos (cronometrar) | Completa | int. `derivar-ingreso`: "registra todos los datos, revisa, marca derivado y deja los dos eventos"; e2e `derivacion-ingreso` | **OK 2026-12-09**. Evidencia en `historial.evento` (consulta SQL de solo lectura): `INGRESO_REVISADO` + `EXPEDIENTE_DERIVADO` con `operador.mp`. Cronometraje: ver SC-001 |
| 4 | Fuera del catálogo: sin sugerencia | Completa | e2e `derivacion-ingreso`: "fuera del catálogo…(H1-E4)"; comp. `derivar.test.tsx` | **OK 2026-12-09** |
| 5 | Cambiar el área sugerida | Completa | int. `derivar-ingreso` (se guarda `areaSugeridaId` y `areaDestinoId`); unit. `derivar-expediente.use-case` | **OK 2026-12-09**. Evidencia en `historial.evento` (consulta SQL de solo lectura): `areaSugeridaId` distinto de `areaDestinoId` |
| 6 | Sin indicaciones o sin finalidad: 400 | Completa | cont. `POST …/derivaciones`: "400, 403, 409 y 428"; int. `migracion`: "indicaciones de 1 a 2000…"; comp. `derivar.test.tsx` | **OK 2026-12-09** |
| 7 | Doble derivación: 409 `EXPEDIENTE_YA_DERIVADO` | Completa | int. `concurrencia`: "dos operadores a la vez sobre el mismo ingreso"; `derivar-ingreso`: "después ya no se puede derivar como ingreso" | **OK 2026-12-09** |
| 8 | "Área sin personal": aviso y deja derivar | Parcial | comp. `derivar.test.tsx` (aviso); int. `concurrencia` y `derivar-ingreso` (el área activa se acepta). La regla es una **propuesta** pendiente del instituto | **OK 2026-12-09** |
| 9 | Bandeja de Secretaría: etiqueta y exclusión de otra área | Completa | int. `bandeja`; e2e `derivacion-bandeja` (QS-9 a QS-11 y "otra área no lo ve") | **OK 2026-12-09** |
| 10 | Abrir y descargar: eventos con `origen: DERIVACION` | Completa | int. `acceso`: "abrir y descargar con una derivación vigente queda auditado…" | **OK 2026-12-09**. Evidencia en `historial.evento` (consulta SQL de solo lectura): `EXPEDIENTE_CONSULTADO` y `DOCUMENTO_DESCARGADO` con `origen: DERIVACION`, actor `secretaria.uno` |
| 11 | Confirmar la recepción y la carrera de dos personas | Completa | int. `acceso`; `concurrencia`: "dos confirmaciones simultáneas"; e2e `derivacion-bandeja` | **OK 2026-12-09** |
| 12 | Derivar desde el área a Dirección en una operación | Completa | int. `derivar-area`: "H3-E1…"; `atomicidad`; `concurrencia` | **OK 2026-12-09** |
| 13 | Quien derivó pierde los documentos; "Enviados" | Completa | int. `derivar-area`: "H3-E7…"; `enviados-recorrido`: "H3-E8…"; e2e `derivacion-acceso`: "un área que ya derivó recibe 403 y ve solo el registro de su actuación (QS-13)" | **OK 2026-12-09** |
| 14 | Dirección no deriva lo que no recibió | Completa | int. `derivar-area`: "H3-E3…" | Cubierto por tests de integración (acceso forzado a la API); **sin prueba manual** |
| 15 | Confirmar y devolver con motivo; el área anterior recupera el acceso | Completa | int. `devolucion`: "H4-E6…"; e2e `derivacion-devolucion` (QS-15 a QS-19) | **OK 2026-12-09** |
| 16 | Devolver sin motivo: 400 | Completa | int. `devolucion`: "H4-E2…" | **OK 2026-12-09** |
| 17 | Devoluciones sin límite | Completa | int. `devolucion`: "H4-E4…" | **OK 2026-12-09** |
| 18 | Devolver sin confirmar; Mesa de Partes confirma, descarga y vuelve a derivar | Completa | int. `devolucion`: "H4-E3 y D6…"; unit. `devolver-derivacion.use-case`; e2e `derivacion-devolucion` | **OK 2026-12-09** |
| 19 | Mesa de Partes no devuelve: 409 `MESA_PARTES_NO_DEVUELVE` | Completa | int. `devolucion`: "D10: Mesa de Partes no devuelve…"; e2e `derivacion-devolucion` | **OK 2026-12-09** |
| 20 | Derivar un oficio a tres áreas con un PDF | **DIFERIDO (US5): quitado del quickstart como disponible** | — | **PENDIENTE** hasta implementar T147 a T153 |
| 21 | Varios destinos: 409 `DERIVACION_MULTIPLE_NO_PERMITIDA` / `ATENCION_YA_VIGENTE` | **Parcial (la segunda mitad está DIFERIDA con la historia 5)** | La primera mitad (varios destinos en un expediente que no admite derivación múltiple) ya responde 409 `DERIVACION_MULTIPLE_NO_PERMITIDA`, **porque hoy cualquier operación con más de un destino se rechaza**: unit. `politica-derivacion`: "más de un destino se rechaza siempre" y `derivar-expediente.use-case`: "varios destinos todavía no se admiten" (en verde). La segunda mitad (dos destinos para atención en un oficio, `ATENCION_YA_VIGENTE`, y el cambio con `DERIVACION_ATENCION_SIMULTANEA=true`) no se puede ejercer sin la historia 5 | Primera mitad: cubierta por tests de integración (acceso forzado a la API), **sin prueba manual**. Segunda mitad: **DIFERIDA** (historia 5) |
| 22 | Mesa de Partes sobre un expediente derivado: sin descarga | Completa | e2e `derivacion-acceso`: "tras derivar ve datos y lista, y no puede descargar (QS-22)"; int. de la 002 afectada (`recepcion/bandeja-virtual`) | **OK 2026-12-09** |
| 23 | Desactivar un área con y sin derivaciones | Parcial | int. `concurrencia`: "desactivar un área y derivar hacia ella…", "desactivar el área de origen y devolver hacia ella…"; `devolucion`: "D16: no se devuelve a un área desactivada"; `administracion/areas`. El alcance de D16 (qué impide desactivar) está pendiente del instituto | **OK 2026-12-09 solo el caso (a)** (`AREA_EN_USO`: 2 usuarios, 1 tipo, 3 derivaciones pendientes). Casos (b) y (c): cubiertos por tests de integración, **sin prueba manual** |
| 24 | Administrador: 403 + `ACCESO_DENEGADO` | Completa | int. `acceso`: "el administrador del sistema recibe 403 en las rutas del área (FR-001, QS-24)" | **OK 2026-12-09** |
| 25 | Voucher solo para atención | Completa | int. `voucher` (3 pruebas); k6 con la etiqueta `esperado:403` (1349 respuestas 403 esperadas, sin contar como error) | **OK 2026-12-09** |

### Escenarios sin cobertura

- **20, y la segunda mitad del 21**: la historia 5 (derivación múltiple, T147 a T153) está **sin implementar** y es
  recortable (nota de las tareas). Se anota aquí como pide T163. No hay prueba ni código.
  Dependen además de FR-017 y FR-024, pendientes del instituto.

## Regresión de la 002 (quickstart §4)

Los 23 escenarios de la guía de la 002 se repiten sin cambios, con dos salvedades: el 14
(descargar desde la bandeja) vale solo para expedientes **no derivados**; con uno derivado se
aplica el escenario 22 de esta guía; el 15 sigue valiendo.

| Aspecto | Resultado |
|---|---|
| Pruebas de la 002 afectadas por la 003 (`bandeja-virtual`, `registro-presencial`, contrato de la 002 con sus cambios) | Existen y se adaptaron en las historias anteriores. En verde en la corrida de integración y contrato del 2026-12-09 |
| Verificación periódica con los documentos de la derivación (FR-033) | int. `recepcion/verificar-documentos-derivacion`; en verde el 2026-12-09 |
| Unitarias de la 002 | Dentro de las 614 unitarias del backend: en verde |
| Frontend de la 002 | Dentro de las 153 pruebas de componentes: en verde |
| Recorrido manual de los 23 escenarios de la 002 | **PENDIENTE** (no consta en la validación manual del 2026-12-09) |

## Lo que queda pendiente de esta validación

- [x] **T165** Parte automática y recorrido manual hechos y registrados (2026-12-09).
- [ ] **T166** k6 de la 003 y de la 002 en el servidor del instituto, y hardware del equipo.
- [ ] **T167** SC-001 (10 derivaciones cronometradas) y SC-002 (prueba con personal básico).
- [ ] Decisión sobre el arreglo de `npm audit` del backend (2 moderadas de producción en `node-pg-migrate`; 22 más de desarrollo).
- [ ] Implementar la historia 5 o dejarla fuera con aprobación (escenarios 20 y 21, FR-023, FR-024).

## Hallazgos de la validación manual (para el final)

Observados en el recorrido manual del 2026-12-09. **No están resueltos**: se anotan para decidir al
final.

- a. La primera derivación del operador no mostró mensaje de confirmación (las siguientes sí).
- b. El recorrido muestra códigos internos de rol (`operador_mesa_partes`, `usuario_area`).
- c. El detalle de Recepción no indica la clase de cada documento (voucher) ni una línea de voucher
  recibido.
- d. Registro presencial: los dos botones de archivo tienen texto distinto.
- e. Si el mismo archivo se sube como documento y como voucher, se descarta uno sin avisar (000004).
- f. El aviso de área sin personal no dice la consecuencia (la spec propone «nadie podrá confirmar la
  recepción»).
- g. En Enviados el motivo de una devolución aparece sin rótulo.
- h. **[PROPUESTA]** Recorrido: valorar la opción C (textos reservados; se ve el camino, pero motivo
  e indicaciones solo donde el área participó) y una presentación resumida. Requiere enmendar la
  spec antes del código y validar con el instituto.
- i. **[PENDIENTE 005]** La consulta del ciudadano debe mostrar solo el área actual y el estado, sin
  motivos ni indicaciones internas.
- j. FR-016: criterio del proyecto: un área que recibe por conocimiento no deriva (hoy solo puede
  devolver); validar con el instituto. FR-015 sigue **[PENDIENTE]**.
