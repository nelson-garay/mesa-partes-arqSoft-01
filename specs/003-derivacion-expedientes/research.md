# Investigación y decisiones: Derivación interna de expedientes

**Fecha**: 2026-12-08 · **Plan**: [plan.md](plan.md) · **Spec**: [spec.md](spec.md)

Cada decisión tiene el formato **Decisión / Justificación / Alternativas descartadas**. Ninguna
cambia ADR-001 a ADR-014. La única decisión con alcance arquitectónico (D5) se propone como
**ADR-015**.

No quedan `NEEDS CLARIFICATION`: la especificación se clarificó el 2026-12-08. Lo que depende del
instituto (nombres de estados, plazos, docentes, valores configurables) se marca **[PENDIENTE]** y
no bloquea el diseño.

## Tabla inicial: tecnología

No hay dependencias nuevas. Derivación usa lo que ya está en 001 y 002: Express 5, `pg`, `zod`,
`node-pg-migrate`, `pino`, React 19 y, para el documento de derivación, el validador y el almacén
de Recepción (D9). Tampoco hay contenedores nuevos (Principio VI).

---

## D1. Dónde viven los datos y cómo se habla con Recepción

**Decisión**:

- Esquema nuevo `derivacion`, propiedad del módulo Derivación, con las tablas `operacion`,
  `derivacion` y `documento_derivacion` ([data-model.md](data-model.md)).
- Derivación **no lee** las tablas de `recepcion` (regla 3 del C4 nivel 3). Obtiene los datos del
  expediente por el `index.ts` de Recepción: `obtenerResumen`, `resumenesPorIds` (en lote, para
  las bandejas), `detalleParaPersonal` y `descargarDocumento`.
- La marca **"ya derivado por Mesa de Partes"** la guarda Recepción en su propia tabla: columnas
  `derivado_en` y `derivado_por` de `recepcion.expediente`, que se fijan **una sola vez**, igual que
  `revisado_en`. Derivación la pide con `expedientes.marcarDerivado(id)` dentro de su transacción.
- No hay claves foráneas entre esquemas. Derivación copia en cada fila solo datos no personales:
  `expediente_id` y `expediente_codigo`.

**Justificación**:

- La lista de "expedientes por derivar" (FR-012) es un filtro de la bandeja de Recepción. Con una
  columna propia y un índice parcial (`WHERE derivado_en IS NULL`) se resuelve sin leer otro
  esquema y sin una proyección duplicada.
- Fijar `derivado_en` una sola vez con un `UPDATE … WHERE derivado_en IS NULL` sirve también de
  barrera contra dos operadores que derivan el mismo ingreso a la vez (D2).
- No se copian datos personales del administrado en `derivacion` (Ley N.° 29733): el nombre se pide
  a Recepción por lote para cada página de la bandeja (D7).

**Alternativas descartadas**:

- **Consultas SQL que unen `recepcion` y `derivacion`**: rompen la regla 3 del monolito modular.
- **Una tabla `derivacion.expediente` alimentada por Recepción al registrar**: obliga a cambiar el
  registro de la 002 (camino crítico de SC-008) y a migrar los expedientes existentes.
- **Pedirle a Derivación los ids derivados al paginar la bandeja de Recepción**: rompe la paginación
  y el total con 180 000 expedientes (AC06).
- **Copiar el nombre del administrado en `derivacion`**: duplica datos personales.

## D2. Concurrencia: dos personas sobre la misma derivación o el mismo expediente

**Problema**: confirmar y devolver a la vez, dos operadores que derivan el mismo ingreso, o dos
derivaciones de atención simultáneas cuando FR-017 solo admite una. Algunas reglas abarcan
**varias filas** (por ejemplo, "como máximo una derivación de atención vigente por expediente").

**Decisión**: tres capas, en la misma transacción (ADR-011).

1. **Bloqueo por expediente**: cada caso de uso que cambia derivaciones toma primero
   `pg_advisory_xact_lock` con una clave derivada del `expediente_id`. Lo hace el repositorio
   (`bloquearExpediente(id)`), de modo que el dominio no conoce PostgreSQL. El bloqueo se libera
   solo al confirmar o revertir.
2. **Cambio de estado condicional**: `UPDATE … SET estado = $nuevo WHERE id = $id AND estado =
   $esperado`. Si no afecta ninguna fila, el caso de uso responde **409 `DERIVACION_CAMBIO_ESTADO`**
   con el estado actual, sin crear nada.
3. **Índices únicos como última barrera**:
   - `UNIQUE (devuelve_id)`: una derivación se devuelve una sola vez;
   - `UNIQUE (operacion_id, area_destino_id)`: no se repite un área en una derivación múltiple;
   - la marca `derivado_en` de Recepción (D1).

El doble clic lo resuelve la **`Idempotency-Key`** de las acciones que crean registros (derivar y
devolver), como en la 002 (research D8 de 002): la misma clave del mismo usuario devuelve el
resultado ya registrado.

**Justificación**:

- El bloqueo por expediente protege las reglas que abarcan varias filas sin reintentos y sin
  frenar a otros expedientes. La espera es mínima: la transacción es corta, y el historial ya
  serializa las escrituras con su cadena de huellas (001).
- El `UPDATE` condicional deja la regla clara en el repositorio y funciona aunque falte el
  bloqueo, por ejemplo en una ruta nueva olvidada.

**Alternativas descartadas**:

- **Columna de versión (bloqueo optimista)**: protege una fila, pero no las reglas entre filas
  (FR-017) y obliga a reintentar.
- **Aislamiento `SERIALIZABLE`**: exige reintentar cada transacción ante un fallo de
  serialización, en todos los casos de uso y también en los de Historial.
- **`SELECT … FOR UPDATE` sobre la fila del expediente**: esa fila es de Recepción (regla 3).
- **Índice único parcial "una atención vigente por expediente"**: FR-017 es configurable, así que
  un índice fijo no sirve.

## D3. Una sola transacción para devolver y para derivar cerrando la anterior

**Decisión**: devolver (FR-021), derivar cerrando la derivación del área (FR-018) y derivar un
ingreso marcándolo como revisado (FR-032) son **un solo caso de uso** dentro de
`uow.ejecutar(...)` (ADR-011). Por ejemplo, para devolver:

1. Se bloquea el expediente (D2).
2. Se validan las reglas en la entidad.
3. Se registra la operación con su clave de idempotencia.
4. La original pasa a DEVUELTA con un `UPDATE` condicional.
5. Se inserta la nueva derivación, con `es_devolucion = true` y `devuelve_id`.
6. Se registra el evento `DERIVACION_DEVUELTA`.

Si cualquier paso falla, no queda nada: ni el cierre, ni la nueva, ni el evento.

La relación entre las dos filas queda guardada en ambas: `cerrada_por_derivacion_id` en la
original y `devuelve_id` en la nueva. Así el recorrido se reconstruye sin leer el historial.

**Justificación**: es la unidad de trabajo aprobada, y Recepción ya la comparte con Historial y
Notificaciones. Las llamadas a Recepción (`marcarRevisadoSiFalta`, `marcarDerivado`) se unen a la
misma transacción porque `uow.ejecutar` reutiliza la que está abierta.

**Alternativas descartadas**:

- **Dos llamadas con compensación**: si la segunda falla, la original queda cerrada sin
  devolución. Viola FR-021 y el Principio I.
- **Una cola o una tabla de salida**: ya descartadas en ADR-011.
- **Un procedimiento almacenado**: saca la regla del dominio (ADR-002) y dificulta las pruebas.

## D4. Inmutabilidad de los datos de una derivación (FR-006)

**Decisión**: igual que `recepcion.expediente` en la 002.

- **Permisos**: `app_mesa_partes` tiene `SELECT` e `INSERT` sobre `derivacion.*`, y `UPDATE` **solo**
  sobre las columnas de estado: `estado`, `recibida_en`, `recibida_por`, `cerrada_en`,
  `cerrada_por` y `cerrada_por_derivacion_id`. No tiene `DELETE` ni `TRUNCATE`.
- **Disparador `proteger_derivacion`**:
  - rechaza cualquier cambio en otra columna;
  - solo admite las transiciones PENDIENTE_RECEPCION → RECIBIDA, PENDIENTE_RECEPCION | RECIBIDA →
    DEVUELTA y RECIBIDA → DERIVADA;
  - exige que los datos de recepción y de cierre se fijen una sola vez;
  - prohíbe `DELETE` y `TRUNCATE`.
- `documento_derivacion` y `operacion` son solo de inserción, con su disparador.
- La entidad `Derivacion` del dominio aplica las mismas transiciones. El disparador es la defensa
  en profundidad, por si un error de código o un acceso directo a la base las saltara.

**Justificación**: es el patrón que ya funciona en 001 y 002, y se prueba en las pruebas de
migraciones. Con el estado en la misma fila, la bandeja se resuelve con un índice simple.

**Alternativas descartadas**:

- **Una tabla de cambios de estado, solo de inserción, con el estado actual calculado**: la bandeja
  necesitaría "el último estado de cada derivación" en cada consulta. Además, el historial ya
  guarda cada cambio, con su huella.
- **Confiar solo en el dominio**: un `UPDATE` directo cambiaría datos que valen como prueba.

## D5. Acceso del área solo mientras tiene una derivación vigente (FR-026) → ADR-015

**Problema**:

- ADR-004 autoriza **por rol y área**, pero FR-026 pide autorizar **por expediente**: un área ve
  los datos del administrado y los documentos solo mientras tiene una derivación vigente sobre él.
- La regla la necesitan las rutas de Derivación y también las de Recepción (Mesa de Partes, D6).
  Más adelante la necesitarán las de Observaciones (004) y Respuestas (005).
- Recepción no puede importar Derivación, porque Derivación ya importa Recepción y se formaría un
  ciclo.

**Decisión (ADR-015)**:

- **Derivación es la única fuente de la regla de acceso por expediente.** Expone en su `index.ts`
  una `ConsultaAcceso` de solo lectura:
  - `accesoDeArea(expedienteId, areaId)` → `{ datos, documentos, motivo }`;
  - `tieneDerivacionVigente(expedienteId, areaId)`.
- Esa consulta se crea con `crearConsultaAcceso(pool)`, que solo necesita el pool, y existe
  **antes** de crear Recepción.
- **Recepción define su propio puerto** `AccesoDocumentos` (inversión de dependencias).
  `aplicacion.ts` le inyecta la consulta de Derivación. No hay `import` de Recepción hacia
  Derivación, así que dependency-cruiser (`sin-ciclos`, `modulos-por-index`) sigue en verde.
- La regla se evalúa **en cada petición**, con el área vigente del usuario (FR-013 de 001), sobre
  el índice parcial de derivaciones vigentes. No se guarda en la sesión ni en la caché.
- Cada denegación registra `ACCESO_DENEGADO` con `motivo: SIN_DERIVACION_VIGENTE` y responde 403.
- **Voucher (clarificación 4, FR-013), decidido el 2026-12-08**: el voucher (documento de clase
  `VOUCHER` de la 002) y la constancia "recibido sin voucher" **solo se muestran y se descargan
  con una derivación vigente de ATENCION** del área del usuario.
  - `Acceso` agrega `voucher: boolean`, que es verdadero solo si el área tiene sobre el
    expediente una derivación vigente con finalidad `ATENCION`.
  - Con solo derivaciones de conocimiento vigentes, el detalle del área omite los documentos
    `VOUCHER` y el campo `sinVoucher`, y la descarga de un voucher responde **403
    `VOUCHER_SOLO_ATENCION`** y registra `ACCESO_DENEGADO` con ese motivo.
  - Mesa de Partes no cambia: sigue la regla de D6 en sus rutas de Recepción.
  - Se descarta filtrar en el frontend (no es una barrera, Principio IV) y una ruta aparte para
    el voucher (duplica la descarga).

**Justificación**:

- La regla depende del estado de las derivaciones, que cambia de un momento a otro. Calcularla en
  cada petición evita que un acceso siga abierto después de devolver o derivar.
- Una sola fuente evita que la 004 y la 005 copien la regla con diferencias.
- El costo es una consulta indexada por petición.

**Alternativas descartadas**:

- **Una tabla de permisos (ACL) por expediente y área**: es un segundo registro que hay que
  mantener sincronizado en cada derivación, devolución y cierre; un desfase abriría accesos.
- **Calcular el acceso al iniciar sesión o guardarlo en Redis**: se desactualiza en cuanto cambia
  una derivación. Además, Redis es prescindible (ADR-006).
- **Que Recepción consulte las tablas de Derivación**: rompe la regla 3.
- **Mover las rutas de Mesa de Partes a Derivación**: reescribe rutas aprobadas en la 002 sin
  necesidad.
- **Controlarlo solo en el frontend**: no es una barrera de seguridad (Principio IV).

## D6. Acceso de Mesa de Partes a datos y documentos (FR-026, clarificación B)

**Decisión**:

- **Datos del expediente y recorrido: siempre.** `GET /recepcion/expedientes/{id}` sigue igual,
  con un campo nuevo `documentosDisponibles`, y el recorrido sale de
  `GET /derivacion/expedientes/{id}/recorrido`.
- **Contenido de los documentos**: el operador puede descargar si se cumple una de dos condiciones:
  - el expediente **no está derivado** (`derivado_en IS NULL`);
  - su área tiene una **devolución vigente** sobre el expediente: `tieneDerivacionVigente`,
    porque una devolución que llega a Mesa de Partes tiene como destino el área del operador.

  En otro caso, `GET /recepcion/expedientes/{id}/documentos/{documentoId}` responde
  **403 `DOCUMENTOS_NO_DISPONIBLES`** y registra `ACCESO_DENEGADO`.
- **Lista de documentos** (nombre, clase, tamaño y huella): **sigue visible**, porque el cargo que
  Mesa de Partes reimprime (FR-016 y caso límite de 002) ya la contiene. Lo que se restringe es
  descargar el contenido. **Confirmado por el responsable el 2026-12-08** (D16): es la lectura
  correcta de "los documentos, solo mientras…". Ocultar también la lista habría obligado a
  quitarla del cargo reimpreso, lo que contradice FR-016 de 002.
- No hace falta un "área de Mesa de Partes" especial: se usa el área vigente del operador.
  *Supuesto: todo el personal de Mesa de Partes está en una misma área*, como el resto del sistema
  supone para cada área.

**Justificación**: aplica la clarificación B con el menor cambio en la 002. Solo cambia la
descarga y se agrega un campo.

**Alternativas descartadas**:

- **Ocultar la lista**: rompe la reimpresión del cargo.
- **Una ruta nueva de descarga para Mesa de Partes**: duplica la 002.
- **Marcar los documentos como no disponibles en la base**: la disponibilidad cambia con las
  devoluciones; se calcula.

## D7. Bandeja por área, enviados e índices (FR-009, FR-010, FR-031, AC06)

**Decisión**:

- **Bandeja**: filas de `derivacion.derivacion` con `area_destino_id = área del usuario`.
  - Vista por defecto (FR-010): derivaciones `PENDIENTE_RECEPCION` y las de atención `RECIBIDA`.
    Las de conocimiento `RECIBIDA` solo se ven con el filtro "todas".
  - Orden: de la más antigua a la más reciente.
  - Índices:
    - `derivacion_bandeja_vigente (area_destino_id, creada_en) WHERE estado IN
      ('PENDIENTE_RECEPCION','RECIBIDA')`, para la vista por defecto;
    - `derivacion_bandeja (area_destino_id, estado, finalidad, creada_en)`, para los filtros.
- **Enviados**: `area_origen_id = área del usuario`, de la más reciente a la más antigua, con el
  índice `derivacion_enviados (area_origen_id, creada_en DESC)`.
- **Búsqueda por código**: índice `derivacion_por_codigo (expediente_codigo)`.
- **Acceso y recorrido**: `derivacion_por_expediente (expediente_id, creada_en)` y el parcial
  `derivacion_vigente_por_area (expediente_id, area_destino_id) WHERE estado IN vigentes`.
- **Datos del administrado**: los nombres de cada página (como máximo 50 filas) se piden a Recepción
  en **una** llamada, `resumenesPorIds(ids)`, solo para las derivaciones **vigentes**. Las
  cerradas se muestran sin nombre (FR-009, FR-026). En enviados nunca se piden.
- **Paginación** por número de página y tamaño (máximo 50), como la bandeja de la 002.
- Listar la bandeja **no** registra un evento, igual que en la 002. Sí se registran abrir el
  detalle y descargar (FR-028).

**Justificación**: cada vista usa su propio índice. Pedir los nombres por lote hace dos consultas
por página, sin cruzar esquemas y sin copiar datos personales.

**Alternativas descartadas**:

- **Una vista materializada por área**: hay que refrescarla, y entre refrescos mostraría estados
  viejos.
- **Paginación por cursor**: es más eficiente con volúmenes enormes, pero la bandeja de un área
  tiene pocas decenas de filas vigentes. Se mantiene la forma de la 002.

## D8. Reglas configurables (FR-015, FR-016, FR-017, FR-024, FR-030)

**Decisión**: variables de entorno validadas con `zod` en `src/shared/config.ts`, como
`FECHA_PRESENTACION_MODO` en la 002. Se leen al arrancar y se pasan al dominio como
`PoliticaDerivacion`:

| Requisito | Variable | Valor inicial | Efecto |
|---|---|---|---|
| FR-015 | `DERIVACION_CONOCIMIENTO_CONFIRMA` | `true` | Con `false`, las derivaciones de conocimiento no figuran como pendientes en la vista por defecto y confirmarlas es opcional; siguen siendo PENDIENTE_RECEPCION hasta que alguien confirme. Nunca se marca una recepción que nadie hizo |
| FR-016 | `DERIVACION_CONOCIMIENTO_DERIVA` | `false` | Con `true`, una derivación de conocimiento RECIBIDA también habilita derivar (solo para conocimiento, para no crear una atención desde un área que no atiende) |
| FR-017 | `DERIVACION_ATENCION_SIMULTANEA` | `false` | Con `false`, como máximo una derivación de atención vigente por expediente, comprobada bajo el bloqueo de D2 |
| FR-024 | `DERIVACION_CLASES_COMUNICACION` | `OFICIO,DOCUMENTO_EXTERNO` | Clases de "fuera del catálogo" que admiten derivación múltiple |
| FR-030 | `DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS` | `false` | Solo se admite `false`. Con `true` el backend **no arranca** y explica que falta definir cómo se comprueba que un expediente está completo **[PENDIENTE]**: el catálogo guarda los requisitos como texto y no hay una relación entre requisito y documento |

Cada evento `EXPEDIENTE_DERIVADO` guarda en su detalle los valores de política que aplicó, para
reconstruir por qué se permitió.

**Justificación**:

- Se cambian sin tocar el código (AC07) y son el mismo mecanismo que ya conoce TI (README).
- Son pocas reglas, que cambian rara vez y por decisión institucional. No justifican una pantalla
  de administración.

**Alternativas descartadas**:

- **Una tabla de parámetros editable por el administrador**: exige una pantalla, sus eventos y su
  caché, sin que la spec lo pida. Puede llegar después mediante una spec.
- **Constantes en el código**: obligan a desplegar una versión nueva para cada cambio (AC07).
- **Implementar `true` en FR-030 con una heurística** (por ejemplo, "al menos un documento por
  requisito"): inventaría una regla (Principio III).

## D9. Documento de derivación (FR-005)

**Decisión**:

- La subida usa el flujo de adjuntos de la 002, a través del `index.ts` de Recepción:
  - `archivos.subirTemporal(archivo, usuarioId)` valida con las reglas de FR-007 a FR-009 de 002 y
    lo deja en `temporal/`;
  - `archivos.confirmar(temporalId)`, dentro de la transacción de la derivación, lo pasa a
    `documentos/` con `link` y devuelve la ruta, la huella y los metadatos (ADR-012).
- Ruta nueva `POST /derivacion/adjuntos`, abierta a los tres roles del personal que deriva. La de
  la 002, `/recepcion/adjuntos`, es solo para el operador.
- Los metadatos van en `derivacion.documento_derivacion`, ligados a la **operación**: en una
  derivación múltiple, un documento sirve a todos sus destinos.
- La descarga usa `archivos.leerVerificado`, que comprueba la huella antes de entregar
  (research D2 de 002), y registra `DOCUMENTO_DESCARGADO` con `origen: DERIVACION`.
- Pueden descargarlo el área de origen y cualquier área destino de esa operación, **mientras su
  derivación esté vigente** (FR-026), y Mesa de Partes con las reglas de D6.

**Justificación**: el volumen y la validación de archivos tienen un solo dueño (ADR-012). No se
duplica el validador de PDF ni el de ZIP.

**Alternativas descartadas**:

- **Mover el almacén y el validador a `src/shared/`**: cambia el código de la 002 sin necesidad y
  saca de un módulo la lógica de negocio de los adjuntos.
- **Un almacén propio de Derivación**: duplica la lógica y abre una segunda vía de escritura al
  volumen.
- **Guardar el documento como un documento más del expediente**: confunde lo que presentó el
  administrado con lo que adjuntó el personal, y cambia la lista del cargo (FR-016 de 002).

## D10. Rutas, roles y dónde vive cada regla

**Decisión**:

- Todas las rutas nuevas van bajo `/api/v1/derivacion/*`, después de la autenticación y del cambio
  obligatorio de contraseña, con CSRF global, igual que `/recepcion/*`.
- `requerirRol('OPERADOR_MESA_PARTES', 'USUARIO_AREA', 'DIRECCION_GENERAL')` en todas. El
  Administrador del sistema queda fuera (FR-001).
- Las reglas que dependen del área y del expediente (FR-001, FR-007, FR-016, FR-017, FR-018,
  FR-019, FR-023, FR-024) están en el **dominio**: la entidad `Derivacion` y el servicio
  `PoliticaDerivacion`. Cuando el caso de uso las incumple:
  - responde **403** si no hay permiso sobre el expediente, y registra `ACCESO_DENEGADO`;
  - responde **409** si una regla de estado lo impide;
  - responde **400** si faltan datos o son inválidos.
- **Mesa de Partes no devuelve** (Principio V, SC-005 de 002): el dominio rechaza devolver una
  derivación cuyo destino es el área de un operador que actúa con el rol Operador de Mesa de
  Partes. Su salida es volver a derivar (FR-021).
- **Dirección** no tiene un permiso aparte (clarificación 1A): se trata como cualquier área.

Las 12 rutas nuevas y los cambios en 3 rutas de la 002 están en
[contracts/openapi.yaml](contracts/openapi.yaml).

**Justificación**: sigue la estructura de la 002 y el diseño de módulos. El rol abre la puerta; el
expediente y el área deciden la acción.

**Alternativas descartadas**:

- **`/api/v1/expedientes/{codigo}/derivaciones`, del diseño original**: con varias derivaciones por
  expediente, la recepción y la devolución actúan sobre **una derivación**, por su id. Se mantiene
  la parte por expediente para derivar y para el recorrido, y se ajusta el diseño en `docs/`.
- **Un rol nuevo "Mesa de Partes como área"**: los cuatro roles de 001 son fijos (FR-011 de 001).

## D11. Estados y sus nombres [PENDIENTE]

**Decisión**:

- Se implementan los cuatro estados propuestos en la spec: PENDIENTE_RECEPCION, RECIBIDA,
  DEVUELTA y DERIVADA.
- Los valores técnicos van en `estado-derivacion.ts` y en el `CHECK` de la base. Las **etiquetas**
  visibles ("Pendiente de recepción", "Recibida", "Devuelta", "Derivada") están en un único
  archivo del frontend, `etiquetas-derivacion.ts`.
- Si el instituto valida otros nombres, cambiar la etiqueta solo toca ese archivo. Cambiar el
  valor técnico requiere una migración que reemplace el `CHECK` y actualice las filas, y su
  evento correctivo según el Principio I.

**Justificación**: separar el valor técnico de la etiqueta abarata el cambio más probable, que es
el nombre que ve el usuario.

## D12. Historial (Principio I, FR-028)

**Decisión**: los eventos se registran sobre la entidad `EXPEDIENTE`, con el código como etiqueta,
para que el recorrido completo esté en un solo lugar. Las acciones nuevas en el catálogo de
Historial son:

| Acción | Cuándo | Detalle |
|---|---|---|
| `EXPEDIENTE_DERIVADO` | Cada derivación, una por destino | `derivacionId`, `operacionId`, `areaOrigenId`, `areaDestinoId`, `finalidad`, `areaSugeridaId` (solo al ingreso), `cierraDerivacionId` (si cerró una como DERIVADA), `politica` |
| `DERIVACION_RECIBIDA` | Confirmación de recepción | `derivacionId`, `areaId` |
| `DERIVACION_DEVUELTA` | Devolución | `derivacionId` (la original), `devolucionId` (la nueva), `motivo` |
| `DOCUMENTO_DERIVACION_INCORPORADO` | Documento adjunto a una operación | `operacionId`, `documentoId`, `huella` |

Se reutilizan acciones que ya existen:

- `INGRESO_REVISADO`, de la 002, con `origen: DERIVACION` (FR-032);
- `EXPEDIENTE_CONSULTADO` y `DOCUMENTO_DESCARGADO`, con `origen: DERIVACION` y el `derivacionId`;
- `ACCESO_DENEGADO`, con `motivo`.

No se agrega un tipo de entidad nuevo. Ningún evento guarda el contenido del documento ni datos
del administrado.

**Justificación**: el operador orienta al administrado leyendo un solo historial por expediente
(HU15).

## D13. Punto de extensión de la firma (FR-025)

**Decisión**: en la 003 **no se agrega ninguna columna** de firma. La 006 podrá asociar una firma
sin cambiar la derivación, por tres razones:

- el `id` de la derivación es estable y sus datos son inmutables (D4);
- el documento de derivación tiene su huella SHA-256;
- el diseño reserva `solicitud-firma.port.ts`, que no se implementa ahora.

La 006 agregará su propia tabla en el esquema del módulo Firma, que referencia
`derivacion.id` y la huella.

**Justificación**: no se reserva nada que la 006 todavía no especifica (Principio III).

**Alternativa descartada**: **una columna `firma_id` desde ahora**. Habría que actualizarla después,
y eso contradice la inmutabilidad (FR-006).

## D14. Revisión al derivar (FR-032)

**Decisión**: `DerivarIngresoUseCase` llama a `expedientes.marcarRevisadoSiFalta(id)` del `index.ts`
de Recepción **dentro de su transacción** y antes de marcar el ingreso como derivado. Ese método
reutiliza `MarcarRevisadoUseCase`: si ya estaba revisado no hace nada, y si no, registra
`INGRESO_REVISADO` con el operador como actor. Si la derivación falla, la revisión se revierte con
ella.

**Alternativa descartada**: **revisar desde la interfaz antes de derivar** (dos peticiones). Si la
segunda falla, el ingreso queda revisado y sin derivar, y FR-032 pide atomicidad.

## D15. Impacto sobre la 002

El detalle (rutas, casos de uso, pruebas y quickstart) está en la sección
**"Impacto en la funcionalidad 002"** de [plan.md](plan.md). En resumen:

- Cambia una regla: descargar un documento de un expediente ya derivado (D6).
- Hay un filtro nuevo en la bandeja (FR-012) y una columna nueva, `derivado_en`, en
  `recepcion.expediente`, con su disparador ajustado.
- Las pruebas existentes de la 002 siguen siendo válidas, porque usan expedientes no derivados:
  ninguna aserción existente cambia. Se tocan 6 archivos de prueba, que agregan casos nuevos, y
  un ayudante de soporte. De ellos, solo `bandeja.use-cases.test.ts` ajusta código existente: sus
  dobles construyen los casos de uso que ahora reciben el puerto `AccesoDocumentos`. La lista está
  en el plan.

## D16. Propuestas confirmadas por el responsable (2026-12-08)

Se confirmaron las cinco propuestas del plan. El aviso de "área sin personal activo" no estaba
entre ellas y sigue como propuesta.

| # | Regla confirmada | Cómo se aplica |
|---|---|---|
| 1 | **RN-03**: el destino es distinto del área de origen | `CHECK` en `derivacion.derivacion` y validación en `PoliticaDerivacion` (409) |
| 2 | **RN-04**: no se deriva un expediente archivado | **Pospuesta a la 005**, donde nace el archivo. En la 003 ningún expediente está archivado: no se implementa, no se prueba y no se agrega ningún campo reservado |
| 3 | **No se desactiva un área con derivaciones que requieren acción** (como destino) | Ver abajo. Alcance decidido el 2026-12-08, **[PENDIENTE]** de validación con el instituto |
| 4 | **No se devuelve a un área desactivada**: 409 `AREA_INACTIVA` | Complementa la regla 3. El área de origen pudo cerrar su derivación como DERIVADA y, sin derivaciones vigentes, desactivarse. Quien debía devolver deriva entonces a otra área |
| 5 | **La lista de documentos sigue visible para Mesa de Partes; la descarga no** | D6, sin cambios de diseño |

**Regla 3: cómo consulta Administración sin formar un ciclo**

- **Problema**: la desactivación vive en Administración (`CambiarEstadoAreaUseCase` de la 001),
  pero las derivaciones vigentes están en el esquema `derivacion`, y Derivación ya importa
  `administracion/index.ts`.
- **Decisión: se amplía ADR-015, sin ADR nueva.**
  - Administración declara su propio puerto `DerivacionesPendientesDeArea.contar(areaId)`.
  - `aplicacion.ts` lo conecta con `ConsultaAcceso.contarPendientesDeAccion(areaId)`, que lee el
    índice parcial de derivaciones vigentes y cuenta solo las que **requieren acción**:
    PENDIENTE_RECEPCION (de cualquier finalidad) y RECIBIDA de ATENCION.
  - **Una derivación de conocimiento ya RECIBIDA no bloquea la desactivación**, pero sigue vigente
    para el acceso (FR-026). Motivo: en la 003 no tiene un cierre propio (solo se devuelve, o se
    deriva si FR-016 lo habilita), y bloquearía el área para siempre. **[PENDIENTE]** de validación
    con el instituto.
  - La consulta ya se crea antes que los módulos con `crearConsultaAcceso(pool)`.
  - Es el mismo patrón de ADR-015, aprobada el 2026-12-08 con este alcance. Su alcance pasa de "regla de
    acceso por expediente" a "Derivación es la única fuente de las derivaciones vigentes, y cada
    módulo que las necesita declara su puerto".
- **Concurrencia**:
  - Desactivar ya bloquea el área con `FOR UPDATE` (research D6 de 001) y ahora cuenta las
    derivaciones vigentes en la misma transacción.
  - Derivar lee las áreas destino con `FOR SHARE` en su transacción, mediante un miembro nuevo de
    `ConsultaAreas`.
  - Una de las dos operaciones espera a la otra. Con `READ COMMITTED`, la segunda ve lo que hizo la
    primera: o la derivación encuentra el área desactivada (409), o la desactivación cuenta la
    derivación nueva (409 `AREA_EN_USO`).
- **Efecto en la 001**: el puerto es una dependencia obligatoria de `CambiarEstadoAreaUseCase`,
  `UsoArea` agrega `derivacionesPendientes`, y el 409 `AREA_EN_USO` agrega esa cantidad. Las pruebas
  unitarias, de integración y de contrato de áreas se ajustan (detalle en el plan, "Impacto en la
  funcionalidad 001").

**Alternativas descartadas**:

- **Una ADR nueva**: repetiría la misma decisión (puerto declarado por quien consume e inyectado
  en `aplicacion.ts`) con otro número.
- **Que Administración importe Derivación**: forma un ciclo, y dependency-cruiser (`sin-ciclos`)
  lo rechaza.
- **Que Administración lea `derivacion.derivacion`**: rompe la regla 3 del C4 nivel 3.
- **Un evento "área desactivada" que Derivación valide después**: llega tarde, porque el área ya
  quedó desactivada con derivaciones que nadie puede confirmar ni devolver.
- **Un contador de vigentes en la tabla de áreas**: es un segundo registro que hay que mantener
  sincronizado en cada derivación, devolución y cierre.
