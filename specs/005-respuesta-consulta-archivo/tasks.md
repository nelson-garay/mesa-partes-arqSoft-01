---
description: "Lista de tareas de la funcionalidad 005-respuesta-consulta-archivo"
---

# Tareas: Respuesta del área, consulta de seguimiento y archivo (005-lite)

**Entrada**: documentos de diseño de `specs/005-respuesta-consulta-archivo/`
([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)).

**Plazo**: el proyecto termina el **martes 2026-12-15 a las 23:00**. Congelamiento de funcionalidad:
**martes 15 a las 12:00**.

**Pruebas**: se incluyen por pedido. **Las pruebas se escriben primero y deben fallar** antes de
implementar; en lo que toca seguridad (consulta, contadores, bloqueos, indistinguibilidad) es
**obligatorio** y las tareas de prueba preceden a las de código.

**Organización**: fases del plan: 0 base, 1 respuesta (US1), 2 consulta (US3), 3 archivo (US4) con la
regresión completa de 003, 4 cierre y 5 conformidad del voucher (US2). **La fase 5 es independiente y
recortable**: es la única que usa la migración `013` y ninguna otra tarea depende de ella.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos y sin dependencias pendientes).
- **[USn]**: historia de usuario de la spec (US1 respuesta, US2 conformidad, US3 consulta, US4 archivo).
- **Hn-Ek**: escenario de aceptación *k* de la historia *n*. **Dn**: decisión *n* de
  [research.md](research.md). **QS**: sección del [quickstart](quickstart.md).
- **[MANUAL]**: la hace una persona; no es una tarea de código.
- **Citas al modelo**: `data-model.md › tabla.campo` remite a la definición canónica del campo; la tarea
  no repite esas reglas.
- Las rutas son relativas a la raíz del repositorio. `B/` = `backend/src/modules`, `BT/` = `backend/tests`.

## Qué se ejecuta dónde

- **En la máquina de desarrollo**: pruebas unitarias y de componentes, `typecheck`, `lint`,
  `prettier --check` y `depcruise`.
- **Con Docker o k6** (integración, contrato, E2E y rendimiento): **Claude no los ejecuta**; los corren
  la CI o el responsable. Al cerrar cada fase se anota qué quedó sin ejecutar. En esas pruebas, «debe
  fallar primero» se comprueba en la primera corrida que tenga Docker, o queda anotado como no comprobado.

---

## Fase 0: Base (vie 11, tarde)

**Objetivo**: terreno común. **Verificación**: `npm run typecheck && npm run lint && npm run depcruise`;
las suites de 001 a 003 siguen en verde; el backend arranca sin rutas nuevas.

- [X] T001 [MANUAL] Línea base: correr la suite completa de 001, 002 y 003 (`npm run test:unit`, `test:integration`, `test:contract`, y los E2E de derivación) y anotar cifras en `specs/005-respuesta-consulta-archivo/validacion.md` (sección «Línea base»), para comparar en la regresión de la fase 3
- [X] T002 [P] Prueba unitaria (primero): las 8 acciones nuevas existen en el catálogo y `validarNuevoEvento` las acepta con entidad `EXPEDIENTE` sin id para `SEGUIMIENTO_DENEGADO`, en `BT/unit/historial/evento-acciones-005.test.ts`
- [X] T003 Agregar `RESPUESTA_REGISTRADA`, `DOCUMENTO_RESPUESTA_INCORPORADO`, `CONFORMIDAD_VOUCHER_REGISTRADA`, `EXPEDIENTE_ARCHIVADO`, `SEGUIMIENTO_CONSULTADO`, `DOCUMENTO_RESPUESTA_DESCARGADO`, `SEGUIMIENTO_DENEGADO` y `SEGUIMIENTO_BLOQUEADO` a `ACCIONES` en `backend/src/modules/historial/domain/evento.ts` (research D7; no hay `CHECK` en la base)
- [X] T004 [P] Prueba unitaria (primero): la configuración de la 005 usa los valores iniciales de research D10, acepta cambiar los límites `CONSULTA_*` y `ARCHIVO_EXIGE_RESPUESTA`, y **rechaza** `RESPUESTA_EXIGE_CONFORMIDAD=true` y un `RESPUESTA_COMPETENCIA` distinto de `ATENCION_VIGENTE` con mensaje en español, en `BT/unit/shared/config-005.test.ts`
- [X] T005 Agregar a `backend/src/shared/config.ts` las secciones `respuestas`, `consulta` y `archivo` con `zod` y las variables de research D10 (sin secretos nuevos: el HMAC usa `SECRETO_VERIFICACION`)
- [X] T006 [P] Pasar las variables nuevas con su valor por defecto en `docker-compose.yml` (servicio `backend`) y documentarlas en `.env.example` (sin valores secretos)
- [X] T007 [P] Prueba de arquitectura (primero): cada una de las cuatro reglas de dependency-cruiser (`consulta-sin-respuestas`, `consulta-sin-derivacion`, `respuestas-sin-derivacion`, `derivacion-sin-respuestas-ni-consulta`) **falla** con un import de prueba en su dirección prohibida, los imports legítimos hacia `recepcion/index.ts` desde los tres módulos siguen pasando, y ningún archivo fuera de `backend/src/aplicacion.ts` importa a la vez dos `index.ts` entre `derivacion`, `respuestas` y `consulta` (contracts/api-publica-modulos.md, «Reglas de dependency-cruiser»), en `BT/unit/shared/arquitectura-005.test.ts`
- [X] T008 Ajustar `backend/.dependency-cruiser.cjs`: `respuestas` y `consulta` heredan `dominio-puro`, `aplicacion-solo-dominio`, `modulos-por-index` y `sin-ciclos` sin excepciones nuevas, y se **agregan** cuatro reglas (severidad `error`) que prohíben entre módulos pares: `consulta` → `respuestas` (`consulta-sin-respuestas`), `consulta` → `derivacion` (`consulta-sin-derivacion`), `respuestas` → `derivacion` (`respuestas-sin-derivacion`) y `derivacion` → `respuestas` o `consulta` (`derivacion-sin-respuestas-ni-consulta`); la comunicación entre ellos llega solo por puertos inyectados en `aplicacion.ts`
- [X] T009 [P] Prueba de integración de migración (primero): `010_respuestas.sql` crea `respuestas.respuesta` y `respuestas.documento_respuesta` con sus restricciones, disparadores de inmutabilidad (UPDATE, DELETE y TRUNCATE rechazados), la coherencia de `corrige_id` del mismo expediente y amplía el `CHECK` de plantilla con `AVISO_RESPUESTA`, en `BT/integration/migraciones-respuestas.test.ts`
- [X] T010 Migración `backend/migrations/010_respuestas.sql`: esquema `respuestas` con `data-model.md › respuesta.texto`, `respuesta.corrige_id`, `respuesta.clave_idempotencia`, `respuesta.envio_id`, `documento_respuesta.tipo_mime`, `documento_respuesta.tamano_bytes`, `documento_respuesta.sha256`, `documento_respuesta.ruta` y `documento_respuesta.expediente_id`; `GRANT` mínimo al rol de la aplicación; reemplaza `envio_plantilla_valida` en `notificaciones.envio`
- [X] T011 Crear los esqueletos de los módulos `backend/src/modules/respuestas/` y `backend/src/modules/consulta/` (`domain/`, `application/`, `infrastructure/`, `presentation/`, `*.module.ts`, `index.ts`) sin rutas, y componerlos en `backend/src/aplicacion.ts` en el orden de contracts/api-publica-modulos.md (fábricas de solo lectura → Administración → Notificaciones → Recepción → Derivación → Respuestas → Consulta)
- [X] T012 [MANUAL] Verificar la fase 0: `typecheck`, `lint`, `depcruise`, suites de 001 a 003 y arranque del backend; comparar con T001 y anotar en `validacion.md`

**Punto de control**: base lista; ninguna ruta nueva todavía.

---

## Fase 1: Historia 1 — Respuesta del área (P1) 🎯 (vie 11 – sáb 12)

**Meta**: un área con atención vigente responde con texto y documentos; el administrado recibe un aviso.

**Prueba independiente**: QS «Fase 1» (escenarios H1-E1 a H1-E9, salvo E9 que se cierra en la fase 3).

### Pruebas (primero; deben fallar)

- [X] T013 [P] [US1] Prueba unitaria de `PoliticaRespuesta` (competencia: rol Usuario de área o Dirección General, atención vigente `RECIBIDA`, no archivado; niega conocimiento, sin derivación, Mesa de Partes; texto obligatorio) en `BT/unit/respuestas/politica-respuesta.test.ts` (H1-E4, E5, E9; FR-001)
- [X] T014 [P] [US1] Prueba unitaria de `RegistrarRespuestaUseCase` con dobles de los puertos: orden compuerta → política → documentos → guardar → evento → aviso; sin correo no encola aviso; fallo del evento revierte y descarta los archivos; reintento con la misma clave devuelve la original; corrección valida el mismo expediente, en `BT/unit/respuestas/registrar-respuesta.use-case.test.ts` (H1-E1, E3, E7; D11)
- [X] T015 [P] [US1] Prueba de integración de `RespuestaRepository` y `CompuertaExpediente` con PostgreSQL real: inmutabilidad, idempotencia por `(responsable_id, clave_idempotencia)`, `corrige_id` ajeno rechazado por disparador, la compuerta toma el mismo bloqueo `derivacion:<id>` que 003; registrar una respuesta **no cambia el estado de ninguna derivación** y el área puede seguir derivando, devolviendo o archivando (H1-E8, FR-005), en `BT/integration/respuestas/respuesta.repository.test.ts` (FR-004, FR-005; D11)
- [X] T016 [P] [US1] Prueba de integración del aviso: la respuesta con correo encola `AVISO_RESPUESTA` en la misma transacción, el texto no contiene la respuesta, los documentos ni la clave, un fallo del correo no revierte la respuesta y el estado del envío se ve en el detalle, en `BT/integration/respuestas/aviso-respuesta.test.ts` (H1-E2, E3; FR-006; SC-004)
- [X] T017 [P] [US1] Prueba de integración de la verificación de documentos con varias fuentes: un documento de respuesta no se informa como huérfano y uno alterado se informa, en `BT/integration/recepcion/verificar-documentos-fuentes.test.ts` (FR-027; D8)
- [X] T018 [P] [US1] Prueba de contrato de `POST/GET /respuestas/*` y `GET /respuestas/expedientes/{id}/preparacion` contra `specs/005-respuesta-consulta-archivo/contracts/openapi.yaml`, incluidas las denegaciones 403 que registran `ACCESO_DENEGADO`, en `BT/contract/respuestas.contract.test.ts`
- [X] T019 [P] [US1] Prueba E2E «responder» (respuesta con PDF, aviso en Mailpit, otra área rechazada) en `e2e/respuesta.spec.ts`

### Dominio y aplicación

- [X] T020 [P] [US1] Entidades `Respuesta` y `DocumentoRespuesta` y `PoliticaRespuesta` en `B/respuestas/domain/respuesta.ts`, `B/respuestas/domain/documento-respuesta.ts`, `B/respuestas/domain/politica-respuesta.ts` (citas: `data-model.md › respuesta.texto`, `respuesta.corrige_id`)
- [X] T021 [P] [US1] Puertos del consumidor en `B/respuestas/domain/`: `compuerta-expediente.port.ts`, `consulta-expedientes.port.ts`, `archivos-respuesta.port.ts`, `acceso-de-area.port.ts` (`AccesoDeArea`: regla de acceso del personal y `voucher`, propia de Respuestas, ADR-015), `notificador.port.ts`, `registro-historial.port.ts`, `respuesta.repository.ts` (contracts/api-publica-modulos.md)
- [X] T022 [US1] `RegistrarRespuestaUseCase` en `B/respuestas/application/registrar-respuesta.use-case.ts` (D11, D12; un solo caso de uso en la unidad de trabajo, ADR-011)
- [X] T023 [P] [US1] `SubirDocumentoRespuestaUseCase` en `B/respuestas/application/subir-documento-respuesta.use-case.ts` (igual que 003 `subir-documento-derivacion`)
- [X] T024 [P] [US1] `ListarRespuestasUseCase` y `PrepararRespuestaUseCase` en `B/respuestas/application/listar-respuestas.use-case.ts` y `B/respuestas/application/preparar-respuesta.use-case.ts` (FR-006, FR-028; acceso por el puerto `AccesoDeArea`)

### Infraestructura y presentación

- [X] T025 [US1] `PostgresRespuestaRepository` en `B/respuestas/infrastructure/postgres-respuesta.repository.ts`
- [X] T026 [P] [US1] `crearCompuertaExpediente(pool)` en `B/derivacion/infrastructure/postgres-compuerta-expediente.ts` con su puerto `B/derivacion/domain/compuerta-expediente.ts`; exportarla en `B/derivacion/index.ts` (mismo bloqueo `derivacion:<id>`; falla fuera de una unidad de trabajo)
- [X] T027 [P] [US1] Adaptadores sobre Recepción, Notificaciones e Historial en `B/respuestas/infrastructure/recepcion-expedientes.adapter.ts`, `recepcion-archivos.adapter.ts`, `notificaciones.adapter.ts` y `historial.adapter.ts`
- [X] T028 [P] [US1] Plantilla `AVISO_RESPUESTA` (asunto, texto y HTML sin contenido de la respuesta ni clave; enlace `RESPUESTA_AVISO_URL`) en `B/respuestas/infrastructure/plantilla-aviso-respuesta.ts` y aceptarla en `B/notificaciones/` (lista de plantillas)
- [X] T029 [P] [US1] `crearDocumentosRespuesta(pool)` en `B/respuestas/infrastructure/postgres-documentos-respuesta.ts` y exportarla en `B/respuestas/index.ts`
- [X] T030 [US1] Ampliar `crearModuloRecepcion` para aceptar una **lista** de `DocumentosExternos` en `B/recepcion/recepcion.module.ts`, `B/recepcion/domain/documentos-externos.port.ts` y `B/recepcion/application/verificar-documentos.use-case.ts` (D8); mantener el comportamiento de 003
- [X] T031 [US1] Rutas, controlador y esquemas `zod` en `B/respuestas/presentation/respuestas.routes.ts`, `respuestas.controller.ts`, `respuestas.schema.ts`; `requerirRol` Usuario de área y Dirección General; `Idempotency-Key` obligatorio; denegaciones registran `ACCESO_DENEGADO` con `detalle.motivo`
- [X] T032 [US1] Componer en `backend/src/aplicacion.ts`: inyectar en Respuestas la compuerta (`crearCompuertaExpediente(pool)`) y `AccesoDeArea` (`crearConsultaAcceso(pool)`, que lo cumple por estructura), y pasar `[consultaDocumentosDerivacion, documentosRespuesta]` a Recepción; montar `respuestas.rutas` tras la autenticación
- [X] T033 [US1] Fusionar las rutas y esquemas de «Respuestas» en `backend/openapi/openapi.yaml`

### Frontend

- [X] T034 [P] [US1] Cliente de API en `frontend/src/api/respuestas.ts`
- [X] T035 [US1] Diálogo «Responder» (texto, adjuntos, corrección de una respuesta anterior, aviso de si hay correo) en `frontend/src/componentes/DialogoResponder.tsx` y su prueba de componente en `frontend/src/componentes/DialogoResponder.test.tsx`
- [X] T036 [US1] Mostrar las respuestas del expediente (con el estado del aviso) y la acción «Responder» solo si `puedeResponder` en la página de detalle de `frontend/src/paginas/derivacion/` (etiquetas en `frontend/src/etiquetas-derivacion.ts`)

### Cierre de la fase 1

- [X] T037 [MANUAL] Verificar QS «Fase 1»: unitarias en local; integración, contrato y E2E con Docker o en CI; anotar lo no ejecutado. Regresión rápida: suites de 002 y 003 que tocan `verificar-documentos` y notificaciones

**Punto de control**: se puede responder y el administrado recibe el aviso. **MVP de la funcionalidad.**

---

## Fase 2: Historia 3 — Consulta de seguimiento (P1) (sáb 12 – dom 13)

**Meta**: consulta pública con código y clave, estados y recorrido en lenguaje del administrado,
respuestas indistinguibles y límites exactos.

**Prueba independiente**: QS «Fase 2» (H3-E1 a H3-E10).

> **Seguridad**: todas las pruebas de T038 a T048 se escriben y se ven fallar **antes** de T049.

### Pruebas (primero; deben fallar)

- [X] T038 [P] [US3] Prueba unitaria de normalización de origen: IPv4 completa, IPv6 por prefijo /64, `::ffff:a.b.c.d` como IPv4, entradas inválidas; tabla de casos, en `BT/unit/consulta/origen.test.ts` (D3)
- [X] T039 [P] [US3] Prueba unitaria de estados, área actual y recorrido: precedencia `ARCHIVADO > RESPONDIDO > EN_TRAMITE > RECIBIDO`; área actual con atención vigente, solo vigente más reciente y Mesa de Partes; devuelto a Mesa de Partes; área desactivada; textos «Recibido en Mesa de Partes», «Enviado a…», «Enviado a… para su conocimiento», «Recibido en…», «Devuelto a…», «Respondido», «Archivado»; orden estable, en `BT/unit/consulta/estado-publico.test.ts` y `BT/unit/consulta/recorrido-publico.test.ts` (D6; H3-E1, E2, E8, E9)
- [X] T040 [P] [US3] Prueba unitaria de `PoliticaIntentos` (valores iniciales, valores configurados, bloqueo solo cuando intentos > máximo, sin extender el bloqueo) en `BT/unit/consulta/politica-intentos.test.ts` (D2; FR-017)
- [X] T041 [P] [US3] Prueba de integración de migración: `011_consulta.sql` crea `consulta.contador_intento` con `PRIMARY KEY (tipo, clave)` y sus restricciones, en `BT/integration/migraciones-consulta.test.ts`
- [X] T042 [P] [US3] Prueba de integración de `ContadoresDeIntentos` (PostgreSQL real, reloj controlado): **100 reservas en paralelo sobre un código dejan pasar a lo sumo 5**; la sexta fija el bloqueo una sola vez; el bloqueo vence solo y la siguiente reserva reinicia la ventana; devolver la reserva de un acierto no reduce por debajo de 0 ni desbloquea; contadores de `CODIGO` y `ORIGEN` independientes; la limpieza borra vencidos y conserva bloqueos vigentes; **reservar o devolver con el `pool` no se revierte aunque el llamador tenga una transacción abierta que falle**; la reserva no retiene el candado de fila: una segunda reserva sobre el mismo origen no espera mientras la primera «verifica», en `BT/integration/consulta/contadores-intentos.test.ts` (D2, ADR-017; SC-006)
- [X] T043 [P] [US3] Prueba de integración del caso de uso `ConsultarSeguimientoUseCase` con la base real: clave correcta; clave incorrecta; código inexistente; forma inválida; los tres últimos hacen el **mismo trabajo** (misma cantidad de reservas, una verificación Argon2id —con el hash simulado cuando no hay código— y un evento) y el mismo resultado; un acierto devuelve las reservas; **con el origen bloqueado se responde 429 sin reservar ni tocar el contador del código** (el contador del código de una víctima no cambia); con el código bloqueado se devuelve la reserva del origen; **un fallo al registrar el evento no baja los contadores**, en `BT/integration/consulta/consultar-seguimiento.test.ts` (D2, D4; H3-E4)
- [X] T044 [P] [US3] Prueba de contrato de **indistinguibilidad**: las respuestas de «código inexistente», «clave incorrecta» y «forma inválida» son idénticas campo a campo (estado, cuerpo, cabeceras) y las de bloqueo son idénticas entre código existente e inexistente, entre el límite por código y el límite por origen (**sin `Retry-After` ni `reintentarEn`**), y **distintas** de las anteriores, en `BT/contract/consulta-indistinguible.contract.test.ts` (FR-016; H3-E4, E5)
- [X] T045 [P] [US3] Prueba estadística de **tiempo**: N repeticiones de «código inexistente» y «clave incorrecta» comparadas por mediana y percentil 95 dentro del margen de medición (no valores sueltos), en `BT/integration/consulta/tiempo-respuesta.test.ts` (SC-005)
- [X] T046 [P] [US3] Prueba de contrato de **lista blanca**: se siembra un expediente con nombres de personal, motivo e indicaciones de una devolución, voucher, documento presentado, documento de identidad y correo; ninguno aparece en `SeguimientoPublico` ni en el recorrido, en `BT/contract/consulta-lista-blanca.contract.test.ts` (FR-014; SC-007; hallazgos b, h, i de 003)
- [X] T047 [P] [US3] Prueba de integración de origen y proxy: `X-Forwarded-For` falsificado con cadena de dos entradas no cambia el origen contado (`trust proxy` = 1); 21 fallos desde un origen sobre códigos distintos lo bloquean **antes de 25 intentos**, en `BT/integration/consulta/origen-proxy.test.ts` (D3; SC-005; H3-E6)
- [X] T048 [P] [US3] Prueba de integración de auditoría y registros: la clave no aparece en ningún registro de `pino` ni en el historial; `origen` en los eventos es un HMAC, nunca una IP; denegación por clave incorrecta registra `SEGUIMIENTO_DENEGADO`; **un solo** `SEGUIMIENTO_BLOQUEADO` por bloqueo y los demás bloqueados solo en el log de aplicación; código inexistente registra el evento sin id y el código solo si cumple la forma, en `BT/integration/consulta/auditoria-consulta.test.ts` (FR-026, SC-008; D7)
- [X] T049 [P] [US3] Prueba de integración de descarga: documento de respuesta propio se entrega tras comprobar la huella y registra `DOCUMENTO_RESPUESTA_DESCARGADO`; documento de otro expediente, inexistente o presentado da la misma `401` que la clave incorrecta; documento alterado no se entrega, error genérico y `DOCUMENTO_ALTERADO`; cabeceras `no-store`, `nosniff`, `attachment`, en `BT/integration/consulta/descarga-respuesta.test.ts` (H3-E3, E7)
- [X] T050 [P] [US3] Prueba de contrato de `POST /publico/seguimiento` y `POST /publico/seguimiento/documentos/{documentoId}` contra `contracts/openapi.yaml` en `BT/contract/consulta.contract.test.ts`
- [X] T051 [P] [US3] Prueba E2E de la consulta (clave correcta, incorrecta, bloqueo y mensaje distinto, descarga, expediente sin derivar) en `e2e/consulta.spec.ts`; ampliar `e2e/limites-proxy.spec.ts` con la consulta tras Caddy

### Dominio y aplicación

- [X] T052 [P] [US3] Normalización de origen en `B/consulta/domain/origen.ts` (función pura)
- [X] T053 [P] [US3] Estado, área actual, recorrido y lenguaje del administrado en `B/consulta/domain/estado-publico.ts`, `B/consulta/domain/recorrido-publico.ts` y `B/consulta/domain/textos-publicos.ts` (todos los textos y los nombres de estados, **[PENDIENTE]** de validación, en este último archivo)
- [X] T054 [P] [US3] `PoliticaIntentos` y tipos `ResultadoReserva` en `B/consulta/domain/politica-intentos.ts`
- [X] T055 [P] [US3] Puertos del consumidor en `B/consulta/domain/`: `expedientes-publicos.port.ts`, `seguimiento-publico.port.ts`, `respuestas-publicas.port.ts`, `nombres-de-areas.port.ts`, `lectura-verificada.port.ts`, `contadores-intentos.port.ts`, `verificador-clave.port.ts`, `registro-historial.port.ts`
- [X] T056 [US3] `ConsultarSeguimientoUseCase` en `B/consulta/application/consultar-seguimiento.use-case.ts` (orden fijo de D4: forma → reservar → localizar → verificar siempre → devolver si acierta → evento → respuesta)
- [X] T057 [US3] `DescargarDocumentoRespuestaUseCase` en `B/consulta/application/descargar-documento-respuesta.use-case.ts` (misma verificación que la consulta; condición `id` y `expediente_id` juntas)
- [X] T058 [P] [US3] `LimpiarContadoresUseCase` en `B/consulta/application/limpiar-contadores.use-case.ts`

### Infraestructura y presentación

- [X] T059 Migración `backend/migrations/011_consulta.sql`: esquema `consulta` con `data-model.md › contador_intento.tipo`, `contador_intento.clave`, `contador_intento.intentos` y `contador_intento.bloqueado_hasta`; índice de vencimiento; `GRANT SELECT, INSERT, UPDATE, DELETE` solo sobre esa tabla
- [X] T060 [US3] `PostgresContadoresIntentos` en `B/consulta/infrastructure/postgres-contadores-intentos.ts` (D2): una sentencia `INSERT ... ON CONFLICT DO UPDATE` de reserva con límites como parámetros, devolución y limpieza; reloj de la base. **Cada reserva y devolución es una sentencia autónoma con el `pool` (autocommit), fuera de la unidad de trabajo: nunca `clienteActual(pool)`**; así no retiene el candado de fila durante la verificación Argon2id y persiste aunque falle el evento. El orden (primero `ORIGEN`; si está bloqueado, 429 sin reservar ni tocar `CODIGO`; si `CODIGO` bloquea, devolver la reserva del origen) lo aplica `ConsultarSeguimientoUseCase` (T056). Pruebas: T042 y T043
- [X] T061 [P] [US3] `Argon2VerificadorClave` con hash simulado calculado al arrancar con `ARGON2_MEMORIA_KIB` y `ARGON2_ITERACIONES` en `B/consulta/infrastructure/argon2-verificador-clave.ts` (D4)
- [X] T062 [P] [US3] `crearSeguimientoPublico(pool)` (selecciona solo columnas permitidas; nunca `indicaciones`, `responsable_*` ni documentos) en `B/derivacion/infrastructure/postgres-seguimiento.ts` con su puerto `B/derivacion/domain/seguimiento.ts`; exportarlo en `B/derivacion/index.ts`
- [X] T063 [P] [US3] `crearRespuestasPublicas(pool)` en `B/respuestas/infrastructure/postgres-respuestas-publicas.ts` con su puerto `B/respuestas/domain/respuestas-publicas.ts`; exportarlo en `B/respuestas/index.ts`
- [X] T064 [P] [US3] Método `localizarPorCodigo(codigo)` (devuelve id, código, `claveHash`, recibidoEn, tipo de trámite) y lectura verificada de documentos en `B/recepcion/` y su `index.ts`; adaptadores en `B/consulta/infrastructure/recepcion-expedientes.adapter.ts`, `recepcion-lectura.adapter.ts`, `administracion-areas.adapter.ts` e `historial.adapter.ts`
- [X] T065 [US3] Rutas públicas, controlador y esquemas `zod` en `B/consulta/presentation/consulta.routes.ts`, `consulta.controller.ts`, `consulta.schema.ts` y `origen.middleware.ts` (usa solo `req.ip`; `Cache-Control: no-store`, `Referrer-Policy: no-referrer`; 401 y 429 con `ProblemaConsulta`; el 429 **sin `Retry-After` ni `reintentarEn`** y con el mensaje fijo «Vuelva a intentarlo más tarde»; sin ecos del código)
- [X] T066 [US3] Tarea programada de limpieza con pg-boss (`CONSULTA_LIMPIEZA_CRON`) en `B/consulta/consulta.module.ts`
- [X] T067 [US3] Componer en `backend/src/aplicacion.ts`: inyectar `crearSeguimientoPublico(pool)` y `crearRespuestasPublicas(pool)` en Consulta y montar `consulta.rutasPublicas` **antes** de la autenticación, junto a `recepcion.rutasPublicas`
- [X] T068 [US3] Fusionar las rutas y esquemas de «Consulta pública» en `backend/openapi/openapi.yaml`

### Frontend

- [X] T069 [P] [US3] Cliente de API en `frontend/src/api/consulta.ts` (código y clave solo en memoria; descarga por `POST` con `blob`)
- [X] T070 [US3] Pantalla pública `frontend/src/paginas/publico/Seguimiento.tsx` (formulario, estado, área actual, recorrido, respuestas, descarga, mensaje de bloqueo «más tarde», sin hora, distinto del de clave incorrecta) y componente `frontend/src/componentes/RecorridoPublico.tsx`, con pruebas de componente; ruta pública `/seguimiento` en `frontend/src/rutas.tsx`; sin `localStorage`, cookies ni la clave en la URL
- [X] T071 [P] [US3] Prueba de componente: la clave no se escribe en la URL ni en `localStorage`, en `frontend/src/paginas/publico/Seguimiento.test.tsx`

### Cierre de la fase 2

- [ ] T072 [MANUAL] Verificar QS «Fase 2» y las pruebas de seguridad (SC-005, SC-006, SC-007); medir SC-003 con un administrado de nivel básico; anotar en `validacion.md` lo no ejecutado **[Abierta: falta recorrer la QS «Fase 2» a mano y la prueba de SC-003 con una persona de nivel básico, en la sesión final de usabilidad.]**

**Punto de control**: el administrado consulta y descarga; el sistema resiste enumeración y fuerza bruta.

---

## Fase 3: Historia 4 — Archivar el expediente (P2) (dom 13, noche – lun 14, mañana)

**Meta**: archivar con motivo, expediente de solo lectura, vista de archivados y **regresión completa
de 003**.

**Prueba independiente**: QS «Fase 3» (H4-E1 a H4-E9).

### Pruebas (primero; deben fallar)

- [X] T073 [P] [US4] Prueba de integración de migración: `012_archivo.sql` crea `derivacion.archivo_expediente` (solo inserción, `UNIQUE (expediente_id)`), agrega `derivacion.derivacion.archivada_en` (nula → valor una vez; lo demás sigue inmutable), `recepcion.expediente.archivado_en/archivado_por` y reemplaza los índices; las pruebas de `migraciones.test.ts` y `migraciones-recepcion.test.ts` de 002/003 **siguen verdes**, en `BT/integration/migraciones-archivo.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T074 [P] [US4] Prueba unitaria de `PoliticaArchivo`: área con atención vigente sin pendiente; niega conocimiento, cerrada, ninguna, pendiente de recepción (409), y `ARCHIVO_EXIGE_RESPUESTA` cuando está activo; Mesa de Partes solo por derivar o devuelto y recibido; motivo obligatorio, en `BT/unit/derivacion/politica-archivo.test.ts` (H4-E1 a E5, E9; FR-020 a FR-022)
- [X] T075 [P] [US4] Prueba unitaria de `SituacionExpediente.archivado` y de que derivar, confirmar y devolver (003) responden `EXPEDIENTE_ARCHIVADO` según la situación, en `BT/unit/derivacion/situacion-expediente.test.ts` (ampliar el existente sin cambiar sus casos)
- [X] T076 [P] [US4] Prueba de integración de `ArchivarExpedienteUseCase`: transacción única (acto, marcas en **todas** las derivaciones, marca en el expediente, evento); falla del evento revierte todo; las derivaciones **no cambian de estado ni de datos de negocio** (solo reciben `archivada_en`, una vez); el código, los datos presentados y las condiciones congeladas no cambian (FR-023, FR-024); reintento idempotente; **sobre el expediente ya archivado, derivar, confirmar, devolver, responder y archivar otra vez responden `409 EXPEDIENTE_ARCHIVADO` sin crear registros** (H1-E9, H4-E6, SC-009; la conformidad se prueba en T120), en `BT/integration/derivacion/archivar-expediente.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T077 [P] [US4] **Pruebas de acciones simultáneas (SC-010)** con dos conexiones reales: archivar vs responder, archivar vs derivar, archivar vs devolver, archivar vs confirmar, archivar vs archivar; en cada par solo una aplica, la otra recibe `409` con el estado actual y **no crea registros** (0 respuestas, derivaciones o archivos duplicados o contradictorios); doble envío de una respuesta con la misma `Idempotency-Key`, en `BT/integration/derivacion/concurrencia-archivo.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T078 [P] [US4] Prueba de integración de la vista de archivados: un área ve solo donde participó (origen o destino), Mesa de Partes ve todos, filtros por fecha y código, nombres del administrado por lote solo con acceso, en `BT/integration/derivacion/archivados.test.ts` (H4-E8; FR-025) **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T079 [P] [US4] Prueba de contrato de `GET /derivacion/expedientes/{id}/archivo/preparacion`, `POST .../archivo` y `GET /derivacion/archivados` y de los ajustes de 003 (`archivo` en el detalle, `409 EXPEDIENTE_ARCHIVADO`) en `BT/contract/archivo.contract.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T080 [P] [US4] Prueba E2E del archivo (área archiva; Mesa de Partes archiva un oficio informativo; no hay acciones sobre archivado; el administrado lo sigue consultando; archivar a quien no corresponde) en `e2e/archivo.spec.ts` **[Cerrada: 3 de 3 pasan con base limpia (2026-12-12), tras corregir en el frontend la preparación de «Archivar», que no se volvía a consultar al confirmar la recepción.]**

### Regresión de 003 y 002 (primero, para que fallen si se rompen)

- [X] T081 [P] [US4] Ampliar (sin cambiar los casos existentes) la prueba de `ConsultaAcceso`: `accesoDeArea` de un expediente archivado da los mismos `datos`, `documentos`, `voucher` y `motivo` que antes y agrega `archivado`; `contarPendientesDeAccion` excluye lo archivado, en `BT/integration/derivacion/consulta-acceso.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T082 [P] [US4] Ampliar la prueba de la bandeja y de enviados: con expedientes no archivados dan los mismos resultados y conteos; los archivados no figuran; `EXPLAIN` con 20 000 derivaciones sembradas usa los índices parciales nuevos, en `BT/integration/derivacion/bandeja-enviados-archivo.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T083 [P] [US4] Ampliar la prueba de Administración: un área con solo derivaciones archivadas **puede** desactivarse; con una vigente no archivada, no, en `BT/integration/administracion/desactivar-area-archivo.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T084 [P] [US4] Ampliar las pruebas de Recepción: lista «por derivar» excluye archivados y marcar revisado se niega si está archivado, en `BT/integration/recepcion/por-derivar-archivado.test.ts` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**

### Datos, dominio y aplicación

- [X] T085 [US4] Migración `backend/migrations/012_archivo.sql` con `data-model.md › archivo_expediente.expediente_id`, `archivo_expediente.titulo`, `archivo_expediente.motivo`, `derivacion.archivada_en` y `expediente.archivado_en`; reemplaza `proteger_derivacion()` y `proteger_expediente()` y los índices de la sección 3.2 y 3.3; conserva `derivacion_vigente_por_area` **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T086 [P] [US4] `ArchivoExpediente` y `PoliticaArchivo` en `B/derivacion/domain/archivo-expediente.ts` y `B/derivacion/domain/politica-archivo.ts`; agregar `archivado` a `SituacionExpediente` en `B/derivacion/domain/situacion-expediente.ts` y a `Acceso` en `B/derivacion/domain/acceso.ts`
- [X] T087 [P] [US4] Puerto `RespuestasDelArea` en `B/derivacion/domain/respuestas-del-area.port.ts` y `crearRespuestasDelArea(pool)` en `B/respuestas/infrastructure/postgres-respuestas-del-area.ts` (solo se consulta con `ARCHIVO_EXIGE_RESPUESTA=true`); exportarlo en `B/respuestas/index.ts`
- [X] T088 [US4] Repositorio y consultas: acto, marcado de derivaciones, vista de archivados y predicado `archivada_en IS NULL` en la bandeja, enviados y `contarPendientesDeAccion` en `B/derivacion/infrastructure/postgres-derivacion.repository.ts` y `postgres-consulta-acceso.ts`
- [X] T089 [US4] Recepción: método `marcarArchivado`, filtro de la lista «por derivar» y negación de marcar revisado en `B/recepcion/` y su `index.ts`; ampliar el puerto `ConsultaExpedientes` de Derivación y su adaptador `B/derivacion/infrastructure/recepcion-expedientes.adapter.ts`
- [X] T090 [US4] `ArchivarExpedienteUseCase` y `PrepararArchivoUseCase` en `B/derivacion/application/archivar-expediente.use-case.ts` y `preparar-archivo.use-case.ts` (bloqueo por expediente, política, acto, marcas, evento `EXPEDIENTE_ARCHIVADO`, `ACCESO_DENEGADO` si se niega)
- [X] T091 [US4] Comprobar `archivado` dentro del bloqueo en derivar, confirmar y devolver (`B/derivacion/application/derivar-expediente.use-case.ts`, `confirmar-recepcion.use-case.ts`, `devolver-derivacion.use-case.ts`) y en `RegistrarRespuestaUseCase` (`B/respuestas/application/registrar-respuesta.use-case.ts`), respondiendo `409 EXPEDIENTE_ARCHIVADO` (RN-04)
- [X] T091A [US4] Reemplazar el valor fijo `archivado = false` de `crearCompuertaExpediente` por el real (`B/derivacion/infrastructure/postgres-compuerta-expediente.ts`, `B/derivacion/domain/compuerta-expediente.ts`): leer `archivada_en` de las derivaciones del expediente **dentro del bloqueo**, tras la migración 012 (T085). **Prueba de integración primero** (`B/tests/integration/derivacion/compuerta-expediente-archivado.test.ts`): con el expediente archivado `adquirir` y `consultar` devuelven `archivado = true`; sin archivar, `false`; y `RegistrarRespuestaUseCase` responde 409 `EXPEDIENTE_ARCHIVADO` de extremo a extremo (un área sin competencia sigue recibiendo 403). Retirar la nota «fijo en `false`» de `validacion.md`. **[Cerrada: pasa en la regresión completa de 2026-12-12 (integración 491/491, contrato 101/101).]**
- [X] T092 [P] [US4] `ConsultarArchivadosUseCase` en `B/derivacion/application/consultar-archivados.use-case.ts`
- [X] T093 [US4] Rutas y esquemas en `B/derivacion/presentation/derivacion.routes.ts`, `derivacion.controller.ts` y `derivacion.schema.ts` (Operador de Mesa de Partes, Usuario de área y Dirección General; `Idempotency-Key`); agregar `archivo` y `acciones` al detalle del expediente **[Cerrada con una decisión: el detalle agrega `archivo`; `acciones` no se agregó, el frontend oculta las acciones cuando `archivo` no es nulo. Pendiente de su aprobación.]**
- [X] T094 [US4] Componer en `backend/src/aplicacion.ts`: inyectar `RespuestasDelArea` en Derivación. En `backend/openapi/openapi.yaml` fusionar **solo** las rutas y esquemas nuevos de «Archivo»; **no repetir** las rutas de 003 que ya existen (el bloque de cambios del contrato solo documenta lo ajustado): agregar a mano el campo `archivo` al esquema del detalle del expediente y la respuesta `ExpedienteArchivado` (409) a derivar, recepción y devolución, y comprobar con las pruebas de contrato de 003 (T099) **[Cerrada: rutas y esquemas fusionados; la comprobación con las pruebas de contrato de 003 queda en T099 [MANUAL].]**
- [X] T095 [US4] Consulta pública: el estado `ARCHIVADO` y el paso «Archivado» salen de `HechosDeArchivo` (`B/derivacion/infrastructure/postgres-seguimiento.ts`, `B/consulta/domain/estado-publico.ts`); comprobar que ya no hace falta cambiar el contrato

### Frontend

- [X] T096 [P] [US4] Cliente de API en `frontend/src/api/archivo.ts`
- [X] T097 [US4] Diálogo «Archivar» en `frontend/src/componentes/DialogoArchivar.tsx` con su prueba de componente; ocultar las acciones del detalle si está archivado (`frontend/src/paginas/derivacion/`)
- [X] T098 [US4] Vista de archivados con filtros por fecha y código en `frontend/src/paginas/archivo/Archivados.tsx` y su ruta y enlace en `frontend/src/rutas.tsx` y la cabecera

### Verificación de la fase 3 (regresión completa)

- [X] T099 [MANUAL] **Regresión de 003 y 002**: correr TODA la suite (`test:unit`, `test:integration`, `test:contract`) y los E2E (`derivacion-*`, `bandeja-virtual`, `registro-presencial`, `presentacion-virtual`, `derivacion-acceso`); comparar con la línea base de T001; ninguna prueba de 001 a 003 modificada para que pase, solo ampliadas; anotar en `validacion.md` **[Cerrada: regresión completa en verde (unitarias 846, integración 491, contrato 101, E2E 53), sin regresiones en 001 a 003 frente a la línea base de T001; ver `validacion.md`.]**
- [X] T100 [MANUAL] Re-ejecutar `perf/derivacion.k6.js` y comparar con `specs/003-derivacion-expedientes/resultados-rendimiento.md` (SC-008 de 003 no debe empeorar más del margen de medición); anotar en `validacion.md` si no se ejecutó
- [ ] T101 [MANUAL] Verificar QS «Fase 3» y SC-009 (0 acciones sobre archivados, 0 pérdidas de historial); la comprobación automática está en T075, T076 y T120

**Punto de control**: el flujo se cierra; las bandejas ya no crecen sin fin y 003 sigue intacta.

---

## Fase 4: Cierre (lun 14, tarde)

**Objetivo**: evidencia de punta a punta, rendimiento, validación manual y documentación.

- [X] T102 [P] E2E de punta a punta «responder → consultar → archivar → consultar» en `e2e/flujo-completo-005.spec.ts`
- [X] T103 [P] Escenario k6 de la consulta (30 consultas a la vez, mezcla de aciertos y fallos, varios orígenes) en `perf/consulta.k6.js`
- [X] T104 [P] Escenario k6 de respuestas, archivo y vista de archivados (30 usuarios del personal) en `perf/respuestas.k6.js`
- [X] T105 [P] Datos de siembra de rendimiento para respuestas y archivados en `backend/scripts/sembrar-usuarios-perf.ts` (ampliar sin cambiar lo existente)
- [X] T106 [MANUAL] Correr `perf/consulta.k6.js` y `perf/respuestas.k6.js`; verificar SC-011 (95 % en 2 s o menos, sin errores) y que el costo de Argon2id de la consulta no la degrade (D13); anotar cifras en `specs/005-respuesta-consulta-archivo/resultados-rendimiento.md`
- [ ] T107 [MANUAL] **Validación manual con cronómetro (SC-001)**: 10 respuestas con texto y un documento por personas distintas, cronometradas con el sistema real; registrar cada tiempo y el resultado (meta: 2 minutos o menos cada una) en `validacion.md`, sección «SC-001»
- [ ] T108 [MANUAL] Prueba de usabilidad con personal y administrados de nivel básico de computación (SC-002 y SC-003: responder y archivar al primer intento; encontrar estado y área en 30 s; descargar la respuesta); anotar resultados en `validacion.md`
- [ ] T109 [MANUAL] Comprobar SC-004 (aviso encolado en la misma operación; llega en 15 minutos o menos; un fallo de correo afecta a 0 respuestas) con Mailpit y un SMTP caído, y SC-008 (todo con registro, salvo los bloqueados posteriores); anotar en `validacion.md`
- [X] T110 [P] Fusionar y revisar `backend/openapi/openapi.yaml` completo y volver a correr las pruebas de contrato de 001 a 005
- [X] T111 Redactar `specs/005-respuesta-consulta-archivo/validacion.md` con las cifras reales de la línea base, la regresión, SC-001 a SC-011 y lo recortado o no ejecutado (como la 003)
- [X] T112 [P] Actualizar `docs/03-diseño-de-software/diseño-interno-de-modulos.md` con los módulos `respuestas` y `consulta`, el archivo en Derivación, las reglas y los flujos (responder, consultar, archivar)
- [X] T113 [P] Actualizar `docs/04-modelo-c4/Nivel4-Diagrama-de-Codigo.md` con las clases nuevas (`Respuesta`, `PoliticaRespuesta`, `PoliticaIntentos`, `ArchivoExpediente`) y coherencia con T112
- [X] T114 [P] Nota de despliegue en `README.md`: si algún día hay otro proxy delante de Caddy, cambiar `trust proxy` y `trusted_proxies` juntos (D3), y las variables nuevas
- [ ] T115 [MANUAL] Verificación final de la fase: T112, T113 y **T116 cerradas antes de integrar el PR** (excepción de `plan.md`, «Seguimiento de complejidad»), CI en verde, sin secretos en el diff, `typecheck`, `lint`, `depcruise` y `prettier --check`
- [X] T116 [P] Actualizar `docs/02-arquitectura-software/componentes-arquitectonicos.md` con las filas de Respuestas, Consulta y el archivo en Derivación. **Obligatoria: debe cerrarse antes de integrar el PR** (condición de la excepción registrada en `plan.md`, «Seguimiento de complejidad»; Principio VIII)
- [ ] T117 [P] *(opcional)* Regenerar los diagramas SVG que cambian (`img/clases-modulo-respuestas.drawio.svg`, `img/secuencia-consultar-seguimiento.drawio.svg`, `img/componentes-arquitectonicos.drawio.svg`) para que coincidan con `docs/` y el C4

**Punto de control**: evidencia completa de las fases 1 a 3 y documentación al día (T112, T113 y T116 cerradas). Si el tiempo falta, solo T117 (SVG, opcional) se omite, sin afectar nada.

---

## Fase 5: Historia 2 — Conformidad del voucher (P2) *(recortable)* (mar 15, hasta las 12:00)

**Meta**: el área de atención registra si el voucher es conforme o no.

**Independencia**: la única fase con la migración `013` y con tabla propia; respuesta, consulta y archivo no
la referencian (FR-010, FR-011). **Si se recorta**: no se integra su rama ni `013`; se anota en
`validacion.md` y la historia 2 queda pendiente. Archivos propios con prefijo `conformidad-`.

**Prueba independiente**: QS «Fase 5» (H2-E1 a H2-E7).

### Pruebas (primero; deben fallar)

- [ ] T118 [P] [US2] Prueba de integración de migración: `013_conformidad.sql` crea `respuestas.conformidad_voucher` con sus `CHECK`, inmutabilidad y el índice «rige la última», en `BT/integration/migraciones-conformidad.test.ts`
- [ ] T119 [P] [US2] Prueba unitaria de `PoliticaConformidad`: requiere atención vigente y no archivado; solo trámite con costo; «sin voucher» solo `NO_CONFORME`; `NO_CONFORME` exige motivo; rige la última, en `BT/unit/respuestas/politica-conformidad.test.ts` (H2-E1 a E4, E6)
- [ ] T120 [P] [US2] Prueba de integración de `RegistrarConformidadUseCase`: transacción con evento `CONFORMIDAD_VOUCHER_REGISTRADA`, una nueva por cada cambio, idempotencia, `409 EXPEDIENTE_ARCHIVADO`, `403` con registro para conocimiento o sin derivación, en `BT/integration/respuestas/registrar-conformidad.test.ts` (H2-E5)
- [ ] T121 [P] [US2] Prueba de contrato de `GET/POST /respuestas/expedientes/{id}/conformidad` en `BT/contract/conformidad.contract.test.ts`
- [ ] T122 [P] [US2] Prueba de **no exposición** (regresión de la consulta): la conformidad no aparece en `SeguimientoPublico` aunque exista, en `BT/contract/consulta-lista-blanca.contract.test.ts` (ampliar; H2-E7; FR-011)
- [ ] T123 [P] [US2] Prueba E2E de la conformidad (conforme; no conforme con motivo; sin costo no se ofrece; conocimiento no la ve) en `e2e/conformidad.spec.ts`

### Implementación

- [ ] T124 [US2] Migración `backend/migrations/013_conformidad.sql` con `data-model.md › conformidad_voucher.resultado`, `conformidad_voucher.motivo`, `conformidad_voucher.sin_voucher` y `conformidad_voucher.clave_idempotencia`; índice `conformidad_por_expediente`; **ninguna otra migración la referencia**
- [ ] T125 [P] [US2] `ConformidadVoucher` y `PoliticaConformidad` en `B/respuestas/domain/conformidad-voucher.ts` y `conformidad-politica.ts`, y el repositorio `conformidad.repository.ts`
- [ ] T126 [US2] `RegistrarConformidadUseCase` y `ConsultarConformidadUseCase` en `B/respuestas/application/conformidad-registrar.use-case.ts` y `conformidad-consultar.use-case.ts` (usa `CompuertaExpediente` y `Acceso.voucher` de 003; `ConsultaExpedientes` de Respuestas entrega `conCosto` y `sinVoucher`)
- [ ] T127 [US2] `PostgresConformidadRepository` en `B/respuestas/infrastructure/postgres-conformidad.repository.ts`
- [ ] T128 [US2] Rutas, controlador y esquemas en `B/respuestas/presentation/conformidad.routes.ts`, `conformidad.controller.ts`, `conformidad.schema.ts` y registrarlas en `B/respuestas/respuestas.module.ts`; fusionar la sección «Conformidad del voucher» en `backend/openapi/openapi.yaml`
- [ ] T129 [P] [US2] Cliente de API `frontend/src/api/conformidad.ts` y diálogo en `frontend/src/componentes/DialogoConformidad.tsx` con su prueba de componente
- [ ] T130 [US2] Mostrar la conformidad vigente y su historia, y la acción solo con `ofrece`, en el detalle (`frontend/src/paginas/derivacion/`), sin tocar el resto de las pantallas
- [ ] T131 [MANUAL] Verificar QS «Fase 5», correr la regresión completa otra vez (T099) y anotar en `validacion.md`. **Si se recorta**: anotar en `validacion.md` que la historia 2 queda pendiente

---

## Dependencias y orden de ejecución

- **Fase 0** → bloquea todas las demás.
- **Fase 1 (US1)** → depende de la 0. Es el MVP.
- **Fase 2 (US3)** → depende de la 0; usa respuestas de la 1 para mostrar contenido (T063), pero T038 a T062 pueden empezar antes.
- **Fase 3 (US4)** → depende de la 1 (la comprobación de archivado entra en responder, T091) y se apoya en la 2 para el estado `ARCHIVADO` (T095).
- **Fase 4** → depende de las fases 1 a 3.
- **Fase 5 (US2)** → depende de la fase 0, de la **fase 1** (módulo y puertos de Respuestas: T011, T021, T025 a T027, T031, T032, y `CompuertaExpediente`, T026) y de la **fase 3** (la migración `012` debe existir antes de la `013`, y la comprobación de archivado). Va **al final**. **Ninguna tarea de las fases 1 a 4 depende de ella ni de la migración `013`**; por eso es recortable.

Dentro de cada fase: pruebas → dominio → puertos → casos de uso → infraestructura → rutas → composición →
frontend → verificación. Las tareas `[P]` de pruebas de una misma fase no comparten archivo.

### Oportunidades de paralelismo

- Fase 1: T013 a T019 (pruebas) en paralelo; T020, T021, T023 y T024 en paralelo; T026 a T029 en paralelo.
- Fase 2: T038 a T051 (pruebas) en paralelo; T052 a T055 en paralelo; T061 a T064 en paralelo.
- Fase 3: T073 a T084 (pruebas, incluidas las de regresión) en paralelo; T086, T087 y T092 en paralelo.
- Fase 4: T102 a T105 y T110, T112 a T114 en paralelo.
- Las fases 1 y 2 pueden trabajarse por personas distintas tras la fase 0 (T063 espera a T025). La fase 5 **no** es paralela: va después de las fases 1 y 3.

## Estrategia de implementación

1. **MVP**: fases 0 y 1 (se responde y se avisa). Entregable el sábado.
2. **Incremento 2**: fase 2 (consulta). Entregable el domingo.
3. **Incremento 3**: fase 3 (archivo y regresión completa). Entregable el lunes por la mañana.
4. **Cierre**: fase 4 el lunes por la tarde; **si algo se retrasa se omite primero T117 (SVG, opcional)**. T112, T113 y T116 no se omiten: deben cerrarse antes de integrar el PR.
5. **Fase 5**: el martes por la mañana, hasta las 12:00; si no llega, se recorta sin afectar lo anterior.
6. **No se recorta nunca**: las pruebas de seguridad de la consulta (T038 a T051) ni la regresión de 003
   (T081 a T084, T099).

## Resumen

- **Total**: 132 tareas.
- **Por fase**: 0 base, 12; 1 respuesta (US1), 25; 2 consulta (US3), 35; 3 archivo (US4), 30; 4 cierre, 16
  (1 opcional: T117); 5 conformidad (US2), 14.
- **Manuales**: T001, T012, T037, T072, T099, T100, T101, T106 a T109, T115 y T131.
