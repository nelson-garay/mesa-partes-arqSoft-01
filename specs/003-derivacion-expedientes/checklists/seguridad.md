# Revisión de seguridad (T161)

**Fecha**: 2026-12-09 · **Alcance**: 003-derivacion-expedientes (rutas `/derivacion/*`, acceso por
expediente, documento de la derivación, historial), sobre el repositorio. Cada punto indica cómo
se comprobó. `[x]` es un punto comprobado; `[ ]` es un punto **pendiente**, con el motivo. Los
puntos de [001](../../001-base-administracion/checklists/seguridad.md) (cabeceras, `trust proxy`,
cookie de sesión) y de [002](../../002-recepcion-expedientes/checklists/seguridad.md) (archivos
recibidos) siguen vigentes.

> Esta revisión se hizo **leyendo el código y las pruebas**. **Actualización 2026-12-09 (T165, parte
> automática):** el desarrollador entregó la corrida final de integración, contrato y E2E, en verde,
> en su laptop (cifras en [validacion.md](../validacion.md)). Por eso los puntos que solo esperaban
> esas pruebas pasan a `[x]`. Siguen `[ ]` los que dependen de una decisión o de una comprobación
> manual.

## Acceso por expediente en cada ruta

- [x] **Todas las rutas exigen sesión y un rol del personal.** Las 12 rutas de
      [`derivacion.routes.ts`](../../../backend/src/modules/derivacion/presentation/derivacion.routes.ts)
      pasan por `requerirRol('OPERADOR_MESA_PARTES', 'USUARIO_AREA', 'DIRECCION_GENERAL')` (lectura
      del código); el Administrador del sistema queda fuera.
- [x] **Una derivación vigente es la única llave de acceso a datos y documentos de un área**
      (FR-026). El código centraliza la regla en `ConsultaAcceso`/`acceso-area.ts` y la usan las
      rutas de detalle, descarga, recepción y devolución. Lo comprueban, en verde en la corrida del 2026-12-09:
      int. `acceso` ("otra área no ve, no confirma ni descarga, y cada intento queda registrado"),
      `consulta-acceso`, `voucher`, `devolucion` ("otra área no devuelve") y e2e `derivacion-acceso`.
      Marcado `[x]` con la corrida automática del 2026-12-09 (T165, parte automática).
- [x] **Mesa de Partes no descarga documentos de un expediente ya derivado sin devolución
      vigente** (SC-006, research D6). Lo comprueban e2e `derivacion-acceso` ("tras derivar ve
      datos y lista, y no puede descargar") e int. de la 002 afectada. En verde en la corrida del 2026-12-09.
- [x] **El voucher no se entrega a un área solo de conocimiento** (QS-25). int. `voucher`
      (3 pruebas) y la corrida k6 (1 349 respuestas 403 esperadas, sin ningún acceso concedido:
      el contador de errores quedó en 0). La parte de k6 está medida; las de integración,
      en verde en la corrida del 2026-12-09.
- [x] **Un expediente inexistente responde 404 sin pedir datos del administrado.** Lectura de
      `consultar-recorrido` y su prueba (int. `enviados-recorrido`, en verde en la corrida del 2026-12-09; la unitaria
      `enviados-y-recorrido.use-cases` está en verde).

## Denegaciones auditadas

- [x] **Cada denegación registra `ACCESO_DENEGADO` con el motivo.** `acceso-area.ts` (línea 55 y
      siguientes) y `derivar-expediente.use-case.ts` lo registran con `detalle.motivo` igual al
      código del error (lectura del código y unitarias en verde).
- [x] **La denegación se conserva aunque la operación se revierta.** Se registra fuera de la
      transacción que falla. int. `acceso` y `derivar-area` ("…y queda registrado"), en verde en la
      corrida del 2026-12-09.
- [x] **El Administrador del sistema recibe 403 + `ACCESO_DENEGADO` en las rutas del área**
      (QS-24): comprobación por lectura de las rutas; su prueba (`acceso`) está en verde en la corrida del 2026-12-09,
      por lo que el punto en ejecución queda en la corrida de T165.

## CSRF y rol

- [x] **CSRF una sola vez y de forma global.** [`aplicacion.ts`](../../../backend/src/aplicacion.ts)
      aplica `proteccionCsrf` a todo `/api/v1` antes de las rutas (línea 163), de modo que las
      rutas de derivación quedan cubiertas sin repetir la comprobación (lectura del código). El
      contrato envía el encabezado en sus peticiones (`CSRF` de
      `derivacion.contract.test.ts`).
- [x] **Una escritura de derivación sin `X-Requested-With: mesa-partes` y `Origin` correcto se
      rechaza (403 `CSRF_RECHAZADO`) y no llega al controlador.** unit.
      [`csrf-rutas.test.ts`](../../../backend/tests/unit/derivacion/csrf-rutas.test.ts): monta la
      protección con las rutas reales de `/derivacion/*` y comprueba las 4 rutas de escritura
      (derivar, adjuntos, recepción, devolución) con 5 combinaciones de cabeceras incorrectas; en
      verde. Nació **verde** (la protección ya existía); se comprobó que falla quitando el
      middleware (20 de 23 pruebas en rojo). La versión contra Postgres, que además comprueba que no
      se registra nada, está en `integration/derivacion/seguridad.test.ts` (en verde en la corrida del 2026-12-09).
- [x] **Los roles son los del personal; no hay ruta con rol del administrado.** Lectura de
      `derivacion.routes.ts`.

## Inmutabilidad

- [x] **Una derivación no se modifica ni se borra, ni por la aplicación ni por el dueño de la
      tabla** (FR-006, FR-029). Disparadores de la migración 008/009; los comprueba int.
      `migracion` ("la aplicación no cambia ninguna columna fuera de las de estado, ni borra",
      "tampoco el dueño: los disparadores lo impiden"). En verde en la corrida del 2026-12-09. Además, las operaciones
      de la entidad devuelven instancias nuevas (unit. `derivacion`, en verde).
- [x] **Las transiciones inválidas están prohibidas en el dominio.** unit. `derivacion` y
      `dominio-base` en verde.
- [x] **La marca `derivado_en` del expediente se fija una sola vez** (research D1); int.
      `migracion`/`derivar-ingreso`, en verde en la corrida del 2026-12-09, y comprobación manual del quickstart §3.

## Documento de la derivación

- [x] **Se guarda de solo lectura, con su huella SHA-256 y ligado a la operación.** int.
      `documento-derivacion`, en verde en la corrida del 2026-12-09.
- [x] **Un archivo alterado se detecta al entregarlo y en la verificación periódica** (FR-033).
      unit. del caso de uso en verde; int. `acceso` ("DOCUMENTO_ALTERADO") y
      `recepcion/verificar-documentos-derivacion`, en verde en la corrida del 2026-12-09.
- [x] **El adjunto de otro usuario no se puede usar.** Lectura del caso de uso; su prueba (int.
      `documento-derivacion`: "el adjunto de otro usuario … 409 ADJUNTO_NO_DISPONIBLE") está sin
      ejecutar.
- [x] **El almacén es el de Recepción, a través de un puerto** (`archivos.port.ts`, ADR-012): la
      derivación no guarda ni valida archivos por su cuenta; usa `subirTemporal`, `confirmar`,
      `descartar` y `leerVerificado` del módulo de Recepción (lectura del código).
- [x] **El adjunto pasa por las mismas validaciones de contenido de la 002.** `subirTemporal` de
      la derivación llama a `SubirAdjuntoUseCase` de Recepción (`recepcion.module.ts`, bloque
      `archivos`), que ejecuta `validador.validar(contenido)` (tipo real, contenido activo,
      límites). Lectura del código. No hay una prueba de **derivación** con un PDF de contenido
      activo; la cubre la unitaria `validador-documento.test.ts` de la 002 (en verde) y se propone
      una de contrato para `POST /derivacion/adjuntos` (informe de análisis, severidad Baja).

## Eventos y registros sin datos personales

- [x] **Los eventos de la 003 llevan identificadores y enumeraciones, no datos del
      administrado.** Lectura de [`derivar-expediente.use-case.ts`](../../../backend/src/modules/derivacion/application/derivar-expediente.use-case.ts):
      `derivacionId`, `operacionId`, áreas, finalidad, `huella`, `politica`;
      y de `descargar-documento-derivacion.use-case.ts` (`documentoId`, `ruta`, `faltante`).
- [x] **Ningún evento de la 003 lleva datos del administrado.** unit.
      [`eventos-sin-datos-personales.test.ts`](../../../backend/tests/unit/derivacion/eventos-sin-datos-personales.test.ts):
      recorre derivar con documento, confirmar, devolver y un intento denegado, y exige claves de
      una lista cerrada por acción, ningún texto libre salvo el motivo de la devolución y ningún dato
      del administrado ni indicaciones; en verde (nació **verde**; se incluye una prueba que
      comprueba que el chequeo detecta un evento que filtra datos). Contra Postgres:
      `integration/derivacion/seguridad.test.ts` (en verde en la corrida del 2026-12-09).
      La prueba con base real encontró un desajuste de la **lista de la prueba** (no del código):
      `INGRESO_REVISADO` lleva `revisadoEn` y `origen: 'DERIVACION'`, claves legítimas sin datos
      personales que la lista no incluía; se corrigió y la corrida final quedó en verde.
- [x] **FR-008: derivar no altera lo presentado.** Prueba de integración
      `seguridad.test.ts` (foto del expediente, del administrado y de los documentos antes y después
      de las cuatro historias): escrita completa, en verde en la corrida del 2026-12-09 hasta T165.
- [x] **El motivo de la devolución es texto libre y queda en el historial inmutable: riesgo
      aceptado (2026-12-09).** El responsable decidió no cambiar el diseño (FR-028 exige guardar el
      motivo). Mitigaciones: tiene límite de 2000 caracteres en el backend (esquema, entidad y
      contrato) y en el formulario (`maxLength`, con prueba), y el diálogo de devolución avisa de
      forma visible "No escriba datos personales: este texto queda en el historial." (con prueba de
      componentes). **Riesgo residual**: el aviso no impide que alguien escriba datos personales,
      que no podrían borrarse; se mitiga con la capacitación del personal (README, sección de
      derivación). Las indicaciones de la derivación son también texto libre, no van al historial.
- [x] **El registro de la aplicación (pino) no recibe datos del administrado de la 003.** El
      módulo no tiene un `logger` propio ni escribe con `logger.*` (búsqueda en
      `backend/src/modules/derivacion/`: 0 coincidencias). Los errores pasan por el manejador
      global, que ya excluye los cuerpos de la petición (001).
- [ ] **Revisión de los registros de una corrida E2E** para confirmar que no aparecen nombres,
      correos ni contenido: requiere el sistema levantado; **PENDIENTE** (T165).

## Dependencias

- [x] **`npm audit`, 2026-12-09 (corregido).** Frontend: 0. E2E: 0. Backend: **24 moderadas, 0
      altas, 0 críticas**: 22 son solo de desarrollo (`jest`, `testcontainers` y su cadena) y **2
      son de producción** (`glob` y `minimatch`, por `node-pg-migrate`, que solo usa el comando
      `npm run migrar`, no el servidor). **No son solo de desarrollo.** 0 altas también con
      `--omit=dev --audit-level=high` (el umbral de la CI). El arreglo automático degrada
      `testcontainers` con ruptura: **no se aplicó**. Una versión anterior de esta lista decía "2
      moderadas" a secas: era un error de lectura.
- [ ] **Decidir qué hacer con las 2 moderadas de producción** (`node-pg-migrate`): aceptarlas hasta
      actualizar la herramienta, o actualizarla. Las mismas de la 002; ninguna entró con la 003.
- [ ] **`gitleaks`** no se ejecutó en esta pasada; **PENDIENTE**.
- [x] **Sin dependencias nuevas.** La 003 no añade paquetes al backend, el frontend ni `e2e/`
      (no se tocaron los `package.json` para ella).

## Concurrencia y consistencia

- [x] **Bloqueo por expediente, restricciones y claves de idempotencia.** Un candado asesor por
      expediente y claves únicas de la migración (lectura del código y de `migracion.test.ts`).
- [x] **Ninguna carrera deja estados cruzados ni registros duplicados** (SC-007). int.
      `concurrencia` (8 casos) y `atomicidad` (3 casos), en verde en la corrida del 2026-12-09.

## Resumen

| Estado | Puntos |
|---|---|
| Comprobados por lectura del código y pruebas en verde | los marcados `[x]` |
| Con prueba de integración o E2E, en verde el 2026-12-09 | acceso por expediente, auditoría de denegaciones, inmutabilidad, documento, concurrencia |
| Sin prueba específica (se proponen) | CSRF en una ruta de derivación; eventos sin datos personales |
| Decisión pendiente | vulnerabilidades moderadas de producción del backend (`node-pg-migrate`) |
