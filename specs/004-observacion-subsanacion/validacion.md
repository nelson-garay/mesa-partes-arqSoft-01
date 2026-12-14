# Validación: Observación y subsanación de expedientes (004-lite)

**Rama**: `004-observacion-subsanacion` · **Documento de cierre de la fase F** · **Fecha de redacción**: 2026-12-13

**Estado**: **verificación incompleta**. Las fases A a D (núcleo) están construidas; las fases recortables **E1 a E4 no se
implementaron**. Este documento dice qué se ejecutó, quién lo ejecutó, qué se vio y qué **no** se ejecutó. Nada se da por
verificado sin una corrida registrada.

**Etiquetas de evidencia**

| Etiqueta | Significado |
|---|---|
| **[CC]** | La ejecutó Claude Code, sin Docker (unitarias, componentes, `typecheck`, `lint`, `depcruise`, `prettier`). |
| **[MANUAL]** | La ejecutó el responsable, con Docker o a mano. Aquí se transcribe lo que informó; Claude no la volvió a correr. |
| **[ESCRITA]** | La prueba está escrita y **no se ha ejecutado**: sin resultado. |
| **[NO IMPLEMENTADO]** | La funcionalidad no existe en esta entrega (recorte). |
| **[PENDIENTE]** | Lo debe decidir el docente o el instituto. |

---

## 1. Resumen

| Capa | Resultado | Etiqueta |
|---|---|---|
| Unitarias del backend | **96 suites y 1360 pruebas en verde**; `typecheck`, `lint` y `depcruise` sin errores (2026-12-13) | [CC] |
| Componentes del frontend | **27 suites y 256 pruebas en verde**; `typecheck` y `lint` sin errores (2026-12-13) | [CC] |
| Integración, fase A | **63 pruebas en 5 suites, en verde** (T002, T011, T032, T033, T034) | [MANUAL] |
| Contrato, fase A | **7 pruebas, en verde** (T031) | [MANUAL] |
| Integración, fase B (corrida completa) | **694 de 695**; la que falló se **corrigió después y no se volvió a correr** | [MANUAL] |
| Contrato, fase B (corrida completa) | **145 de 146**; la que falló se **corrigió después y no se volvió a correr** | [MANUAL] |
| Límite de Caddy con el stack real | `34 000 000` bytes → `413` de Caddy; `32 000 000` bytes → pasa a la aplicación | [MANUAL] |
| E2E (`observacion-subsanacion.spec.ts`) | Sin corrida verde registrada (ver 3.4) | [ESCRITA] |
| k6 de la 004 | Sin ejecutar | [ESCRITA] |
| Recorrido manual D2 a D4 | Sin ejecutar | [MANUAL] pendiente |

Históricos de las unitarias (para ver la evolución): fase B, 94 suites y 1355 pruebas (T068, [CC]); fase C, 25 suites y
244 pruebas de componentes (T083, [CC]). Los números de la tabla son los de la corrida de cierre de hoy (T142).

---

## 2. Lo verificado

### 2.1 [CC] Comprobaciones estáticas y unitarias (T142, 2026-12-13)

- `backend/`: `npm run typecheck`, `npm run lint`, `npm run depcruise` (sin violaciones, con las cinco reglas nuevas de
  Observaciones) y `npm run test:unit`: **96 suites, 1360 pruebas, todas en verde**.
- `frontend/`: `npm run typecheck`, `npm run lint` y `npm test -- --maxWorkers=2`: **27 suites, 256 pruebas, todas en verde**.
- `prettier --check`: ver 2.4.

### 2.2 [CC] R1 — archivos de 007 intactos (2026-12-13)

`git diff main -- backend/src/modules/reportes backend/src/modules/consulta/domain/estado-publico.ts
backend/tests/unit/reportes/filtros-esquema.test.ts backend/tests/integration/reportes/equivalencia-con-seguimiento.test.ts`
→ **vacío**. R2 (`filtros-esquema`) y R5 (`reportes-no-menciona-observaciones`) están dentro de las 1360 unitarias en verde.

### 2.3 [MANUAL] Integración y contrato, según lo informado por el responsable

- **Fase A (T036)**: integración, 63 pruebas en 5 suites; contrato, 7 pruebas; todas en verde. Las suites son las de T002,
  T011, T032, T033 y T034 (integración) y la de T031 (contrato).
- **Fase B**: corrida completa de integración, **694 de 695**; de contrato, **145 de 146**. Una prueba falló en cada una y se
  corrigió después, **sin volver a correr** (no hay registro de cuál era cada una). Por eso T069 sigue abierta.
- **Límite de Caddy** (T037 y T070, stack real): Caddy arranca con la configuración nueva (*healthy*); un envío de
  **34 000 000 bytes** a `/api/v1/publico/seguimiento/subsanacion` recibe `413` sin cuerpo de Caddy y uno de
  **32 000 000 bytes** pasa a la aplicación (`403 CSRF_RECHAZADO` por falta de cabecera, que prueba que llegó).

### 2.4 [CC] Formato y sintaxis de los documentos (2026-12-13)

`specs/` y `docs/` están en `.prettierignore`, así que `prettier --check` no los revisa. Sí revisa `README.md` y
`backend/openapi/openapi.yaml`, y **ambos ya incumplían el formato antes de esta fase** (comprobado con la versión de `HEAD`);
no se reformatearon para no mezclar cambios. Una edición propia del `openapi.yaml` dejó un `:` dentro de un texto sin comillas
que rompía el YAML (lo detectó `prettier` como error de sintaxis); se corrigió y el archivo vuelve a analizarse sin error.
Las pruebas de contrato que lo leen **no se volvieron a correr**.

---

## 3. Escenarios del quickstart

Leyenda de la columna «Evidencia»: **U** unitaria o de componente verificada [CC]; **I** integración y **C** contrato,
incluidas en una corrida [MANUAL] cuyo resultado por prueba no se registró (ver 2.3); **E** E2E; **—** sin evidencia.

### 3.1 Fase A

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| A1 | La 013 se aplica y se revierte | I `migraciones-observaciones` (T002) en la corrida de la fase A | Verde en la fase A [MANUAL]; la marca de T002 y T012 no se actualizó |
| A2 | Observar con atención vigente | U `registrar-observacion.use-case`; I `observar` (T032) | Verde en la fase A [MANUAL] |
| A3 | Motivo inválido | U `observacion`; I `observar` | Verde en la fase A [MANUAL] |
| A4 | Mesa de Partes y áreas sin atención | U `politica-observacion`; I `observar` y `observar-derivacion-otra-area` | Fase A verde; **`observar-derivacion-otra-area` sin correr** (T069) |
| A5 | Archivado | U; I `observar` | Verde en la fase A [MANUAL] |
| A6 | Segunda con una vigente / simultáneas | I `observar`, `concurrencia-observar` (T034) | Verde en la fase A [MANUAL] |
| A7 | Aviso con correo, sin motivo ni clave | U `plantilla-aviso-observacion`; I `aviso-observacion` (T033) | Verde en la fase A [MANUAL]; **la demostración con Mailpit (T037) sigue pendiente** |
| A8 | Sin correo | U; I `aviso-observacion` | Verde en la fase A [MANUAL] |
| A9 | Fallo del envío | I `aviso-observacion` | Verde en la fase A [MANUAL] |
| A10 | Reenvío del aviso | — | **[NO IMPLEMENTADO]** (E4, opcional) |
| A11 | Todo o nada | U; I `aviso-observacion` | Verde en la fase A [MANUAL] |
| A12 | Derivaciones intactas | I `observar` (SC-008) | Verde en la fase A [MANUAL] |
| A13 | Repetición con la misma clave | U; I `observar` | Verde en la fase A [MANUAL] |

### 3.2 Fase B

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| B1, B2 | Consulta con y sin observación | U `seguimiento-con-observacion`; I `consulta-observacion` (T044); C `consulta-observacion` (T054) | U verde; I y C en la corrida de la fase B, **sin resultado por prueba**; T069 abierta |
| B3 | Subsanación válida | U `subsanar-expediente`; I `subsanar` (T045) | U verde; I en la corrida de la fase B, sin resultado por prueba |
| B4 | Orden de campos | U `subida-multiple` y `subsanar.use-case`; I `subsanar-credenciales` (T046); C `subsanacion` (T053) | U verde; I y C en la corrida de la fase B |
| B5, B6 | Credenciales indistinguibles y bloqueo | U; I `subsanar-credenciales`; C | U verde; I y C en la corrida de la fase B |
| B7 | Archivo inválido, 31 MB, 11 archivos | U; I `subsanar`; C; límite de Caddy | U verde; Caddy verificado [MANUAL] (2.3); I y C en la corrida de la fase B. Ver desviación 4.2 |
| B8 | Reemplazo inválido | U `documento-version`; I `subsanar` | U verde; I en la corrida de la fase B. Ver desviación 4.3 |
| B9, B10 | Sin observación, archivado, entrada inválida | U; I `subsanar` | U verde; I en la corrida de la fase B |
| B11 | Reemplazos simultáneos | I `concurrencia-reemplazo` (T047) | En la corrida de la fase B, sin resultado por prueba |
| B12, B13 | Repetición y todo o nada | U; I `subsanar` | U verde; I en la corrida de la fase B |
| B14 | Integridad (`verificar-documentos`) | I `verificar-documentos-subsanacion` (T048); script `npm run verificar-documentos` | I en la corrida de la fase B; **el script solo se puede correr con el stack y no se corrió** (4.4) |
| B15 | Una sola reserva de contadores | I `subsanar-credenciales` | En la corrida de la fase B, sin resultado por prueba |

### 3.3 Fase C

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| C1 | Diálogo «Observar» | U `dialogo-observar` (11 pruebas) [CC] | Componentes verdes; el cronometraje de SC-001 **no se midió** |
| C2 | Mesa de Partes no ve «Observar» | `bandeja.test.tsx` sin editar y en verde [CC] | Verde en componentes; el E2E con el Operador no se corrió |
| C3 | Aviso destacado y formulario | U `seguimiento-observacion` (6 pruebas) [CC] | Verde en componentes |
| C4 | Declaración y envío | U `formulario-subsanacion` (14) y `cliente-formulario` (5) [CC] | Verde en componentes |
| C5 | Errores | U `formulario-subsanacion` [CC] | Verde en componentes. Ver desviación 4.7 |
| C6 | La clave no se guarda | U `seguimiento-observacion` [CC] | Verde en componentes |
| C7 | E2E completo | E `e2e/observacion-subsanacion.spec.ts` (T082, T093) | **Sin corrida verde registrada** (3.4) |

### 3.4 E2E (T084, T085, T095)

El E2E está escrito (T082, ampliado en T093). El comentario de la prueba de regresión de `eab5c2a`
(`frontend/tests/dialogo-observar.test.tsx`) dice que fue «regresión del E2E de la 004»: el E2E se corrió al menos una vez y
mostró que «Observar» no aparecía tras confirmar la recepción, defecto que ese commit corrige. **No hay registro de una
corrida del E2E en verde**; T084, T085 y T095 siguen abiertas hasta que pase, idealmente en la CI.

### 3.5 Fase D (núcleo mínimo)

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| D1 | Marca «observado» en las bandejas | — | **[NO IMPLEMENTADO]** (E3) |
| D2 | Detalle con la subsanación | U `detalle-subsanacion` (9 pruebas) [CC]; I `descarga-version` (T049) | Componentes verdes; I en la corrida de la fase B |
| D3 | Descarga de la versión anterior | U `descargar-documento-subsanacion.use-case` [CC]; I `descarga-version` | U verde; I en la corrida de la fase B; **recorrido manual D2 a D4 (T096) sin hacer** |
| D4 | Sin acceso | U; I `descarga-version` | U verde; I en la corrida de la fase B; T096 sin hacer |
| D5 | Historial de observaciones en pantalla | — | **[NO IMPLEMENTADO]** (E2); la API sí lo devuelve |
| D6 | Mesa de Partes de solo lectura («Observado») | — | **[NO IMPLEMENTADO]** (E1); `MarcaObservado` existe pero no se muestra en ninguna pantalla |
| D7 | SC-012 con `perf/consulta.k6.js` | `perf/subsanacion.k6.js` y `perf/precargar-observaciones.sql` [ESCRITA]; `k6 inspect` la lee sin errores | **Sin ejecutar**; sin medición |

### 3.6 Reportes (R1 a R5)

| # | Comprobación | Estado |
|---|---|---|
| R1 | Archivos de 007 intactos | **Verificada hoy** [CC], diff vacío (2.2) |
| R2 | Filtro `OBSERVADO` (`filtros-esquema`) | Dentro de las unitarias en verde [CC] |
| R3, R4 | Equivalencia con observados y `?estado=OBSERVADO` → 400 (T050, T052) | En las corridas de la fase B, sin resultado por prueba; **no demostradas** hasta cerrar T069 |
| R5 | `reportes-no-menciona-observaciones` (T051) | Verde [CC] |

---

## 4. Desviaciones

Cosas en que lo construido difiere de lo escrito en el plan, el modelo o los contratos, o que se hizo distinto a lo
prometido en las tareas.

1. **Columna `declaracion`.** En `observaciones.documento_subsanacion` la columna se llama `declaracion`; en la API y en el
   dominio el campo se llama `accion`. El nombre de la columna evita chocar con la guarda de la 007 sobre
   `historial.evento.accion` (ya anotado en `data-model.md`).
2. **413 por más de 10 archivos.** Pasar de `SUBSANACION_MAX_ARCHIVOS` (10) se rechaza con **413** (`ENVIO_MUY_GRANDE`), en
   el middleware de subida; el quickstart (B7) admitía «422 o 413». El caso de uso lo rechaza además con 400 como segunda
   barrera.
3. **Reemplazo repetido: 400.** Reemplazar dos veces la **misma versión dentro de un mismo envío**, o repetir un archivo en el
   envío (`ARCHIVO_REPETIDO`), responde **400**, no `409 REEMPLAZO_NO_VIGENTE`. El 409 queda para reemplazar una versión
   inexistente, de otro expediente o ya reemplazada.
4. **`verificar-documentos` solo con el stack.** `npm run verificar-documentos` necesita la base y el volumen reales; no se
   puede correr sin Docker. Su cobertura sin stack es solo la prueba de integración T048, que tampoco está cerrada.
5. **Margen de adjuntos de 514 240 bytes con 11MB.** Con `ADJUNTO_MAXIMO_CUERPO=11MB` (decimal, 11 000 000 bytes) el margen
   sobre los 10 MiB (10 485 760 bytes) de la aplicación es de **514 240 bytes**. Es **deuda sin corregir** (anotada en T070).
   Para la subsanación se usa `MiB` (32 MiB = 33 554 432 bytes); ver la nota del `Caddyfile`.
6. **La preparación de observar traga errores sin avisar.** En `DetalleDerivacion.tsx`, si `GET …/preparacion` falla, el
   botón «Observar» simplemente no aparece y no se muestra ningún aviso. Se decidió así para no ocultar el resto de la
   pantalla, pero el usuario no sabe por qué falta el botón.
7. **Errores de contenido por envío y no por archivo.** Un archivo de contenido inválido hace que se rechace **todo el envío**
   con un solo `422 ARCHIVO_RECHAZADO`; la prueba T072 y el quickstart (C5) hablaban de «errores por archivo». El formulario
   conserva los archivos elegidos, pero el mensaje es uno por envío.
8. **Ausencia de prueba en rojo previa en algunas pruebas.** T086 declara que sus 9 pruebas se escribieron junto a la
   implementación y que la primera corrida en rojo **no se observó**. Para las demás pruebas unitarias y de componentes no hay
   registro de la corrida en rojo, y T036 pedía anotarla para integración y contrato y **no se anotó**. La regla «deben
   fallar primero» queda **no comprobada** en general.
9. **Otras diferencias que se anotan** (no estaban en la lista del responsable):
   - `SUBSANACION_MAX_ARCHIVOS` está validada en `config.ts` pero **`docker-compose.yml` no la pasa** al backend: se usa el
     valor inicial (10) salvo que se agregue.
   - **Dependencia del E2E con `limites-proxy.spec.ts`.** `observacion-subsanacion.spec.ts` vacía `consulta.contador_intento`
     (con `psql`) antes de consultar como administrado, porque `limites-proxy.spec.ts` (que corre justo antes, por orden
     alfabético) agota el límite por origen durante 60 minutos y comparte el origen. Cualquier otro E2E que consulte la
     consulta pública **después** de `limites-proxy` tendría el mismo choque. La propuesta A (restablecer los contadores al
     terminar `limites-proxy`) **no se aplicó** para no editar pruebas de la 005.
   - El aviso usa `RESPUESTA_AVISO_URL` (la misma dirección que el de respuestas); no hay variable propia.
   - Las marcas de `tasks.md` de la fase A (`T002`, `T011`, `T012`, `T020` a `T022`, `T024`, `T026` a `T028`, `T031` a `T034`)
     siguen en `[ ]` con la nota «escrita, sin correr», aunque T036 informa que las corridas de la fase A dieron verde. No se
     cambiaron: la corrida no quedó registrada **por tarea**; las cierra el responsable en T144.

---

## 5. Lo recortado, lo pendiente de ejecución y lo que no entra

### 5.1 Fases recortables: NO implementadas en esta entrega

| Fase | Qué es | Razón | Efecto |
|---|---|---|---|
| **E1** | Marca de solo lectura «Observado» en Mesa de Partes | Recorte previsto por el plazo (corte lunes 2026-12-14, 14:00); no es núcleo | El Operador no ve la condición; nada más se afecta (D6) |
| **E2** | Historial de observaciones anteriores **en pantalla** | Ídem | La API sigue devolviéndolo en `GET …/observaciones` (D5) |
| **E3** | Marca «observado» en las bandejas del área y en Enviados | Ídem | Las bandejas no distinguen un expediente observado (D1) |
| **E4** | Reenvío manual del aviso | Ídem; opcional desde el plan | El aviso se reintenta solo y el área ve su estado; un aviso `FALLIDO` no se puede reenviar a mano (A10) |

Quedan sin construir las tareas T097 a T126. `crearCondicionObservado` y `MarcaObservado` existen, pero **ningún módulo ni
pantalla los usa** (ADR-028).

**FR-029 de la 003 queda «Parcial»**: pasar a «Cumplido» exigía E3 (marca en las bandejas) y E3 no se hizo. La 004 sí cumple la
mitad que le toca (una observación no modifica derivaciones: A12), pero la presentación del expediente observado en las
bandejas sigue sin definirse.

### 5.2 Fuera de alcance (decidido, no recortado)

Pasos nuevos del recorrido público («observación registrada», «subsanación recibida») — [DECISIÓN] FR-015; responder o
archivar con una observación vigente no se impide; sin aviso al área cuando se subsana; sin descarga de documentos por el
administrado; sin plazos de subsanación; subsanación por el Operador; firma digital; reportes nuevos.

### 5.3 Pendiente de ejecución

| Qué | Por qué sigue abierto |
|---|---|
| **T069** — cierre de `test:integration` y `test:contract` de la fase B, `npm run verificar-documentos` y `observar-derivacion-otra-area.test.ts` | Falló una prueba de integración y una de contrato, corregidas **sin volver a correr**; `observar-derivacion-otra-area` y `verificar-documentos` no se han corrido |
| **T037**, **T070** — puntos de verificación A y B | Falta el recorrido observar → consultar → subsanar con Mailpit (diferido al E2E); el límite de Caddy ya está hecho |
| **T084**, **T085**, **T095** — E2E | Sin corrida verde registrada; T095 hasta que pase (en la CI) |
| **T095** — k6 de la 004 (`precargar-observaciones.sql`, `consulta.k6.js`, `subsanacion.k6.js`) | Sin ejecutar; SC-012 sin medir |
| **T096** — recorrido manual D2 a D4 | Sin hacer |
| **T082**, **T091**, **T092**, **T093** | Escritas, sin correr |
| **T002, T011, T012, T020 a T022, T024, T026 a T028** (fase A) | Siguen «escritas, sin correr» en `tasks.md` (ver 4, punto 9); el responsable decide en T144 |
| **T055 a T057, T059, T060, T062 a T066** (fase B) | Escritas, sin correr: dependen de T069 |
| **T143** — suite completa y **CI de GitHub en verde** | [MANUAL], sin hacer |
| **T144** — revisar este documento y marcar `[X]` | [MANUAL]: lo hace el responsable |
| Primera corrida en rojo, plan `EXPLAIN` de la bandeja y cronometraje de SC-001 y SC-003 | No hechos. El `EXPLAIN` no aplica: la bandeja no cambió (E3 no se hizo) |

---

## 6. [PENDIENTE] para el docente

Los siete de la spec, tal como están en `spec.md` (sección «Pendientes para el docente»), con su valor inicial:

1. **Aviso sin motivo**: ¿basta que el correo avise y remita a la consulta, sin motivo ni clave? Valor inicial: sin motivo y sin clave.
2. **Administrado sin correo**: ¿cómo se entera? Valor inicial: solo al consultar su expediente.
3. **Respuesta o archivo con observación vigente**: ¿debe impedirse? Valor inicial: no se impide.
4. **Plazos**: ¿hay plazo para subsanar y qué pasa al vencer? Valor inicial: ninguno.
5. **Observación vigente y archivo**: ¿se puede subsanar un expediente archivado? Valor inicial: no.
6. **Competencia (D-03)**: ¿qué áreas observan según el tipo de trámite? Valor inicial: cualquier área con atención vigente.
7. **Visibilidad de documentos**: ¿el administrado ve los nombres de sus documentos para declarar el reemplazo? Valor inicial: sí, solo la lista.

Además:

- **Texto del aviso por correo.** La plantilla `AVISO_OBSERVACION` (asunto «Su trámite {código} tiene una observación – {institución}»;
  cuerpo: «Su expediente {código} tiene una observación» y dónde consultarla con el código y la clave) es una redacción **del
  proyecto**, no del instituto. Está relacionada con el pendiente 1, pero es una decisión aparte: el texto exacto y el
  remitente deben validarse con el instituto.
- **Competencia por tipo de trámite (D-03).** Es el pendiente 6 de la spec y se repite aquí porque afecta `PoliticaObservacion`, que
  hoy copia `PoliticaRespuesta`; no es un octavo punto.
- Siguen abiertas, de otras funcionalidades: la cuenta SMTP real del instituto (ADR-013).

---

## 7. Cierre de T142

Ejecutado por Claude Code el 2026-12-13: en `backend/`, `typecheck`, `lint`, `depcruise` y `test:unit` (96 suites, 1360 pruebas) en
verde; en `frontend/`, `typecheck`, `lint` y `npm test` (27 suites, 256 pruebas) en verde. `prettier --check`: ver 2.4
(`README.md` y `openapi.yaml` con incumplimiento previo; `specs/` y `docs/` ignorados).
