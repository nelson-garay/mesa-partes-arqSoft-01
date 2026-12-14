# Validación de la 005 — respuesta, consulta y archivo

## Línea base (T001)

Medida el 2026-12-11 sobre la rama `005-respuesta-consulta-archivo`, **antes de cambiar código**
(solo había documentos de la 005).

### Ejecutado en la máquina de desarrollo

| Comprobación (en `backend/`) | Resultado |
|------------------------------|-----------|
| `npm run test:unit` | 49 suites, **643 pruebas** en verde |
| `npm run typecheck` | sin errores |
| `npm test` en `frontend/` | 13 suites, **155 pruebas** en verde; `typecheck` sin errores |
| `npm run lint` | sin errores |
| `npx prettier --check .` | sin diferencias |
| `npm run depcruise` | 264 módulos, 1096 dependencias, sin violaciones |

### Con Docker

Las cifras de integración, contrato y E2E de 001 a 003 están en «Resultados manuales de la fase 0»,
junto a la comparación con esta línea base.

## Verificación de la fase 0 (T012)

### Ejecutado en la máquina de desarrollo (2026-12-11)

| Comprobación (en `backend/`) | Resultado |
|------------------------------|-----------|
| `npm run test:unit` | 52 suites, **685 pruebas** en verde (+42 sobre la línea base: acciones 005, configuración 005 y reglas de arquitectura) |
| `npm run typecheck`, `npm run lint`, `npx prettier --check .` | sin errores |
| `npm run depcruise` | 268 módulos, 1112 dependencias, sin violaciones (las cuatro reglas nuevas activas) |

### Resultados manuales de la fase 0 (con Docker)

Comparados con la línea base de unitarias (backend 643, frontend 155; la fase 0 deja el backend en 685).

| Comprobación | Comando | Resultado |
|--------------|---------|-----------|
| Migración 010 (`migraciones-respuestas`) | `cd backend && npm run test:integration -- tests/integration/migraciones-respuestas.test.ts` | **pasa** |
| Integración 001–003 + fase 0 | `cd backend && npm run test:integration` (con el stack de compose detenido) | **42 suites, 371 pruebas, 371 pasan, 0 fallan** |
| Contrato 001–003 | `cd backend && npm run test:contract` | **73 pruebas, 73 pasan** |
| Arranque con base limpia y `GET /api/v1/salud` | `docker compose -f docker-compose.pruebas.yml down -v && docker compose -f docker-compose.pruebas.yml up -d --build` | **OK** |
| E2E 001–003 | `cd e2e && npm test` (base limpia) | **44 pruebas, 44 pasan** |

Notas:

- El total de integración **ya incluye** las pruebas añadidas en la fase 0 (`migraciones-respuestas`),
  por lo que no es idéntico a la línea base de 003.
- En una corrida anterior `reintentos-pgboss` falló una vez por inestabilidad de tiempos y pasó en las
  dos corridas siguientes (esperas medidas: 1,51 / 3,53 / 7,10 / 12,20 s y 1,50 / 2,54 / 8,70 / 10,67 s).

## Verificación de la fase 1 (T037)

### Ejecutado en la máquina de desarrollo (2026-12-11)

| Comprobación | Resultado |
|--------------|-----------|
| Backend: `npm run test:unit` | 56 suites, **728 pruebas** en verde |
| Backend: `typecheck`, `lint`, `prettier --check`, `depcruise` | sin errores ni violaciones (296 módulos, 1216 dependencias) |
| Frontend: `npm test` | 15 suites, **164 pruebas** en verde (+9 sobre las 155 de la línea base) |
| Frontend: `typecheck`, `lint` | sin errores |
| E2E (`e2e/`): `tsc --noEmit` | sin errores (solo compilación; no se ejecutó) |

### Resultados manuales de la fase 1 (con Docker)

| Comprobación | Comando | Resultado |
|--------------|---------|-----------|
| Integración de respuestas y `verificar-documentos-fuentes` (T015, T016, T017) | incluidas en la regresión completa; sin corrida aparte registrada | incluidas en la regresión |
| Contrato de respuestas (T018) | incluido en la regresión completa | incluido en la regresión |
| Regresión de integración 001–003 y 005 | `cd backend && npm run test:integration` (stack de compose detenido) | **45 suites, 386 pruebas, 386 pasan, 0 fallan** |
| Contrato completo | `cd backend && npm run test:contract` | **10 suites, 81 pruebas, 81 pasan, 0 fallan** |
| E2E (T019 y regresión) | `cd e2e && npm test` (base limpia) | **45 pruebas, 45 pasan** (una más que en la fase 0, por la prueba de la fase 1) |

Nota: `archivado` estaba fijo en `false` en la compuerta; T091A (fase 3) lo reemplazó por el valor real (marca `archivada_en` leída dentro del bloqueo).

## Verificación de la fase 2 (T072)

### Ejecutado en la máquina de desarrollo (2026-12-12)

| Comprobación | Resultado |
|--------------|-----------|
| Backend: `npm run test:unit` | 62 suites, **807 pruebas** en verde (+79 sobre las 728 de la fase 1) |
| Backend: `typecheck`, `lint`, `prettier --check`, `depcruise` | sin errores ni violaciones (331 módulos, 1304 dependencias) |
| Frontend: `npm test` | 16 suites, **171 pruebas** en verde (+7 sobre las 164 de la fase 1) |
| Frontend: `typecheck`, `lint` | sin errores |
| `backend/openapi/openapi.yaml` | se interpreta (51 rutas) y no le falta ningún `$ref` |

### Ejecutado con Docker (resultados reales)

| Comprobación | Resultado |
|--------------|-----------|
| Integración, carpeta `tests/integration/consulta` | 6 suites, 32 pruebas, **32 pasan** |
| · `descarga-respuesta.test.ts` | 4 de 4 |
| · `consulta-lista-blanca.contract.test.ts` (contrato) | 3 de 3 |
| Regresión completa de integración | 52 suites, 425 pruebas, **425 pasan, 0 fallan** |
| Contrato completo | 13 suites, 92 pruebas, **92 pasan, 0 fallan** |
| E2E (base limpia) | 50 pruebas, **50 pasan** (cinco más que en la fase 1, por la consulta) |

**Fallos iniciales, defectos de las pruebas (no del código).** En la primera corrida fallaron dos pruebas:

- `descarga-respuesta.test.ts`: `EPERM` al alterar el documento. El almacén deja los documentos en solo
  lectura (002, D2) y la prueba escribía sin cambiar permisos. Se corrigió en `descarga-respuesta.test.ts`
  (`chmod` del archivo y su carpeta antes de alterarlo, como en las pruebas de integridad de 002).
- `consulta-lista-blanca.contract.test.ts`: 500 al registrar el expediente de prueba con correo. Registrar
  un ingreso con correo encola el aviso y Notificaciones exige pg-boss; el escenario arrancaba sin él. Se
  corrigió en `tests/integration/consulta/soporte.ts` (`{ tareas: true }`).

### Pendiente

| Tarea | Pendiente | Resultado |
|-------|-----------|-----------|
| T072 | Recorrer a mano la QS «Fase 2» y la prueba de SC-003 con una persona de nivel básico; van en la sesión final de usabilidad | _por registrar_ |

Notas:

- `limites-proxy.spec.ts` (consulta tras Caddy) agota el límite por origen de la máquina (20 fallos por
  hora): para repetir la corrida E2E hace falta la base limpia (`down -v`).
- `tiempo-respuesta.test.ts` (T045) es estadística. **Se rediseñó el 2026-12-14**: ver «Deudas y limitaciones
  conocidas» al final de este documento (el consejo anterior de «repetir antes de tocar el código» ya no aplica tal cual).
- Desde la fase 3 (migración 012, T095) el seguimiento muestra «Archivado»: `crearSeguimientoPublico` lee
  `derivacion.archivo_expediente`.

## Verificación de la fase 3 (T099 a T101)

### Ejecutado en la máquina de desarrollo (2026-12-12; sin Docker ni k6)

| Comprobación | Resultado |
|--------------|-----------|
| Backend: `eslint`, `prettier --check`, `tsc --noEmit`, `depcruise` | sin errores; 339 módulos, 0 violaciones |
| Backend: `npm run test:unit` | 65 suites, 846 pruebas, **846 pasan** |
| Frontend: `eslint`, `prettier --check`, `tsc --noEmit`, `npm test` | sin errores; 17 suites, 182 pruebas, **182 pasan** (11 nuevas en `tests/archivar.test.tsx`) |
| E2E: `tsc --noEmit` | sin errores |
| OpenAPI (`backend/openapi/openapi.yaml`) | se analiza (54 rutas), sin `$ref` rotas |

Las pruebas unitarias nuevas (T074, T075 y los casos de uso) se vieron fallar antes del código.

### Regresión completa corrida por la persona responsable (2026-12-12)

| Comprobación | Resultado |
|--------------|-----------|
| Integración (`npm run test:integration`) | 60 suites, 491 pruebas, **491 pasan, 0 fallan** (incluye `bandeja.test.ts` ajustado, `archivar-expediente`, `concurrencia-archivo`, `archivados`, `compuerta-expediente-archivado`, `bandeja-enviados-archivo`, `por-derivar-archivado`, `desactivar-area-archivo` y `migraciones-archivo`) |
| Contrato (`npm run test:contract`) | 14 suites, 101 pruebas, **101 pasan, 0 fallan** (incluye `archivo.contract`) |
| E2E `archivo.spec.ts` (tras la corrección del botón «Archivar») | 3 de 3 pasan |
| E2E, corrida completa (`cd e2e && npm test`, base limpia, con la corrección del botón «Archivar») | 53 pruebas, **53 pasan, 0 fallan** (tres más que en la fase 2, por `archivo.spec.ts`; incluye `archivo.spec`, `consulta`, `limites-proxy` y `alerta-integridad`) |

### Pendiente

| Tarea | Comando exacto | Resultado |
|-------|----------------|-----------|
| T073, T076, T077, T078, T081 a T084, T091A (integración, y con ellas T085) | `cd backend && npm run test:integration -- tests/integration/migraciones-archivo.test.ts tests/integration/derivacion tests/integration/administracion/desactivar-area-archivo.test.ts tests/integration/recepcion/por-derivar-archivado.test.ts` (stack de compose detenido) | **pasan** (ver la regresión completa arriba) |
| T079 (contrato) | `cd backend && npm run test:contract -- tests/contract/archivo.contract.test.ts` | **pasa** (ver la regresión completa arriba) |
| T080 (E2E) | `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml down -v && docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build`; luego `cd e2e && npm test` | **3 de 3 pasan** (`archivo.spec.ts`, base limpia, 2026-12-12); falta la corrida completa de `npm test` |
| T099 regresión completa | `cd backend && npm run test:unit && npm run test:integration && npm run test:contract` (stack detenido) y los E2E con base limpia; comparar con la línea base de T001 | **cerrada**: unitarias (846; base 643), integración (491), contrato (101) y E2E (53) en verde, comparadas con la línea base de T001 y con la fase 0: **sin regresiones en 001 a 003** |
| T100 rendimiento | volver a correr `perf/derivacion.k6.js` y comparar con `specs/003-derivacion-expedientes/resultados-rendimiento.md` | **ejecutada**: umbrales en ✓; ver «Resultado de T100» abajo |
| T101 | recorrer a mano la QS «Fase 3» y SC-009 | _por registrar_ |

### Resultado de T100 (k6, `perf/derivacion.k6.js`, 2026-12-12)

Medido por la persona responsable: 30 usuarios concurrentes, 5 min, precarga de 6000 expedientes y 11000
derivaciones; 6872 iteraciones.

| Medida | Resultado | Umbral |
|--------|-----------|--------|
| Umbrales de k6 | los 6 en ✓ | — |
| Checks | 100 % (22720 de 22720) | — |
| p95 de `sc008:si` | **390,04 ms** | ≤ 2000 ms |
| `http_req_failed` | 0,00 % (0 de 21551 peticiones) | — |
| `esperado_409` | 37 | conteo informativo |
| `esperado_403_voucher` | 1169 | conteo informativo |

p95 por operación:

| Operación | p95 |
|-----------|-----|
| Bandeja | 452,15 ms |
| Derivación | 104,56 ms |
| Devolución | 233,32 ms |
| Recepción | 246,27 ms |

Comparación con la 003: la referencia de `specs/003-derivacion-expedientes/resultados-rendimiento.md` tenía p95
entre 69 y 175 ms. Los valores de ahora son más altos, pero todos quedan muy por debajo del umbral de SC-008
(2000 ms), que se cumple con holgura. No se midió qué causa la diferencia, así que no se le atribuye ninguna;
tampoco se sabe si las condiciones de carga (volumen de precarga, máquina) son idénticas a las de la 003.

La bandeja es la operación más lenta (p95 452,15 ms). Mejora opcional y no bloqueante: correr un `EXPLAIN` sobre
la consulta de la bandeja con el índice recreado por la migración 012 (`derivacion_bandeja_vigente`) y revisar
si el plan es el esperado.

### Notas

- La prueba de `EXPLAIN` (T082) siembra 20 000 derivaciones y fuerza `enable_seqscan=off` solo dentro de su transacción.
- `expediente_por_derivar` se conservó sin cambios (la prueba de 002 revisa su predicado); el filtro `archivado_en IS NULL` va en la consulta.

### Cambio justificado a una prueba de 003

- `backend/tests/integration/derivacion/bandeja.test.ts`, caso «las consultas de la bandeja usan los índices de D7»:
  la migración 012 recreó `derivacion_bandeja_vigente` con `AND archivada_en IS NULL` en su predicado, y la
  consulta de la prueba no traía ese filtro, así que Postgres no podía usar el índice parcial y elegía
  `derivacion_bandeja`. No es una regresión de rendimiento: las consultas reales de la bandeja, de enviados y
  del conteo de pendientes sí incluyen el filtro. Se ajustó la consulta del primer `plan()` (se agregó
  `AND archivada_en IS NULL`) y se añadió la aserción de que sin el filtro el plan no usa el índice parcial.
  La regla «001 a 003 solo se amplían» se respeta en lo sustancial: no se relajó ninguna comprobación, y el
  cambio lo exige la migración 012 (aprobado por la persona responsable). Sin cambios en migraciones.
- [MANUAL] `cd backend && npm run test:integration -- tests/integration/derivacion/bandeja.test.ts` (stack
  detenido) — _por registrar_.

### Fallo encontrado y corregido en el E2E de archivo (T080)

- Primera corrida: `archivo.spec.ts:26` no encontraba el botón «Archivar» tras confirmar la recepción. Causa: defecto del
  frontend, no de la prueba. `DetalleDerivacion.tsx` pedía la preparación del archivo una sola vez, con la derivación aún
  pendiente de recepción, y no volvía a pedirla al confirmar. Se hizo depender el efecto del estado de la derivación y se
  añadió la prueba de componente del paso pendiente → recibida (vista fallar antes de la corrección).
- Las 3 pruebas de `alerta-integridad.spec.ts` no se ejecutaron porque su proyecto (`historial-alterado`) depende de
  `general`, y Playwright omite los proyectos dependientes si falla algo en el principal.
- Segunda corrida de `archivo.spec.ts`: **3 pasan, 0 fallan**.

## Verificación de la fase 4 (T102 a T116)

Fase de cierre. Lo hecho aquí es de **documentos y de escenarios escritos**: no se ejecutó ninguna prueba,
ni lint, ni Docker, ni k6 (el desarrollador corría k6 en la misma máquina). Las filas «por registrar» las
llena la persona responsable con el resultado real.

### Escrito en esta fase (sin ejecutar)

| Tarea | Entregable | Estado |
|-------|------------|--------|
| T102 | `e2e/flujo-completo-005.spec.ts` (responder → consultar → archivar → consultar) | escrita; **corrida por la persona responsable: 54 de 54** (ver «Resultados manuales de la fase 4») |
| T103 | `perf/consulta.k6.js` (30 consultas a la vez: 70 % aciertos, 30 % código inexistente) | escrita y **ejecutada en T106** (T103 `[X]`) |
| T104 | `perf/respuestas.k6.js` (10 operadores, 15 usuarios de área y 5 de Dirección) | escrita y **ejecutada en T106** (T104 `[X]`) |
| T105 | `perf/precargar-respuestas.sql` (respuestas y archivados sobre los expedientes de la precarga de 003) | escrita y **ejecutada** (T105 `[X]`): «400 respuestas y 200 archivados». `sembrar-usuarios-perf.ts` no se modificó (ver «Desviación de T105») |
| T112, T113, T116 | `docs/03-diseño-de-software/diseño-interno-de-modulos.md` (sección 7), `docs/04-modelo-c4/Nivel4-DiagramadeCodigo.md` (sección 3.1) y `docs/02-arquitectura-software/componentes-arquitectonicos.md` | **cerradas**, con lo implementado (ver «Documentación») |
| T114 | `README.md`, sección «Respuesta, consulta de seguimiento y archivo» | cerrada |

### Documentación (T112, T113, T116, T115)

- Describen lo **realmente implementado**: módulos `respuestas` y `consulta`, el archivo dentro de `derivacion`,
  los puertos, los contadores en PostgreSQL (ADR-017), el estado calculado y «Archivado».
- **No hay conformidad del voucher** (historia 2, migración 013): se dice así en los tres documentos; sigue
  pendiente (Principio III).
- **Diagramas SVG (T117, opcional): no regenerados.** `img/clases-modulo-respuestas.drawio.svg`,
  `img/secuencia-consultar-seguimiento.drawio.svg` y `img/componentes-arquitectonicos.drawio.svg` no cambiaron;
  los documentos lo advierten y llevan las clases y los flujos en tablas. Se anota aquí como pide `plan.md`.

### Resultados manuales de la fase 4

| Tarea | Comando exacto | Resultado |
|-------|----------------|-----------|
| T102 (E2E del flujo completo) | `cd e2e && npm test` (base nueva) | **54 de 54 pasan en 2,2 min** (los 53 de la fase 3 más `flujo-completo-005.spec.ts`) |
| T105 (precarga) | Con el sistema levantado con `perf/.env.k6`, tras `sembrar-perf` y `perf/precargar-derivacion.sql`: `docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 < perf/precargar-respuestas.sql`; revisar el aviso final («N respuestas y M archivados») | _por registrar_ |
| T106 (k6) | `k6 run perf/consulta.k6.js` y `k6 run perf/respuestas.k6.js` | **ejecutada**: umbrales en ✓ y p95 muy por debajo de 2000 ms; cifras en «Resultado de T106» |
| T110 (contrato) | `cd backend && npm run test:contract` (el `openapi.yaml` contiene las 9 rutas nuevas; la conformidad no tiene rutas) | **14 suites, 101 pruebas, 101 pasan**; igual que la fase 3: la fase 4 no añadió pruebas de contrato |

### Comprobaciones estáticas y unitarias de T115 (ejecutadas el 2026-12-12; T115 sigue `[ ]` hasta el CI)

| Comprobación | Resultado |
|--------------|-----------|
| `prettier --write` sobre `e2e/flujo-completo-005.spec.ts`, `perf/consulta.k6.js` y `perf/respuestas.k6.js` | sin cambios (ya estaban formateados) |
| `prettier --check` de esos tres archivos y de `backend/` y `frontend/` completos | sin diferencias |
| `prettier --check README.md` | **sigue fallando**, igual que en `HEAD`: la tabla de «Derivación interna de expedientes» (de la 003) usa columnas sin alinear. No se reformateó; la sección nueva de la 005 no es la causa |
| `docs/` y `specs/` | `.prettierignore` los excluye; no se les aplicó prettier |
| Backend: `eslint`, `tsc --noEmit`, `depcruise` | sin errores; 339 módulos, 1353 dependencias, 0 violaciones |
| Backend: `npm run test:unit` | 65 suites, **846 pruebas, 846 pasan** |
| Frontend: `eslint`, `tsc --noEmit` | sin errores |
| Frontend: `npm test` | 17 suites, **183 pruebas, 183 pasan** (182 en el registro de la fase 3) |

Faltan para cerrar T115: el CI en verde y la revisión de que el diff no lleve secretos.

### Resultado de T106 (k6, 2026-12-12)

Medido por la persona responsable, 30 usuarios concurrentes durante 5 minutos por escenario. Detalle y notas en
[resultados-rendimiento.md](resultados-rendimiento.md).

| Escenario | Iteraciones · peticiones | Umbrales | Checks | p95 (umbral ≤ 2000 ms) | `http_req_failed` | Esperadas |
|-----------|--------------------------|----------|--------|------------------------|-------------------|-----------|
| `consulta.k6.js` | 7456 · 7519 | 4 en ✓ | 100 % (12743 de 12743) | consulta 381,99 ms; aciertos 388,13 ms; fallos 374,41 ms | 0,00 % (0 de 7519) | `esperado_401` = 2232 |
| `respuestas.k6.js` | 7474 · 20050 | 5 en ✓ | 100 % (20050 de 20050) | respuesta 243,04 ms; archivo 120,14 ms; archivados 44,89 ms; `sc011:si` 46,87 ms | 0,00 % (0 de 20050) | `esperado_409` = 18 |

- `consulta.k6.js` **no mide el bloqueo por origen (429) ni por código** (`perf/.env.k6` eleva
  `CONSULTA_ORIGEN_INTENTOS`; los fallos usan códigos inexistentes distintos).
- Observación sin causa atribuida: `min=0s` en la operación «archivados» de `respuestas.k6.js`.
- Los dos escenarios se corrieron por separado; SC-011 habla de 30 usuarios del personal y 30 consultas a la vez,
  y esa mezcla simultánea no se midió.
- La precarga de volumen (T105) dio «400 respuestas y 200 archivados». **El equipo (procesador y RAM) sigue sin registrarse.**

### SC-001: cronometraje de 10 respuestas (T107)

Meta: 2 minutos o menos cada una, con el sistema real y personas distintas. Procedimiento: cada persona abre la
derivación recibida, escribe el texto, adjunta un PDF y confirma; se mide desde abrir «Responder» hasta ver
«Se registró la respuesta».

| N.º | Persona (rol) | Tiempo | ≤ 2 min | Observaciones |
|-----|---------------|--------|---------|---------------|
| 1 a 10 | _por registrar_ | _por registrar_ | _por registrar_ | _por registrar_ |

### Usabilidad, SC-002 y SC-003 (T108)

| Comprobación | Participantes | Resultado | Meta |
|--------------|---------------|-----------|------|
| Personal responde y archiva al primer intento, sin ayuda | _por registrar_ | _por registrar_ | 90 % o más |
| Administrado encuentra estado y área actual | _por registrar_ | _por registrar_ | 30 s o menos |
| Administrado descarga la respuesta al primer intento | _por registrar_ | _por registrar_ | 90 % o más |

(La conformidad del voucher no se prueba: no está implementada.)

### SC-004 y SC-008 (T109)

| Comprobación | Procedimiento | Resultado |
|--------------|---------------|-----------|
| Aviso encolado en la misma operación y recibido en 15 min o menos (Mailpit) | responder un expediente con correo y medir hasta ver el correo en Mailpit | _por registrar_ |
| Un fallo del correo afecta a 0 respuestas (SMTP caído) | detener el SMTP, responder, comprobar que la respuesta se registró y el aviso reintenta | _por registrar_ |
| Todo con registro en el historial o en la auditoría (SC-008), salvo los bloqueados posteriores | revisar el historial tras el flujo del E2E | _por registrar_ |

### Criterios de éxito SC-001 a SC-011 (T111)

«Automática» es la evidencia ya registrada en las fases anteriores (suites en verde); no se repitió en la fase 4.

| Criterio | Evidencia automática | Evidencia manual | Estado |
|----------|----------------------|------------------|--------|
| SC-001 (responder en 2 min) | E2E de respuesta (T019) | T107 | manual **por registrar** |
| SC-002 (primer intento) | — | T108 | manual **por registrar**; la parte de conformidad no aplica |
| SC-003 (30 s y descarga) | E2E de consulta (T051) | T108 | manual **por registrar** |
| SC-004 (aviso) | integración `aviso-respuesta`, `auditoria-consulta` | T109 | manual **por registrar** |
| SC-005 (clave incorrecta, indistinguible, bloqueo antes de 25) | integración `consultar-seguimiento`, `tiempo-respuesta`, `contadores-intentos`, `origen-proxy`; contrato `consulta-lista-blanca` | — | **cubierto por las suites en verde** (fase 2) |
| SC-006 (bloqueo y recuperación) | integración `contadores-intentos`, E2E de consulta | — | **cubierto por las suites en verde** (fase 2) |
| SC-007 (lista blanca) | contrato `consulta-lista-blanca` | — | **cubierto por las suites en verde** (fase 2) |
| SC-008 (todo con registro) | integración `auditoria-consulta`, pruebas de historial de cada caso de uso | T109 | automática en verde; manual **por registrar** |
| SC-009 (0 acciones sobre archivados) | integración `compuerta-expediente-archivado`, `archivar-expediente`; E2E `archivo` | T101 | automática en verde; T101 **por registrar** |
| SC-010 (concurrencia) | integración `concurrencia-archivo` | — | **cubierto por las suites en verde** (fase 3) |
| SC-011 (30 + 30 a la vez, 95 % en 2 s) | k6 de 003 re-ejecutado (T100): p95 de `sc008:si` 390,04 ms | T106: consulta p95 381,99 ms; `sc011:si` p95 46,87 ms (30 usuarios, 5 min por escenario, corridos por separado) | **cumple en cada escenario** (ver la nota de «Resultado de T106») |

### Recortado o no ejecutado

- **Historia 2, conformidad del voucher (fase 5, migración 013): no implementada.** Es la fase recortable de
  `plan.md`. El requisito sigue pendiente (Principio III); `RESPUESTA_EXIGE_CONFORMIDAD` solo admite `false`.
- **T117, diagramas SVG: no regenerados** (opcional).
- Sin ejecutar en esta fase y a cargo de la persona responsable: T101, T107 a
  T109 y la corrida final de T115.

### Desviación de T105

`backend/scripts/sembrar-usuarios-perf.ts` **no se modificó**, aunque la tarea lo nombra. Motivo: los usuarios y
las áreas que ya siembra (30 operadores, 15 usuarios de área y 5 de Dirección con el área de atención) bastan para
los dos k6 de la 005, que crean sus expedientes por la API en `setup()`. Lo que faltaba era volumen de respuestas
y de archivados, y se resolvió con SQL, como en la 003 (`perf/precargar-derivacion.sql`): `perf/precargar-respuestas.sql`.
Esa precarga se ejecutó con el resultado «400 respuestas y 200 archivados».

### `perf/.env.k6` y la ruta de bloqueo por origen

`perf/.env.k6` pone `CONSULTA_ORIGEN_INTENTOS=100000` **solo para carga**: k6 sale de una sola IP y con el tope de
producción (20 por hora) bloquearía todas las consultas a los pocos segundos. Por eso **`perf/consulta.k6.js` no mide
la ruta de bloqueo por origen (429)**: con ese tope no se alcanza. Tampoco mide el bloqueo por código: los fallos usan
códigos inexistentes distintos. Esas rutas las cubren las pruebas de integración y de seguridad (SC-005 y SC-006),
no el rendimiento.


### Corrección de FR-013 (2026-12-12)

FR-013 de `spec.md` decía «En trámite = con derivación vigente»; se corrige a «tiene alguna derivación, vigente o cerrada» para que coincida con el código probado (`estado-publico.ts`, `derivaciones.length > 0`). `research.md` (D6) y `data-model.md` ya decían lo correcto; `plan.md` y `contracts/` no repiten la frase.

### Cierre de T103, T104 y T105 (2026-12-13)

Los dos scripts k6 (`perf/consulta.k6.js` y `perf/respuestas.k6.js`) **se ejecutaron en T106** (ver «Resultado de T106») y la precarga de
respuestas dio **«400 respuestas y 200 archivados»**; con esa evidencia T103, T104 y T105 quedan `[X]`. T105 se cumplió con
`perf/precargar-respuestas.sql` y no con `sembrar-usuarios-perf.ts` (ver «Desviación de T105»). **El equipo (procesador y RAM) sigue sin
registrarse.**

### Deudas y limitaciones conocidas (2026-12-14)

Las deudas de la 004 y la 007 que tocan este código están en `specs/004-observacion-subsanacion/validacion.md` (sección 4, desviaciones 5 a 13)
y en `specs/007-reportes-minimos/validacion.md` («[PENDIENTE] vigentes»); no se repiten aquí. Lo que sigue es propio de la 005.

**`tests/integration/consulta/tiempo-respuesta.test.ts` (T045, SC-005) se rediseñó el 2026-12-14.**
- **Causa.** El diseño anterior tomaba una muestra por cada 30 consultas, en bloques, y su p95 era el segundo valor más alto de 30.
  Falló tres veces en el CI sin cambios en las rutas medidas: diferencias de p95 de 49,96, 64,4 y 77,8 ms, con límites de 40, 52,5 y 55,7 ms.
- **Cambio.** El rediseño alterna los casos, conserva 100 muestras por caso e imprime los tiempos crudos, con los mismos márgenes.
  En local dio mediana 30,4 y 31,4 ms y p95 48,7 y 48,3 ms.
- **Limitación.** Con Argon2 de parámetros de prueba, la prueba puede no detectar que un camino se salte Argon2 si su coste
  queda por debajo del margen. La indistinguibilidad en tiempo de SC-005 no queda demostrada por esta prueba para ese caso.

**Lista de respuestas del detalle de derivación mostraba «· ·» y «Corregir» no aparecía (corregido el 2026-12-14, rama `fix/respuestas-area-responsable`).**

- **Causa.** `frontend/src/api/respuestas.ts` tipaba `RespuestaDelArea.area` como `{id, nombre}` y `responsable` como `{nombreUsuario, rol?}`,
  pero el backend (`respuestas.controller.ts`) y el contrato (`backend/openapi/openapi.yaml`, `RespuestaDelArea`) envían ambos como
  cadenas: `area` es el nombre copiado al registrar y `responsable` el nombre de usuario (o el rol si no se resolvió). El código no envía el id del área.
- **Efecto.** `DetalleDerivacion.tsx` leía `r.area.nombre` y `r.responsable.nombreUsuario`, que con cadenas valen `undefined`: cada respuesta
  salía como «· ·». Además `r.area.id === area` era siempre falso, así que el botón «Corregir» nunca se ofrecía (T036 tenía la acción
  sin efecto). El portal público no se vio afectado: usa `RespuestaPublica`, con `area: string`.
- **Corrección (solo frontend).** El tipo pasa a `area: string` y `responsable: string`; la línea de la respuesta pinta ambos tal cual y
  «Corregir» compara `r.area === sesion.usuario.area.nombre`. No se tocó el backend ni el contrato.
- **Hueco de pruebas.** Ninguna prueba cubría la forma real. El contrato del backend sí valida `area` y `responsable` como cadenas (el primero
  de forma implícita, con `cumple(...)` contra el esquema), pero las unitarias del frontend usaban fixtures con la forma de objeto, copiadas del
  tipo erróneo, y el E2E `e2e/respuesta.spec.ts` no comprobaba el área ni el responsable. Ahora `tests/detalle-respuestas.test.tsx` usa cadenas
  y tiene dos pruebas nuevas (línea de área y responsable; «Corregir» solo en el área propia), y el E2E comprueba «Secretaría Académica · derivacion.secretaria».
- **Limitación de comparar por nombre.** El backend guarda `area_nombre` como copia al registrar. Si se renombra el área, las respuestas
  anteriores ya no coinciden con el nombre de la sesión y dejan de ofrecer «Corregir» (la respuesta sigue visible). Tampoco distingue dos áreas con el mismo
  nombre, aunque el catálogo tiene `nombre_normalizado` único. El backend no limita la corrección al área autora (solo exige que sea del mismo
  expediente), así que el filtro es de interfaz. Se resolvería enviando el id del área en el contrato, cambio que queda fuera de este arreglo.
- **Sin ejecutar aquí.** E2E, contrato e integración (requieren Docker).
