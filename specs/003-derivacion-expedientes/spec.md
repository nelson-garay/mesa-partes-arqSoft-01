# Especificación de funcionalidad: Derivación interna de expedientes

**Rama de la funcionalidad**: `003-derivacion-expedientes`

**Creada**: 2026-12-08

**Estado**: Aprobada (2026-12-08)

**Entrada**: descripción del usuario: "Derivación interna de expedientes. Parte del estado en que
deja la 002 (expediente revisado por el operador de Mesa de Partes) y cubre solo la derivación
entre dependencias, su recepción y su devolución", con las decisiones del equipo sobre quién
deriva, la finalidad (atención o conocimiento), las bandejas por área, la devolución, la
derivación múltiple, el historial y el punto de extensión de la firma.

**Trazabilidad**: RF12 a RF16, RF32 · HU07 a HU10 · AC01, AC03, AC04, AC05, AC06, AC07 ·
D-02 · DA08 · RN-01 a RN-05 de
[diseño interno de módulos](../../docs/03-diseño-de-software/diseño-interno-de-modulos.md) ·
Principios I, III, IV, V y VII de la constitución · Se apoya en
[001-base-administracion](../001-base-administracion/spec.md) (roles, áreas, catálogo e
historial) y en [002-recepcion-expedientes](../002-recepcion-expedientes/spec.md) (expediente,
documentos, condiciones congeladas y revisión).

## Clarificaciones

### Sesión 2026-12-08

- P: ¿Dirección puede derivar cualquier expediente o solo los que ya recibió? → R: solo los que
  ya recibió, como cualquier área.
- P: Cuando un área que recibió un expediente para atención lo deriva a otra para atención, ¿qué
  pasa con su derivación? → R: se cierra como DERIVADA; si el área debe continuar el trámite, la
  otra se lo deriva de vuelta.
- P: Cuando la derivación de un área se cierra, ¿qué sigue viendo esa área? → R: solo el registro
  de su propia actuación (código, fechas, destino y motivo), sin documentos ni datos del
  administrado.
- P: ¿Dónde se registra la conformidad del voucher? → R: en la funcionalidad 005; en la 003 el
  voucher solo queda visible para el área de atención. Cambia lo que indicaba la 002, que ya
  quedó anotada.
- P: Después de que Mesa de Partes deriva un expediente, ¿qué puede seguir viendo de él? → R:
  siempre ve los datos del expediente y su recorrido; los documentos, solo mientras el expediente
  está por derivar o tiene una devolución vigente en Mesa de Partes.
- P: ¿El área que derivó un expediente puede ver si el área de destino ya confirmó la recepción?
  → R: sí; cada área tiene una vista de "enviados" con las derivaciones que hizo y su estado
  actual (pendiente, recibida con quién y cuándo, o devuelta), sin documentos ni datos del
  administrado.
- P: ¿Un ingreso virtual tiene que estar marcado como revisado antes de que Mesa de Partes pueda
  derivarlo? → R: no; derivar un ingreso virtual no revisado lo marca como revisado en la misma
  operación, y se registran los dos eventos.

## Términos usados

- **Derivación**: el pase de un expediente de un área de origen a **un** área de destino. Una
  derivación múltiple son varias derivaciones registradas en una sola acción.
- **Finalidad**: para qué recibe el área el expediente:
  - **atención**: el área debe actuar sobre el trámite;
  - **conocimiento**: el área solo toma conocimiento.
- **Derivación vigente**: la que está pendiente de recepción o recibida.
- **Derivación cerrada**: la que quedó DEVUELTA o DERIVADA.
- **Personal del área**: usuarios activos asignados a esa área con el rol Usuario de área,
  Dirección General u Operador de Mesa de Partes. Son quienes pueden recibir en ella.
- **Expediente por derivar**: un ingreso registrado, presencial o virtual (revisado o no), que
  todavía no tiene ninguna derivación.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Derivar un ingreso desde Mesa de Partes (Prioridad: P1)

El operador de Mesa de Partes toma un expediente por derivar. El sistema le sugiere el área
destino según el tipo de trámite. El operador la confirma o la cambia, indica la finalidad y las
indicaciones, y deriva. No todo pasa por Dirección: el destino depende del tipo de trámite
(HU07).

**Por qué esta prioridad**: sin la primera derivación ningún expediente sale de Mesa de Partes ni
llega a quien debe atenderlo.

**Prueba independiente**: con un operador, un expediente de un tipo del catálogo y otro de "Otro
documento":

1. Se deriva el primero aceptando el área sugerida.
2. Se deriva el segundo eligiendo el área, porque no hay sugerencia.
3. Se comprueba que cada derivación tiene todos sus datos, queda pendiente de recepción, aparece
   en la bandeja del área destino y tiene su evento en el historial.

**Escenarios de aceptación**:

1. **Dado** un expediente por derivar de un tipo del catálogo, **cuando** el operador abre la
   derivación, **entonces** ve preseleccionada el área destino de las condiciones congeladas del
   expediente.
2. **Dada** un área sugerida, **cuando** el operador la cambia por otra área activa y deriva,
   **entonces** la derivación se registra hacia el área elegida y el historial conserva también
   el área que se había sugerido.
3. **Dado** un expediente "Otro documento (fuera del catálogo)", **cuando** el operador abre la
   derivación, **entonces** no hay área preseleccionada y no puede derivar sin elegirla.
4. **Dado** un ingreso virtual todavía no revisado, **cuando** el operador lo deriva,
   **entonces**, en la misma operación, queda marcado como revisado (FR-026 de 002), deja la
   lista de pendientes de revisión y el historial registra la revisión y la derivación, ambas
   con el operador como actor.
5. **Dada** una derivación sin área destino, sin finalidad o sin indicaciones, **cuando** el
   operador intenta registrarla, **entonces** el sistema no la registra y señala lo que falta.
6. **Dado** un expediente ya derivado por Mesa de Partes y no devuelto, **cuando** un operador
   intenta derivarlo otra vez, **entonces** el sistema lo niega.

---

### Historia de usuario 2 - Ver la bandeja del área y confirmar la recepción (Prioridad: P1)

Cada área tiene su bandeja. Su personal ve los expedientes que le derivaron, con la etiqueta de
atención o conocimiento, abre cada uno y confirma que lo recibió (HU08, HU10, D-02).

**Por qué esta prioridad**: la constancia de recepción es lo que elimina la pérdida de documentos
entre áreas (OB-03). Sin ella la derivación no se puede comprobar.

**Prueba independiente**: tras derivar tres expedientes (dos de atención y uno de conocimiento) a
un área, un usuario de esa área ve los tres con su etiqueta, abre uno, confirma la recepción y
comprueba que cambia de estado y que el historial registra la consulta y la recepción. Un usuario
de otra área no ve ninguno.

**Escenarios de aceptación**:

1. **Dado** un usuario de un área con derivaciones, **cuando** abre su bandeja, **entonces** ve
   solo las de su área, de la más antigua a la más reciente, cada una con el código, el tipo de
   trámite o la clase del documento, el nombre del administrado, el área de origen, la fecha y la
   hora, la finalidad, el estado y si es una devolución.
2. **Dada** una derivación pendiente, **cuando** el usuario la abre, **entonces** ve las
   indicaciones, los datos del expediente y sus documentos (incluido el voucher, si la derivación es para atención), puede
   descargarlos y el historial registra la consulta y cada descarga.
3. **Dada** una derivación pendiente, **cuando** el personal del área destino confirma la
   recepción, **entonces** queda recibida con quién la confirmó, la fecha y la hora del servidor.
4. **Dada** una derivación ya recibida o devuelta, **cuando** alguien intenta confirmarla otra
   vez, **entonces** el sistema no lo permite.
5. **Dado** un usuario de otra área, **cuando** intenta ver o confirmar esa derivación,
   **entonces** el sistema lo niega y registra el intento.

---

### Historia de usuario 3 - Derivar desde un área o desde Dirección (Prioridad: P1)

El área que recibió un expediente para atención, incluida Dirección, lo pasa a otra área con
indicaciones para que el trámite continúe (HU09). Ejemplo real: un trámite ingresa por Mesa de Partes con destino a
Secretaría Académica; si necesita la aprobación de Dirección, Secretaría Académica lo deriva a
Dirección.

**Por qué esta prioridad**: muchos trámites pasan por más de un área; sin esto vuelven al
cuaderno.

**Prueba independiente**: Mesa de Partes deriva a Secretaría Académica; esta confirma y deriva a
Dirección; Dirección confirma. Se comprueba que las dos derivaciones existen sin cambios en sus
datos, que la primera quedó DERIVADA, que Secretaría Académica ya no accede a los documentos, que
el recorrido se lee completo y que cada actuación tiene su actor.

**Escenarios de aceptación**:

1. **Dada** una derivación de atención recibida, **cuando** el personal de esa área deriva a otra
   área activa para atención, **entonces**, en una sola operación, se crea una derivación nueva
   pendiente de recepción, con el área del usuario como origen, y la del área queda DERIVADA.
2. **Dada** una derivación todavía pendiente de recepción, **cuando** el área destino intenta
   derivar el expediente, **entonces** el sistema le pide confirmar antes la recepción.
3. **Dado** un usuario cuya área no tiene una derivación de atención recibida, incluido uno de
   Dirección, **cuando** intenta derivar el expediente, **entonces** el sistema lo niega y registra
   el intento.
4. **Dada** una derivación, **cuando** el usuario elige como destino su propia área, **entonces**
   el sistema no lo permite (RN-03).
5. **Dada** un área desactivada, **cuando** el usuario busca el destino, **entonces** no se
   ofrece.
6. **Dada** una derivación de atención recibida, **cuando** el área deriva a otra solo para
   conocimiento, **entonces** la suya sigue RECIBIDA y conserva el expediente.
7. **Dada** un área cuya derivación quedó DERIVADA, **cuando** su personal la consulta,
   **entonces** ve solo el registro de su actuación, sin documentos ni datos del administrado.
8. **Dada** una derivación que hizo un área, **cuando** su personal abre la vista de "enviados",
   **entonces** ve si el destino ya confirmó la recepción, quién y cuándo, o si la devolvió, sin
   documentos ni datos del administrado.

---

### Historia de usuario 4 - Devolver una derivación (Prioridad: P2)

El área destino devuelve a quien le derivó un expediente que no le corresponde o que no puede
continuar, indicando siempre el motivo. Puede hacerlo antes o después de confirmar la recepción.

**Por qué esta prioridad**: sin devolución, una derivación equivocada quedaría detenida. Depende
de las historias 1 y 2.

**Prueba independiente**: se deriva un expediente, el área destino lo devuelve sin confirmarlo y
con motivo; se comprueba que la derivación original queda DEVUELTA, que existe una nueva en
sentido contrario marcada como devolución y que el área de origen la ve en su bandeja.

**Escenarios de aceptación**:

1. **Dada** una derivación vigente (pendiente o recibida), **cuando** el personal del área destino
   la devuelve con un motivo, **entonces**, en una sola operación:
   - la derivación original queda DEVUELTA, sin cambiar sus demás datos;
   - se crea una derivación nueva, del área destino al área de origen, marcada como devolución,
     con el motivo y la referencia a la original, pendiente de recepción;
   - el historial registra la devolución con su actor.
2. **Dada** una devolución sin motivo, **cuando** se intenta registrar, **entonces** el sistema no
   la acepta.
3. **Dada** una devolución que llega a Mesa de Partes, **cuando** el operador confirma la
   recepción, **entonces** puede derivar el expediente de nuevo; el sistema vuelve a sugerirle el
   área del tipo de trámite.
4. **Dado** un expediente ya devuelto varias veces, **cuando** se devuelve otra vez, **entonces**
   el sistema lo permite: no hay límite.
5. **Dada** una devolución, **cuando** se revisa el expediente, **entonces** sigue registrado y
   sin cambios en lo presentado: devolver es un acto interno entre áreas, no un rechazo del
   ingreso (Principio V).
6. **Dada** un área que devolvió una derivación, **cuando** su personal la consulta, **entonces**
   ve solo el registro de su actuación, sin documentos ni datos del administrado.

---

### Historia de usuario 5 - Derivar un documento de comunicación a varias áreas (Prioridad: P3) — DIFERIDA

> **DIFERIDA (2026-12-09).** Esta historia **no se implementa en esta entrega**. Motivo: es de
> prioridad P3, está marcada como recortable desde el plan y el flujo principal no depende de ella:
> cualquier expediente, incluido un oficio, se deriva a un área por vez, y un intento con varios
> destinos responde 409 `DERIVACION_MULTIPLE_NO_PERMITIDA`. Su texto se conserva sin cambios para
> retomarla (T147 a T153). Mientras tanto, FR-017, FR-023 y FR-024 quedan **sin implementar** y los
> escenarios QS-20 y la segunda mitad de QS-21 quedan sin validar.

Cuando llega un documento de comunicación (por ejemplo, un oficio de otra entidad), el operador de
Mesa de Partes lo deriva a varias áreas en una sola acción, eligiendo para cada una si es para
atención o para conocimiento.

**Por qué esta prioridad**: es un caso menos frecuente; mientras no exista, el documento puede
derivarse a un área.

**Prueba independiente**: se registra un oficio, se deriva a tres áreas (una para atención y dos
para conocimiento) y una de las de conocimiento lo devuelve; se comprueba que las otras dos
derivaciones no cambian.

**Escenarios de aceptación**:

1. **Dado** un documento de comunicación por derivar, **cuando** el operador elige varias áreas
   con su finalidad y confirma, **entonces** se crea una derivación independiente por área, todas
   a la vez, o ninguna si alguna no es válida.
2. **Dado** un expediente que no es un documento de comunicación, **cuando** el operador intenta
   elegir más de un destino, **entonces** el sistema no lo permite.
3. **Dadas** varias derivaciones del mismo expediente, **cuando** un área confirma o devuelve la
   suya, **entonces** el estado de las demás no cambia.
4. **Dada** una derivación múltiple, **cuando** el operador repite un área o marca más de un
   destino para atención (con la configuración inicial, FR-017), **entonces** el sistema no la
   registra e indica el motivo.

---

### Casos límite

- **Dos personas actúan a la vez** sobre la misma derivación (una confirma y otra devuelve, o dos
  operadores derivan el mismo expediente): solo se aplica la primera acción; la segunda recibe un
  aviso con el estado actual y no crea registros.
- **Doble clic o reenvío**: una misma derivación o devolución confirmada dos veces no crea dos
  registros.
- **Área sugerida desactivada**: si el área de las condiciones congeladas ya no está activa, no se
  preselecciona; el sistema lo avisa y el operador elige otra.
- **Área destino sin personal activo**: el sistema advierte antes de derivar que nadie podrá
  confirmar la recepción *(propuesta: advertir, no impedir)*.
- **Devolver a un área que se desactivó después de derivar**: la devolución no se permite y el
  sistema lo explica; el área puede confirmar la recepción y derivar a otra *(confirmada el
  2026-12-08)*. Si la derivación es de **conocimiento** y el área no puede derivar (FR-016), queda
  RECIBIDA sin más acción: no impide desactivar el área destino y conserva el acceso (FR-026).
  **[PENDIENTE]** de validación con el instituto.
- **El usuario cambia de área o se desactiva**: sus permisos son los vigentes; sus actuaciones
  anteriores conservan el rol y el área que tenía (FR-013 de 001). La derivación sigue
  perteneciendo al área, no a la persona.
- **El catálogo cambia el área destino** después del registro: la sugerencia sigue usando la de
  las condiciones congeladas (FR-024 de 001); el operador puede cambiarla.
- **Falla al registrar el evento**: la derivación, la recepción o la devolución no se aplican
  (Principio I).

## Requisitos *(obligatorio)*

### Requisitos funcionales

**Quién puede derivar**

- **FR-001**: El sistema DEBE permitir derivar solo a:
  1. el Operador de Mesa de Partes, para un expediente por derivar (derivación de ingreso);
  2. el personal de un área que tiene sobre el expediente una derivación de atención recibida;
  3. el Operador de Mesa de Partes, cuando confirmó la recepción de una devolución, de cualquier
     finalidad.

  Dirección General no tiene un permiso aparte: deriva solo los expedientes que recibió, como
  cualquier área.

  Todo otro intento DEBE denegarse y registrarse (FR-015 de 001). El Administrador del sistema no
  deriva, no recibe ni devuelve.

**Sugerencia del área destino (RF12, HU07)**

- **FR-002**: Para un expediente de un tipo del catálogo, el sistema DEBE preseleccionar el área
  destino de sus condiciones congeladas. El operador la confirma o la cambia por cualquier área
  activa. El sistema NUNCA deriva sin que una persona lo confirme.
- **FR-003**: Para "Otro documento (fuera del catálogo)" no hay sugerencia: el operador elige
  siempre el área.
- **FR-032**: Derivar un ingreso virtual que aún no se marcó como revisado DEBE marcarlo como
  revisado en la misma operación (FR-026 de 002). Si la derivación no se registra, tampoco la
  revisión. Marcar como revisado sin derivar sigue siendo posible, como en la 002.

**Registro de la derivación (RF13, RF16, RN-01)**

- **FR-004**: Cada derivación DEBE registrar:
  - el expediente;
  - el área de origen y el área de destino;
  - el responsable (el usuario que deriva, con su rol y área vigentes);
  - la fecha y la hora del servidor (America/Lima), no editables;
  - el motivo o las indicaciones (obligatorio);
  - el documento o la comunicación de derivación, cuando se adjunta;
  - la finalidad: atención o conocimiento (obligatoria, una por destino);
  - el estado;
  - si es una devolución y, en ese caso, la derivación que devuelve.
- **FR-005**: El responsable DEBE poder adjuntar a la derivación un documento ya elaborado fuera
  del sistema. Se valida y se guarda con las mismas reglas de FR-007 a FR-009 de 002. El sistema
  NO genera oficios ni memorandos.
- **FR-006**: Los datos de una derivación registrada NO DEBEN modificarse ni eliminarse. Solo
  cambia su estado, mediante las acciones de esta especificación, y cada cambio queda en el
  historial.
- **FR-007**: El área de destino DEBE ser un área activa distinta de la de origen *(RN-03,
  confirmada el 2026-12-08)*. *Nota*: RN-04 (no se deriva un expediente archivado), también
  confirmada, se **pospone a la funcionalidad 005**, donde nace el archivo. En la 003 ningún
  expediente está archivado, así que no hay nada que verificar.
- **FR-008**: Derivar NO DEBE alterar lo que presentó el administrado, el código, las fechas ni
  las condiciones congeladas del expediente.

**Bandeja y recepción (RF14, RF15, HU08, HU10, D-02)**

- **FR-009**: Cada área DEBE tener una bandeja con las derivaciones dirigidas a ella, de la más
  antigua a la más reciente, con los datos del escenario 1 de la historia 2, filtros por estado,
  finalidad y fecha, y búsqueda por código. La finalidad se muestra como etiqueta visible. Las
  derivaciones cerradas se muestran sin el nombre del administrado (FR-026).
- **FR-010**: La bandeja DEBE mostrar por defecto lo pendiente: las derivaciones pendientes de
  recepción y las de atención recibidas que siguen en el área; en Mesa de Partes, además, las
  devoluciones recibidas que aún no volvió a derivar.
- **FR-011**: El personal del área destino DEBE poder confirmar la recepción de una derivación
  pendiente. Queda registrado quién y cuándo. La confirmación no se puede deshacer; para corregir
  se devuelve.
- **FR-012**: Mesa de Partes DEBE ver, además de su bandeja de devoluciones recibidas, la lista de
  expedientes por derivar, presenciales y virtuales.
- **FR-031**: Cada área DEBE tener una vista de **enviados** con las derivaciones que hizo, de la
  más reciente a la más antigua, con filtros por estado y fecha y búsqueda por código. De cada una
  muestra el código, el tipo de trámite o la clase del documento, el área de destino, la fecha y
  la hora, la finalidad, si es una devolución y su estado **actual**: pendiente de recepción,
  recibida (con quién la confirmó y cuándo), devuelta (con el motivo) o derivada. No muestra
  documentos ni datos del administrado; para eso rige FR-026.

**Finalidad**

- **FR-013**: Solo las derivaciones de **atención** entran al flujo de atender y responder
  (funcionalidad 005) y a la verificación del voucher. El área destino de atención DEBE ver el
  voucher y, si el trámite tenía costo y llegó sin él, la constancia "recibido sin voucher". En
  esta funcionalidad no se registra la conformidad del voucher.
- **FR-014**: Las derivaciones de **conocimiento** DEBEN registrarse, aparecer en la bandeja del
  área con su etiqueta y quedar en el historial. No entran al flujo de atender y responder.
- **FR-015**: **[PENDIENTE]** Si el área que recibe para conocimiento debe confirmar la
  recepción. Valor inicial *(configurable)*: **sí**, porque D-02 y OB-03 piden constancia de
  recepción de todo lo derivado.
- **FR-016**: **[PENDIENTE]** Si el área que recibe para conocimiento puede derivar a su vez.
  Valor inicial *(configurable)*: **no**.
- **FR-017**: **[PENDIENTE]** Si un expediente puede tener más de un área de atención a la vez.
  Valor inicial *(configurable)*: **no**, como máximo una derivación de atención vigente por
  expediente.

**Qué pasa con la derivación del área que vuelve a derivar**

- **FR-018**: Cuando un área que recibió un expediente para atención lo deriva a otra para
  atención, el sistema DEBE, en una sola operación, crear la derivación nueva y cerrar la del área
  como DERIVADA. Si el área debe continuar el trámite (por ejemplo, Secretaría Académica tras la
  aprobación de Dirección), la otra se lo deriva de vuelta.
  - Derivar solo para conocimiento no cierra la derivación del área.
  - Mesa de Partes, al volver a derivar una devolución, la cierra como DERIVADA, cualquiera que
    sea la finalidad.

**Devolución**

- **FR-019**: El personal del área destino DEBE poder devolver una derivación vigente, antes o
  después de confirmar la recepción, de cualquier finalidad.
- **FR-020**: El motivo de la devolución es **siempre obligatorio**.
- **FR-021**: Al devolver, el sistema DEBE, en una sola operación: cerrar la derivación original
  como DEVUELTA y crear una derivación nueva en sentido contrario, marcada como devolución, con su
  motivo, la referencia a la original y la misma finalidad. Una devolución que llega a Mesa de
  Partes no entra al flujo de atención: Mesa de Partes solo la vuelve a derivar.
- **FR-022**: No hay límite de devoluciones. El historial conserva todas.

**Derivación múltiple**

- **FR-023** *(DIFERIDO con la historia 5)*: El Operador de Mesa de Partes DEBE poder derivar un documento de comunicación
  recibido a varias áreas en una sola acción, con una finalidad por destino. Cada destino es una
  derivación independiente: su recepción y su devolución no afectan a las demás.
- **FR-024** *(DIFERIDO con la historia 5)*: Se consideran documentos de comunicación los registrados fuera del catálogo con
  clase "oficio" o "documento externo" *(configurable, pendiente de validación)*. Los demás
  expedientes se derivan a un solo destino por vez.

**Punto de extensión de la firma (funcionalidad 006)**

- **FR-025**: Cada derivación DEBE poder asociarse después a una firma digital del responsable sin
  modificar sus datos ni rehacer el registro. En esta funcionalidad ninguna derivación exige
  firma y no se ofrece ninguna acción de firmar.

**Acceso a los datos (Principio IV, AC04)**

- **FR-026**: El personal de un área DEBE acceder a los datos del administrado y a los documentos
  de un expediente solo mientras su área tiene una derivación **vigente** sobre él. Toda consulta
  del detalle y toda descarga se registran.

  Mesa de Partes es la excepción: para orientar al administrado (HU15) y reimprimir el cargo (002)
  ve **siempre** los datos del expediente, incluidos los del administrado, y su recorrido. Sus
  documentos, en cambio, solo los ve y descarga mientras el expediente está por derivar o tiene
  una devolución vigente dirigida a Mesa de Partes. Esto restringe, para los expedientes ya
  derivados, el acceso a documentos que daba la 002.

  Cuando la derivación del área se cierra (la devolvió o la pasó a otra) y no tiene otra vigente
  sobre el expediente, solo ve el registro de su propia actuación: el código, las fechas, el
  origen, el destino, la finalidad, el motivo o las indicaciones y el estado. No ve documentos
  (tampoco el de derivación) ni datos del administrado. Además, en su vista de enviados (FR-031)
  sigue el estado actual de las derivaciones que hizo.

- **FR-027**: Quien puede abrir un expediente DEBE ver su recorrido: cada derivación con origen,
  destino, responsable, fecha y hora, finalidad, indicaciones o motivo y estado.

**Historial (Principio I, RN-05, RF32)**

- **FR-028**: Cada una de estas actuaciones DEBE registrar un evento con actor, rol, área, fecha y
  hora, tipo y motivo, en la misma operación que la produce:
  - cada derivación (una por destino) y, si corresponde, la revisión que la acompaña (FR-032);
  - cada confirmación de recepción;
  - cada devolución;
  - cada documento de derivación incorporado;
  - cada consulta del detalle, cada descarga y cada intento denegado.

**Relación con otras funcionalidades**

- **FR-029**: Una observación (funcionalidad 004) NO DEBE modificar, cerrar ni eliminar registros
  de derivación. Cómo se muestra un expediente observado en las bandejas queda **[PENDIENTE]**: la 004
  ([004-observacion-subsanacion](../004-observacion-subsanacion/spec.md)) construyó la observación y no
  modifica ninguna derivación, pero **no implementó** la marca «observado» en las bandejas (fase
  recortable E3), de modo que la presentación sigue sin definirse.
- **FR-033**: La verificación periódica de documentos de la 002 (FR-009 de 002) DEBE incluir los
  documentos de derivación en el mismo mecanismo: comprueba la huella de cada uno, informa los
  alterados y los faltantes junto con los de Recepción, y **NO** informa como huérfano un archivo
  que tiene su registro de derivación. Sigue sin borrar ni modificar nada, y su evento
  `DOCUMENTOS_VERIFICADOS` no agrega datos del administrado.

**Preparación del expediente**

- **FR-030**: **[PENDIENTE]** Si para derivar el expediente debe tener todos sus documentos
  completos. Valor inicial *(configurable)*: **no se exige**. Mesa de Partes no rechaza ni
  observa (Principio V); lo que falte lo observa el área competente.

### Estados de la derivación *(propuesta, sin fijar)*

Los manuales MPA y MPP y las entrevistas no están en el repositorio, así que estos nombres **no
están verificados con la institución**. Deben validarse antes de aprobar la especificación.

| Estado propuesto | Significado | Cómo se llega | Fuente |
|---|---|---|---|
| PENDIENTE_RECEPCION | Enviada; el área destino aún no confirma | Al derivar o al crear una devolución | Diseño de módulos (RN-02, D-02) |
| RECIBIDA | El área destino confirmó la recepción | Desde PENDIENTE_RECEPCION | Diseño de módulos y C4 nivel 4 |
| DEVUELTA | El área destino la devolvió; está cerrada | Desde PENDIENTE_RECEPCION o RECIBIDA | Decisión del equipo |
| DERIVADA | El área la pasó a otra; está cerrada | Desde RECIBIDA (FR-018) | Comportamiento decidido por el equipo; nombre propuesto |

No se proponen estados de atención (atendida, respondida) ni de archivo: pertenecen a la 005.

### Entidades clave

- **Derivación**: el pase de un expediente a un área. Tiene los datos de FR-004. Sus datos son
  inmutables; solo cambia su estado.
- **Constancia de recepción**: quién confirmó la recepción de una derivación, desde qué área y
  cuándo.
- **Documento de derivación**: archivo opcional que acompaña a una derivación. Inmutable, con
  huella, como los documentos del expediente.
- **Bandeja de área**: la vista de las derivaciones dirigidas a un área. No es un registro aparte.
- **Enviados del área**: la vista de las derivaciones que hizo un área, con su estado actual. No
  es un registro aparte.
- **Expediente** *(de 002)* y **Área**, **Usuario**, **Condiciones del tipo de trámite** y
  **Evento** *(de 001)*.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

Las metas de tiempo son del proyecto para validar AC01 y AC05, no requisitos del instituto.

- **SC-001**: Un operador deriva un expediente con el área sugerida en 30 segundos o menos, medido
  en 10 derivaciones cronometradas.
- **SC-002**: El 90 % o más de los participantes de una prueba con personal de nivel básico de
  computación deriva, confirma y devuelve al primer intento sin ayuda (AC05).
- **SC-003**: Para el 100 % de los expedientes derivados se puede saber en qué área o áreas están
  y quién hizo cada actuación (OB-01).
- **SC-004**: El 100 % de las derivaciones recibidas tiene constancia con persona, área, fecha y
  hora; las que no la tienen figuran como pendientes (OB-03).
- **SC-005**: El 100 % de las derivaciones, recepciones y devoluciones tiene su evento en el
  historial (AC03).
- **SC-006**: En las pruebas, 0 accesos de un área a documentos o datos del administrado de
  expedientes sobre los que no tiene una derivación vigente, y 0 descargas de Mesa de Partes de
  documentos de expedientes ya derivados sin una devolución vigente dirigida a ella (AC04).
- **SC-007**: En las pruebas de acciones simultáneas, 0 registros duplicados o contradictorios.
- **SC-008**: Con 30 usuarios a la vez, el 95 % de las respuestas de bandeja, derivación,
  recepción y devolución llega en 2 segundos o menos y sin errores (AC01, AC06).

## Fuera de alcance

- Observación al administrado y subsanación (004, construida en [004-observacion-subsanacion](../004-observacion-subsanacion/spec.md)).
- Atender, responder, registrar la conformidad del voucher, consulta del administrado y archivo
  (005).
- Firma digital (006) y reportes (007).
- Emitir o generar oficios, memorandos o proveídos internos.
- Asignar el expediente a una persona dentro del área (salvo aprobación expresa).
- Control, alertas o semáforos de plazos de atención.
- Que el área de origen anule o corrija una derivación ya registrada: la corrige el área destino
  devolviéndola.
- Notificaciones por correo de las derivaciones, a las áreas o al administrado.

## Supuestos

Los valores *configurables* son iniciales y quedan **pendientes de validación por el instituto**
(Principio III).

- **Reglas configurables**: FR-015, FR-016, FR-017, FR-024 y FR-030 se cambian sin modificar el
  sistema (AC07).
- **Plazos de atención [PENDIENTE]**: no hay plazos por derivación ni por área. El plazo del tipo
  de trámite (condiciones congeladas) se muestra como dato, sin cálculos.
- **Áreas y competencias [PENDIENTE]** (D-03): las áreas y el área destino de cada tipo salen de
  lo que registre el administrador; el sistema no precarga una lista.
- **Docentes [PENDIENTE]**: si reciben derivaciones directamente o por su coordinación. El sistema
  solo deriva a áreas.
- **Mesa de Partes y Dirección** son áreas registradas como las demás. Solo Mesa de Partes tiene
  funciones especiales, que dependen del rol Operador de Mesa de Partes.
- **Documento de derivación**: es opcional; las indicaciones en texto son obligatorias.
- **Derivación múltiple**: el operador puede usar las mismas indicaciones para todos los destinos
  o ajustarlas en cada uno.
- **Desactivar áreas** *(confirmada el 2026-12-08)*: un área con derivaciones que requieren
  acción (pendientes de recepción, o de atención recibidas) no se puede desactivar, como extensión
  de FR-020 de 001. Una derivación de conocimiento ya recibida no lo impide, pero sigue vigente
  para el acceso (FR-026). **[PENDIENTE]** de validación con el instituto.
- **Voucher**: la 003 solo lo deja visible al área de atención; la conformidad se registra al
  atender (005) y, si no es conforme, se observa (004). Un área cuya única derivación vigente es
  de conocimiento no ve ni descarga el voucher (research D5).
- **Diseño existente**: el diseño de Derivación solo contempla PENDIENTE_RECEPCION y RECIBIDA y no
  tiene finalidad, devolución ni cierre; el plan de esta funcionalidad debe actualizar `docs/`.
