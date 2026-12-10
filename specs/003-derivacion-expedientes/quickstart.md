# Guía de validación: Derivación interna de expedientes

Guía para comprobar de punta a punta que la funcionalidad cumple la [spec](spec.md). Los
endpoints están en [contracts/openapi.yaml](contracts/openapi.yaml), las tablas en
[data-model.md](data-model.md) y las decisiones en [research.md](research.md). Se apoya en las
guías de [001](../001-base-administracion/quickstart.md) y
[002](../002-recepcion-expedientes/quickstart.md), que explican cómo levantar el sistema, crear el
administrador inicial y registrar expedientes.

## Requisitos previos

- Lo mismo que en la 002. No hay secretos ni contenedores nuevos.
- Variables nuevas, todas con valor inicial y **pendientes de validación por el instituto**
  (research D8):

  | Variable | Inicial |
  |---|---|
  | `DERIVACION_CONOCIMIENTO_CONFIRMA` | `true` |
  | `DERIVACION_CONOCIMIENTO_DERIVA` | `false` |
  | `DERIVACION_ATENCION_SIMULTANEA` | `false` |
  | `DERIVACION_CLASES_COMUNICACION` | `OFICIO,DOCUMENTO_EXTERNO` |
  | `DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS` | `false` (con `true` el backend no arranca: **[PENDIENTE]**) |

## 1. Datos de partida

```bash
docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build --wait
docker compose exec backend npm run migrar      # aplica 008 y 009
```

Como administrador, cree:

1. **Áreas**: Mesa de Partes, Secretaría Académica, Dirección General, Unidad Administrativa y
   "Área sin personal". Son nombres de prueba: la lista real es **[PENDIENTE]** (D-03).
2. **Usuarios**:

   | Usuario | Rol | Área |
   |---|---|---|
   | `operador1`, `operador2` | Operador de Mesa de Partes | Mesa de Partes |
   | `secretaria1`, `secretaria2` | Usuario de área | Secretaría Académica |
   | `director` | Dirección General | Dirección General |
   | `administrativo` | Usuario de área | Unidad Administrativa |

3. **Tipo de trámite** "Constancia de estudios", con área destino Secretaría Académica.
4. **Expedientes**, con las guías de la 002:
   - E1: un ingreso **virtual** de "Constancia de estudios", **sin revisar**;
   - E2: un ingreso **presencial** "Otro documento", clase **Denuncia**;
   - E3: un **oficio** presencial de una entidad (clase Oficio);
   - E4: otro ingreso presencial de "Constancia de estudios".

## 2. Escenarios manuales

La columna "Spec" usa la forma **Hn-Ek**: historia *n*, escenario de aceptación *k*.

| # | Pasos | Resultado esperado | Spec |
|---|---|---|---|
| 1 | Como `operador1`, abrir la bandeja de Recepción con el filtro "Por derivar" (canal: todos) | Aparecen E1 a E4, del más antiguo al más reciente | FR-012 |
| 2 | Derivar E1: abrir "Derivar" | Secretaría Académica viene preseleccionada; un aviso indica que el ingreso se marcará como revisado | H1-E1, FR-002, FR-032 |
| 3 | Derivar E1 a Secretaría Académica, para **atención**, con indicaciones. Cronometrar | Derivación PENDIENTE_RECEPCION. E1 deja "Por derivar" y "Pendientes de revisión". El historial tiene `INGRESO_REVISADO` y `EXPEDIENTE_DERIVADO`, con `operador1` como actor. Toma 30 s o menos | H1-E4, SC-001 |
| 4 | Derivar E2 | Sin área preseleccionada ("fuera del catálogo"); no deja derivar sin elegir un área | H1-E3, FR-003 |
| 5 | En E4, cambiar el área sugerida por Unidad Administrativa y derivar | El evento guarda `areaSugeridaId` = Secretaría Académica y `areaDestinoId` = Unidad Administrativa | H1-E2 |
| 6 | Enviar sin indicaciones o sin finalidad | 400; no se registra nada | H1-E5 |
| 7 | Intentar derivar E1 otra vez, o derivarlo a la vez desde `operador1` y `operador2` (dos pestañas) | La segunda acción responde 409 `EXPEDIENTE_YA_DERIVADO` y no crea registros | H1-E6, caso límite de concurrencia |
| 8 | Elegir "Área sin personal" | Aviso "nadie podrá confirmar la recepción"; deja derivar *(propuesta)* | Caso límite |
| 9 | Como `secretaria1`, abrir la bandeja | E1 con la etiqueta **Atención**, el nombre del administrado y el origen Mesa de Partes. `administrativo` no lo ve | H2-E1, H2-E5 |
| 10 | Abrir E1 y descargar el voucher o el documento | Se ven los datos, los documentos y el voucher; quedan `EXPEDIENTE_CONSULTADO` y `DOCUMENTO_DESCARGADO` con `origen: DERIVACION` | H2-E2, FR-013 |
| 11 | Confirmar la recepción. En otra pestaña, `secretaria2` confirma la misma | Queda RECIBIDA con `secretaria1`, la fecha y la hora; `secretaria2` recibe 409 con el estado actual | H2-E3, H2-E4 |
| 12 | Con E1 RECIBIDA, `secretaria1` deriva a Dirección General para **atención** | La de Secretaría queda DERIVADA y se crea la nueva PENDIENTE_RECEPCION, en una sola operación | H3-E1, FR-018 |
| 13 | `secretaria1` intenta abrir los documentos de E1 | 403 `SIN_DERIVACION_VIGENTE` con `ACCESO_DENEGADO`. En "Enviados" ve E1 → Dirección "Pendiente de recepción" y, cuando `director` confirma, "Recibida" con quién y cuándo | H3-E7, H3-E8, FR-031 |
| 14 | `director` intenta derivar E4, que no le derivaron | 403 `SIN_PERMISO_DERIVAR` + `ACCESO_DENEGADO` | H3-E3, FR-001 |
| 15 | `director` confirma E1 y lo devuelve a Secretaría con un motivo | La de Dirección queda DEVUELTA y Secretaría recibe una devolución (etiqueta "Devolución") con el motivo; Secretaría recupera el acceso a los documentos | H4-E1, FR-021 |
| 16 | Devolver sin motivo | 400 | H4-E2 |
| 17 | Secretaría devuelve E1 a Dirección y Dirección lo devuelve de nuevo | Se permite sin límite; el recorrido muestra todas las devoluciones | H4-E4, FR-022 |
| 18 | Con E4 en Unidad Administrativa, `administrativo` lo devuelve **sin confirmar** | Mesa de Partes ve la devolución en su bandeja. Tras confirmarla, `operador1` puede descargar los documentos y derivar de nuevo, con el área del tipo otra vez sugerida | H4-E3, FR-026 (devolución vigente) |
| 19 | `operador1` busca "Devolver" en la devolución recibida | No existe; el backend responde 409 `MESA_PARTES_NO_DEVUELVE` si se fuerza | Principio V, research D10 |
| 20 | **DIFERIDO** (historia 5): ver "Escenarios diferidos" más abajo | No se prueba en esta entrega | H5-E1, H5-E3, FR-005 |
| 21 | Intentar varios destinos en cualquier expediente (por ejemplo E4 o E3) | 409 `DERIVACION_MULTIPLE_NO_PERMITIDA`: hoy **todo** intento con más de un destino se rechaza. La segunda mitad (dos destinos para atención, `ATENCION_YA_VIGENTE`) está **diferida** | H5-E2 |
| 22 | Con E1 en Dirección, `operador1` abre el detalle en Recepción | Ve los datos, la lista de documentos y el recorrido; **no** hay botón de descarga, y la API responde 403 `DOCUMENTOS_NO_DISPONIBLES` | FR-026 (Mesa de Partes), research D6 |
| 23 | (a) Con E1 en Secretaría pendiente de recepción, o recibida para atención, desactivar Secretaría. (b) Desactivar un área sin usuarios ni tipos activos cuya única derivación es de **conocimiento** ya recibida. (c) Desactivar un área que ya derivó todo lo suyo, sin usuarios ni tipos activos, e intentar devolverle un expediente | (a) 409 `AREA_EN_USO` con `derivacionesPendientes`. (b) Se desactiva y su derivación sigue vigente para el acceso a ese expediente (**[PENDIENTE]** de validación). (c) Se desactiva; la devolución responde 409 `AREA_INACTIVA` | Casos límite, research D16 |
| 24 | Iniciar sesión como administrador y abrir `/derivacion/bandeja` | 403 + `ACCESO_DENEGADO` | FR-001 |
| 25 | Con un expediente con voucher derivado a un área solo para **conocimiento**, un usuario de esa área abre el detalle y pide la descarga del voucher | No ve el voucher ni la constancia "recibido sin voucher"; la descarga responde 403 `VOUCHER_SOLO_ATENCION` con `ACCESO_DENEGADO`. Los demás documentos sí se descargan | FR-013, research D5 |

### Escenarios diferidos (historia 5, DIFERIDA el 2026-12-09)

La derivación múltiple no se implementa en esta entrega (P3, recortable; el flujo principal no
depende de ella). Estos pasos **no están disponibles** y se conservan para retomarla (T147 a T153):

| # | Pasos | Resultado esperado | Spec |
|---|---|---|---|
| 20 | Derivar E3 (oficio) a tres áreas: Secretaría para atención, Dirección y Unidad Administrativa para conocimiento, con un PDF adjunto | Tres derivaciones de una misma operación y un documento. Una de conocimiento lo devuelve y las otras dos no cambian | H5-E1, H5-E3, FR-005 |
| 21 (segunda mitad) | Dos destinos para atención en E3 | 409 `ATENCION_YA_VIGENTE`; con `DERIVACION_ATENCION_SIMULTANEA=true` se permite | H5-E4 |

## 3. Comprobaciones en la base y en el historial

```bash
# Derivaciones y su estado
docker compose exec postgres psql -U postgres -d mesa_partes -c \
  "SELECT expediente_codigo, finalidad, es_devolucion, estado, creada_en, recibida_en, cerrada_en
     FROM derivacion.derivacion ORDER BY expediente_codigo, creada_en;"

# Inmutabilidad (FR-006): estos dos deben fallar con el mensaje del disparador
docker compose exec postgres psql -U app_mesa_partes -d mesa_partes -c \
  "UPDATE derivacion.derivacion SET indicaciones = 'x';"
docker compose exec postgres psql -U app_mesa_partes -d mesa_partes -c \
  "DELETE FROM derivacion.derivacion;"

# La marca de derivado se fija una sola vez (research D1)
docker compose exec postgres psql -U app_mesa_partes -d mesa_partes -c \
  "UPDATE recepcion.expediente SET derivado_en = now() WHERE derivado_en IS NOT NULL;"

# Eventos de la funcionalidad, con su actor
docker compose exec postgres psql -U postgres -d mesa_partes -c \
  "SELECT secuencia, accion, actor_nombre_usuario, actor_area_nombre, entidad_etiqueta, detalle->>'motivo'
     FROM historial.evento
    WHERE accion IN ('EXPEDIENTE_DERIVADO','DERIVACION_RECIBIDA','DERIVACION_DEVUELTA',
                     'DOCUMENTO_DERIVACION_INCORPORADO','ACCESO_DENEGADO','INGRESO_REVISADO')
    ORDER BY secuencia;"
```

**Resultados esperados**:

- Hay un evento por cada derivación (uno por destino), recepción y devolución (SC-005).
- Ningún evento contiene datos del administrado ni contenido de documentos.
- La verificación de integridad del historial (001) sigue respondiendo CORRECTA.

**Cambio de regla (research D8)**: con `DERIVACION_ATENCION_SIMULTANEA=true` y el backend
reiniciado, el escenario 21 permitiría dos destinos para atención **cuando se implemente la historia 5
(diferida)**; hoy la variable no cambia nada. Con
`DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS=true`, el backend no arranca y el log explica que la regla
está **[PENDIENTE]**.

## 4. Regresión de la 002

Los escenarios 1 a 23 de la [guía de la 002](../002-recepcion-expedientes/quickstart.md) se
repiten sin cambios. El **14** (descargar un documento desde la bandeja) vale para expedientes
**aún no derivados**; con uno derivado se aplica el escenario 22 de esta guía. El **15** sigue
valiendo: en Recepción no hay ninguna acción para rechazar, devolver ni eliminar un ingreso.

## 5. Pruebas automáticas

```bash
cd backend
npm run typecheck && npm run lint && npm run depcruise   # incluye sin-ciclos Recepción ↔ Derivación
npm run test:unit            # entidad Derivacion, PoliticaDerivacion, transiciones, acceso
npm run test:integration     # migraciones 008 y 009, concurrencia, transacciones, acceso, 002 afectada
npm run test:contract        # 12 rutas nuevas + 3 de la 002 con sus cambios

cd ../frontend
npm run typecheck && npm run lint && npm run test

cd ../e2e
npx playwright test          # derivacion-*.spec.ts y las de 001 y 002
```

**Rendimiento (SC-008)**:

```bash
docker compose --env-file .env --env-file perf/.env.k6 up -d --build --wait
docker compose exec -T backend npm run --silent sembrar-perf > perf/credenciales.json
docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1   < perf/precargar-derivacion.sql          # 6 000 expedientes y 11 000 derivaciones, sin eventos
k6 run perf/derivacion.k6.js   # 10 operadores, 15 usuarios de área y 5 de Dirección
```

El umbral es p(95) ≤ 2000 ms sobre las peticiones de bandeja, derivación, recepción y devolución
(etiqueta `sc008:si`, y una por una con `operacion:…`) y 0 % de errores. Los 409 esperados por
concurrencia se cuentan aparte (`esperado_409`) y el 403 del voucher de un área de conocimiento
(QS-25) lleva la etiqueta `esperado:403` y el contador `esperado_403_voucher`. La precarga no
genera eventos: la integridad del historial no se evalúa en esa base.
