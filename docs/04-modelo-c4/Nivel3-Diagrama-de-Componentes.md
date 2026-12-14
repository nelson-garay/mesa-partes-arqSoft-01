# Nivel 3 · Diagrama de componentes

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes · **Contenedor detallado:** API Backend  
> **Modelo:** C4 · Nivel 3 de 4 · **Versión:** 1.1 (añade la funcionalidad 007: Reportes y la excepción a la regla 3)

---

## 1. Objetivo

Abrir el contenedor **API Backend** del nivel 2 y mostrar sus **componentes**: los módulos del monolito modular, la responsabilidad de cada uno y cómo se relacionan entre sí y con la base de datos, la caché, el almacenamiento de archivos y los sistemas externos.

| Aspecto | Descripción |
|---|---|
| Pregunta que responde | ¿Cómo se divide el backend por dentro y qué hace cada parte? |
| Audiencia | Arquitectos y desarrolladores |
| Qué es un componente | Un grupo de funcionalidades con una responsabilidad clara, accesible mediante una interfaz. En este proyecto, cada **módulo** del monolito es un componente |
| Nivel anterior | `Nivel2-DiagramadeContenedores.md` |
| Siguiente nivel | `Nivel4-DiagramadeCodigo.md` |

---

## 2. Diagrama

![Diagrama de componentes de la API Backend](../../img/componentes-arquitectonicos.drawio.svg)

> Es el mismo diagrama de `02-arquitectura-software/componentes-arquitectonicos.md`, para que exista una sola versión.

---

## 3. Componentes

| Componente | Responsabilidad | Funcionalidades principales | Carpeta en el código |
|---|---|---|---|
| **API REST** | Punto de entrada HTTP del contenedor | Rutas `/api/v1`, autenticación, autorización por rol y área, validación de la entrada, manejo de errores | `src/shared/http/` |
| **Recepción** | Ingreso de expedientes | Registro virtual y presencial, código único, cargo con clave de consulta, archivo de documentos de ingreso | `src/modules/recepcion/` |
| **Derivación** | Recorrido interno del expediente | Derivar a un área para atención o conocimiento (a varias áreas a la vez: historia 5, pendiente), confirmar la recepción en la bandeja del área, devolver con motivo, vista de enviados y recorrido; archivar el expediente y la vista de archivados (005); fuente única de la regla de acceso por expediente (ADR-015) | `src/modules/derivacion/` |
| **Observaciones** | Observación y subsanación (004) | Observar con motivo (el área con atención vigente; Mesa de Partes no observa); avisar al administrado por correo sin motivo ni clave; recibir la subsanación con el mismo código en una sola petición, con versiones de documentos (AGREGA o REEMPLAZA) que nunca se sobrescriben; descargar versiones anteriores por API con la huella verificada. «Observado» es una **condición**, no un estado del recorrido (ADR-028). **No es una hoja** (otros módulos leen sus hechos por puertos inyectados), pero ningún módulo la importa (ADR-015); cinco reglas de dependency-cruiser lo comprueban (sección 6) | `src/modules/observaciones/` |
| **Respuestas** | Atención del área | Registrar la respuesta del área al administrado, con documentos; conformidad del voucher (005) | `src/modules/respuestas/` |
| **Consulta** | Seguimiento del administrado | Consulta pública con código y clave: estado, área actual, recorrido, respuestas y descarga, con respuestas indistinguibles y límites de intentos por código y por origen (ADR-016, ADR-017) | `src/modules/consulta/` |
| **Firma** | Firma digital | Preparar la firma con Firma Perú y guardar el documento firmado | `src/modules/firma/` |
| **Notificaciones** | Comunicación con el administrado | Enviar el cargo, las observaciones y las respuestas por correo mediante la cola | `src/modules/notificaciones/` |
| **Historial** | Trazabilidad | Registrar de forma inmutable todas las actuaciones | `src/modules/historial/` |
| **Administración** | Configuración del sistema | Usuarios, roles, áreas y tipos de trámite | `src/modules/administracion/` |
| **Reportes** | Información de gestión (007) | Conteo de expedientes por periodo (día, mes o año, hora de Lima) y por estado actual (Recibido, En trámite, Respondido, Archivado), con alcance decidido por el servidor según el rol (`GET /reportes/expedientes`); informe PDF solo del Operador (`GET /reportes/expedientes/informe`, ADR-022). **Hoja y solo lectura**: ningún módulo lo importa y él no importa de ningún módulo; no tiene tablas ni migraciones. **Lee por SQL propio cuatro tablas de otros módulos: excepción declarada a la regla 3** (sección 7; ADR-018). Decisiones: ADR-018 a ADR-022 | `src/modules/reportes/` |

---

## 4. Relaciones entre componentes

| Origen | Destino | Descripción | Tipo de comunicación |
|---|---|---|---|
| Aplicación web | API REST | Llama a la API | HTTPS/JSON |
| API REST | Módulos de negocio | Invoca los casos de uso | Llamada en memoria |
| Derivación | Recepción | Consulta el expediente y los nombres de la bandeja por lote; marca el ingreso como revisado y derivado; descarga sus documentos; guarda el documento de derivación en el almacén de documentos (ADR-012) | Llamada en memoria (API pública del módulo), en la misma transacción (ADR-011) |
| Recepción | Derivación | Pregunta si el área del operador tiene una derivación vigente antes de permitir la descarga de un expediente derivado (FR-026 de 003) | Puerto `AccesoDocumentos` de Recepción, inyectado en `aplicacion.ts` con la `ConsultaAcceso` de Derivación; sin `import` hacia Derivación (ADR-015) |
| Recepción | Derivación | Pide la ruta y la huella de los documentos de derivación para incluirlos en la verificación periódica de documentos (FR-033 de 003), de modo que no se informen como huérfanos | Puerto `DocumentosExternos` de Recepción, inyectado en `aplicacion.ts` con `crearConsultaDocumentos(pool)` de Derivación; sin `import` hacia Derivación (ADR-015) |
| Derivación | Administración | Consulta las áreas activas y cuántas personas activas tiene cada una | Llamada en memoria |
| Administración | Derivación | Pregunta cuántas derivaciones que requieren acción tiene un área antes de desactivarla (pendientes de recepción, o de atención recibidas) | Puerto inyectado en `aplicacion.ts` (ADR-015) |
| Derivación | Firma | Solicita la firma de la derivación (spec 006; en la 003 solo hay un puerto reservado) | Llamada en memoria |
| Observaciones | Recepción | Lee el expediente y sus documentos presentados (versión inicial de cada cadena) y los datos para el aviso; **usa el volumen y el validador de archivos de Recepción** (subida múltiple con dueño efímero `token_envio_hash`, ADR-026) y **guarda su metadato en su propio esquema `observaciones`** (ADR-024); sin cambios de esquema en `recepcion` | Llamada en memoria (API pública `index.ts` de Recepción), en la misma transacción (ADR-011) |
| Observaciones | Notificaciones | Programa el aviso `AVISO_OBSERVACION` (sin motivo ni clave) y lee el estado del envío; el reenvío manual **no** está implementado (E4) | Llamada en memoria + cola de pg-boss encolada en la misma transacción (ADR-013, ADR-029) |
| Observaciones | Historial | Registra `OBSERVACION_REGISTRADA`, `SUBSANACION_RECIBIDA`, `DOCUMENTO_SUBSANACION_INCORPORADO` y `DOCUMENTO_SUBSANACION_REEMPLAZADO`, y el evento previo a la descarga de una versión (ADR-030) | Puerto `RegistroHistorial` de Observaciones, antes de confirmar o de entregar |
| Observaciones | Derivación | Toma el bloqueo por expediente y pregunta si el área tiene atención vigente y si el expediente está archivado (no modifica ninguna derivación) | Puertos `CompuertaExpediente` y `AccesoDeArea` de Observaciones, inyectados en `aplicacion.ts` con `crearCompuertaExpediente(pool)` y `crearConsultaAcceso(pool)` de Derivación; sin `import` hacia Derivación (ADR-015, ADR-027) |
| Consulta | Observaciones | Lee la observación vigente y sus documentos para el seguimiento público, y delega la subsanación tras autenticar con código y clave | Puertos `ObservacionesPublicas` y `Subsanaciones` de Consulta, inyectados en `aplicacion.ts`; sin `import` (ADR-025, ADR-028) |
| Recepción | Observaciones | Pide la ruta y la huella de los documentos de subsanación para la verificación periódica, de modo que no se informen como huérfanos (FR-027) | Puerto `DocumentosExternos` de Recepción (lista de fuentes), inyectado en `aplicacion.ts` con `crearDocumentosSubsanacion(pool)`; sin `import` |
| Recepción | Notificaciones | Envía el código de verificación y el cargo | Llamada en memoria + cola de pg-boss encolada en la misma transacción (ADR-013) |
| Recepción | Administración | Consulta los tipos ofrecibles y la condición ofrecible vigente para congelarla en el expediente | Llamada en memoria (API pública del módulo) |
| Notificaciones | Historial | Registra el resultado de cada envío | Llamada en memoria |
| Respuestas | Recepción | Consulta el expediente (código, correo, condiciones congeladas) y guarda los documentos de respuesta en el almacén de documentos (ADR-012) | Llamada en memoria (API pública del módulo), en la misma transacción (ADR-011) |
| Respuestas | Notificaciones | Encola el aviso de respuesta al administrado, sin su contenido ni la clave | Llamada en memoria + cola de pg-boss encolada en la misma transacción (ADR-013) |
| Respuestas | Derivación | Toma el bloqueo por expediente y pregunta si el área tiene atención vigente y si el expediente está archivado | Puerto `CompuertaExpediente` de Respuestas, inyectado en `aplicacion.ts` con `crearCompuertaExpediente(pool)` de Derivación; sin `import` hacia Derivación (ADR-015) |
| Respuestas | Firma | Solicitará la firma de la respuesta (spec 006; en la 005 no hay integración) | Llamada en memoria |
| Consulta | Recepción | Localiza el expediente por código y lee los documentos de respuesta verificando su huella | Llamada en memoria (API pública del módulo) |
| Consulta | Derivación | Lee hechos neutros del recorrido (derivaciones, recepciones, devoluciones, archivo), sin motivos, indicaciones ni personal | Puerto `SeguimientoPublico` de Consulta, inyectado en `aplicacion.ts`; sin `import` (ADR-016) |
| Consulta | Respuestas | Lee las respuestas y sus documentos, atados al expediente | Puerto `RespuestasPublicas` de Consulta, inyectado en `aplicacion.ts`; sin `import` (ADR-016) |
| Consulta | Administración | Consulta el nombre de las áreas, también desactivadas | Llamada en memoria (API pública del módulo) |
| Recepción | Respuestas | Pide la ruta y la huella de los documentos de respuesta para la verificación periódica (FR-027 de 005) | Puerto `DocumentosExternos` de Recepción (lista de fuentes), inyectado en `aplicacion.ts`; sin `import` |
| Derivación | Recepción | Fija una vez la marca de expediente archivado al archivar (005) | Llamada en memoria, en la misma transacción (ADR-011) |
| Reportes | Historial | Anexa el evento `REPORTE_EXPEDIENTES_GENERADO` antes de entregar el informe PDF; si no se registra, no hay PDF (ADR-022) | Puerto `RegistroHistorial` de Reportes, inyectado en `aplicacion.ts`; sin `import` (ADR-015, FR-022) |
| Reportes | Administración | Pide el nombre de un área, también desactivada, para rotular el reporte | Puerto `NombresDeAreas` de Reportes, inyectado en `aplicacion.ts`; sin `import` (ADR-015, FR-022) |
| Todos los módulos | Historial | Registran cada actuación | Llamada en memoria |

**No implementado en la 004 (fases recortables E1 a E4).** El puerto `CondicionObservado` y `crearCondicionObservado(pool)` existen en `observaciones`, pero **no** se inyectan en Recepción ni en Derivación: por eso **no** hay relaciones «Recepción ◄ Observaciones» ni «Derivación ◄ Observaciones» para la condición «observado» (marca de solo lectura en Mesa de Partes, E1; marca en las bandejas, E3). Tampoco hay relación de Observaciones con `Notificaciones.reenviar` (E4). Detalle y razón: `specs/004-observacion-subsanacion/validacion.md`.

---

## 5. Relaciones con contenedores y sistemas externos

| Componente | Destino | Descripción | Protocolo | Patrón aplicado |
|---|---|---|---|---|
| Todos los módulos | Base de datos (PostgreSQL) | Cada módulo lee y escribe **solo sus propias tablas**, con la única excepción de Reportes (fila siguiente) | SQL | Repository |
| Reportes | Base de datos (PostgreSQL) | **Solo lectura** (`BEGIN READ ONLY`, rol de la aplicación, sin GRANT nuevo: ADR-019) de `recepcion.expediente`, `derivacion.derivacion`, `derivacion.archivo_expediente` y `respuestas.respuesta`; una sola sentencia que devuelve conteos por combinación de hechos, nunca datos de un expediente | SQL | Repository (excepción a la regla 3) |
| Módulos con documentos | Almacenamiento de archivos | Guardan y leen documentos con su hash | E/S | Repository |
| Administración | Caché (Redis) | Guarda y lee los catálogos en memoria | TCP | Decorator |
| Firma | Firma Perú | Envía los parámetros y recibe el documento firmado | HTTPS | Adapter |
| Notificaciones | Servicio de correo | Envía los correos de forma asíncrona | SMTP (cola pg-boss) | Adapter + cola de trabajos |

---

## 6. Reglas del monolito modular

| # | Regla | Motivo |
|---|---|---|
| 1 | Todos los componentes se despliegan juntos en el contenedor API Backend | Es un monolito: un solo proceso y un solo despliegue |
| 2 | Un módulo usa a otro solo a través de su API pública (`index.ts`) | Evita que un cambio interno en un módulo rompa a los demás |
| 3 | Un módulo no lee ni escribe las tablas de otro módulo. **Única excepción: Reportes lee, solo con SELECT, cuatro tablas de otros módulos** (sección 7) | Mantiene la independencia de los datos de cada módulo |
| 4 | Cada sistema externo se integra en un único módulo | La integración queda en un solo lugar y es fácil de reemplazar |
| 5 | Cada módulo se organiza por dentro con Clean Architecture | Las reglas del proceso no dependen de la tecnología (ver nivel 4) |
| 6 | dependency-cruiser verifica las reglas 2 y 5 en la CI (que Reportes no importe de otros módulos y, desde la 004, cinco reglas sobre Observaciones: `observaciones-sin-pares`, `consulta-sin-observaciones`, `derivacion-sin-observaciones`, `recepcion-sin-observaciones` y `respuestas-sin-observaciones`). **No verifica la regla 3**: analiza imports, no el texto del SQL | Las reglas se cumplen de forma automática, no solo por acuerdo; lo que la herramienta no ve se cubre con pruebas (sección 7) |

---

## 7. Excepción a la regla 3: Reportes lee tablas de otros módulos (ADR-018)

**Qué se excepciona.** La regla 3 dice que ningún módulo lee las tablas de otro (ADR-015 la usó para descartar que Recepción leyera tablas de Derivación). Reportes la incumple **a propósito y en un solo lugar**: `src/modules/reportes/infrastructure/postgres-lectura-de-conteos.ts`. Es el único archivo del módulo con SQL; ni el dominio ni la aplicación conocen una tabla.

**Qué lee.** Solo `SELECT`, en una transacción `READ ONLY` y con el rol de la aplicación (ADR-019: sin rol nuevo ni GRANT nuevo). Ocho columnas de cuatro tablas, para saber en qué estado está cada expediente de un periodo sin traerlo:

| Tabla (módulo dueño) | Para qué |
|---|---|
| `recepcion.expediente` (Recepción) | Qué expedientes entran al periodo (`recibido_en`, rango de Lima) |
| `derivacion.derivacion` (Derivación) | Hecho «tiene alguna derivación»; con el alcance por área, qué expedientes pasaron por ella (`area_destino_id`, `area_origen_id`, `archivada_en`) |
| `derivacion.archivo_expediente` (Derivación) | Hecho «archivado» |
| `respuestas.respuesta` (Respuestas) | Hecho «tiene respuesta» |

La sentencia devuelve **cuántos expedientes hay por combinación de hechos** (como máximo 8 filas), no estados ni datos de un expediente. La precedencia Archivado > Respondido > En trámite > Recibido está en `reportes/domain/estado-reporte.ts`; es la segunda copia, deliberada, de `calcularEstado` de Consulta.

**Por qué se acepta.** Un conteo sobre hasta 180 000 expedientes no puede armarse expediente por expediente ni con tres puertos de otros módulos (ADR-018, alternativas A a G); lo que sale son conteos y el lector solo hace SELECT. La alternativa de una vista SQL o de mover `calcularEstado` a `shared/` se reserva para si el reporte crece.

**Riesgo declarado.** dependency-cruiser **no detecta** este acoplamiento. Nada automático del repositorio avisa si (a) Reportes empieza a leer otra tabla o columna, (b) otro módulo renombra o quita una columna que Reportes lee, o (c) cambia el significado de un hecho (por ejemplo, si «tener derivación» deja de bastar para En trámite en la consulta pública). El síntoma sería un reporte roto o, peor, un conteo distinto del que ve el ciudadano.

**Las 5 mitigaciones de ADR-018** (pruebas en `backend/tests/`):

| # | Mitigación | Prueba |
|---|---|---|
| 1 | Matriz unitaria de las 8 combinaciones de hechos contra `calcularEstado` de Consulta | `unit/reportes/estado-reporte.test.ts` |
| 2 | Prueba de integración: el estado de `POST /publico/seguimiento` coincide con el que cuenta `GET /reportes/expedientes`, con expedientes reales en los cuatro estados | `integration/reportes/equivalencia-con-seguimiento.test.ts` |
| 3 | Prueba de esquema: la consulta se ejecuta contra la base migrada y falla si desaparece una columna leída | `integration/reportes/lectura-de-conteos.test.ts` |
| 4 | Prueba de lista cerrada: el SQL solo nombra las cuatro tablas permitidas y no contiene `INSERT`, `UPDATE`, `DELETE` ni `TRUNCATE` (comprobación de texto: reduce el riesgo, no lo elimina) | `unit/reportes/sql-tablas-permitidas.test.ts` |
| 5 | Quien cambie los hechos de estado (por ejemplo, la 004 con «Observado») debe actualizar la lectura, la precedencia y las matrices en la misma entrega | Lista de verificación de esa spec. La 004 **no cambió** los hechos de estado: «Observado» es una condición y el reporte queda igual (ADR-031); sus pruebas de no regresión están listadas en `specs/004-observacion-subsanacion/validacion.md` |

Las pruebas 2 y 3 son de integración (necesitan Docker). Estado de su ejecución: `specs/007-reportes-minimos/validacion.md`.

**Decisiones relacionadas** (`docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md`): ADR-018 (esta excepción), ADR-019 (rol y transacción de solo lectura), ADR-020 (conteos por rango sobre `recibido_en`; medido sin índice), ADR-021 (alcance por rol decidido por el servidor) y ADR-022 (informe PDF con auditoría previa).
