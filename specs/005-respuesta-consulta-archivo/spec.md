# Especificación de funcionalidad: Respuesta del área, consulta de seguimiento y archivo (005-lite)

**Rama de la funcionalidad**: `005-respuesta-consulta-archivo`

**Creada**: 2026-12-09

**Estado**: Aprobada (2026-12-11)

**Entrada**: descripción del usuario: "Spec 005-lite: respuesta del área, consulta de seguimiento del
ciudadano y archivo del expediente". Cierra el flujo que dejan la 001, la 002 y la 003: lo que
ocurre después de que un área atiende un expediente derivado. Es una versión recortada (lite) por
el plazo del proyecto.

**Trazabilidad**: RF21, RF22, RF23, RF24, RF25, RF32 · HU13, HU14, HU15, HU16, HU22 · AC01, AC03,
AC04, AC05, AC06, AC07 · OB-01 · RN-04 (pospuesta desde la 003) · Principios I, III, IV, V y VII
de la constitución · ADR-004, ADR-011, ADR-012, ADR-013, ADR-014 y ADR-015 · Se apoya en
[001-base-administracion](../001-base-administracion/spec.md) (roles, áreas, historial),
[002-recepcion-expedientes](../002-recepcion-expedientes/spec.md) (expediente, documentos, clave de
consulta, correo) y [003-derivacion-expedientes](../003-derivacion-expedientes/spec.md)
(derivaciones, finalidad, acceso por derivación vigente).

**Pendientes de 003 y 002 que esta especificación cubre**: la conformidad del voucher (aclaración
del 2026-12-08 de 003), RN-04 (FR-007 de 003), el hallazgo **i** de
`specs/003-derivacion-expedientes/validacion.md` y la consulta del administrado que 002 dejó
anunciada (FR-017 de 002).

## Términos usados

- **Respuesta**: comunicación del área al administrado sobre su expediente, con texto y, si el área
  lo desea, uno o más documentos. Es un registro nuevo; no reemplaza a otra.
- **Derivación de atención vigente**: derivación de finalidad atención, ya **recibida**, de un área
  sobre el expediente (003). Es la que da a un área el derecho de responder, de registrar la
  conformidad del voucher y de archivar.
- **Conformidad del voucher**: la constancia de que el área de atención revisó el voucher de pago
  y lo halló **conforme** o **no conforme** (con el motivo).
- **Clave de consulta**: la que 002 entrega al administrado solo en su cargo y que ningún usuario
  del sistema puede leer.
- **Consulta de seguimiento**: la consulta pública, sin cuenta, con código y clave.
- **Archivo**: el cierre del ciclo de un expediente. Un expediente **archivado** es de solo lectura
  y conserva todo su historial.
- **Lenguaje del administrado**: textos sin códigos internos (roles, estados técnicos, nombres de
  eventos), sin nombres de personal y sin los motivos ni las indicaciones internas entre áreas.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Respuesta del área al administrado (Prioridad: P1)

Un área que atiende un expediente registra la respuesta para el administrado, con texto y un
documento adjunto, sin pasar por Dirección (HU13, requisito 3.6). El administrado se entera por su
correo y la ve en su consulta (historia 3).

**Por qué esta prioridad**: sin respuesta, el trámite no tiene resultado para el administrado; es
la razón del sistema (OB-01).

**Prueba independiente**: con un expediente derivado para atención y recibido por un área, un
usuario de esa área registra una respuesta con texto y un PDF; se comprueba que queda en el
historial con área, responsable y fecha, que el correo del administrado recibe el aviso y que un
usuario de otra área no puede responder.

**Escenarios de aceptación**:

1. **Dada** una derivación de atención vigente de su área, **cuando** el personal del área registra
   una respuesta con texto y un documento, **entonces** la respuesta queda asociada al expediente
   con el área, el responsable y la fecha y la hora del servidor, y el historial registra la
   respuesta y la incorporación del documento.
2. **Dada** una respuesta registrada, **cuando** el expediente tiene correo, **entonces** el
   administrado recibe un aviso de que hay una respuesta y cómo consultarla; el aviso no incluye
   el texto de la respuesta, los documentos ni la clave de consulta.
3. **Dado** un fallo del envío del correo, **cuando** se registra la respuesta, **entonces** la
   respuesta queda registrada igual y el envío se reintenta (RC05).
4. **Dado** un usuario cuya área solo tiene una derivación de conocimiento, o ninguna derivación
   vigente, o que es de Mesa de Partes sin atención vigente, **cuando** intenta responder,
   **entonces** el sistema lo niega y registra el intento.
5. **Dada** una respuesta sin texto, **cuando** se intenta registrar, **entonces** el sistema no
   la registra y señala lo que falta.
6. **Dado** un documento adjunto que no pasa la validación de archivos de 002, **cuando** se
   registra la respuesta, **entonces** no se registra nada y se indica el motivo.
7. **Dada** una respuesta ya registrada, **cuando** el área necesita corregirla, **entonces**
   registra una respuesta nueva que la referencia; la anterior no se modifica ni se borra.
8. **Dada** una respuesta, **cuando** se registra, **entonces** NO cambia la derivación del área:
   puede seguir derivando, devolviendo o archivando el expediente.
9. **Dado** un expediente archivado, **cuando** un área intenta responder, **entonces** el sistema
   lo niega.

---

### Historia de usuario 2 - Conformidad del voucher (Prioridad: P2)

En un trámite con costo, el área de atención revisa el voucher de pago y registra si es conforme o
no, al atender. El voucher sigue visible solo para el área de atención (decisión de 003).

**Por qué esta prioridad**: da cierre a la verificación del pago que 002 y 003 dejaron
pendiente; no bloquea el flujo de respuesta.

**Prueba independiente**: con un expediente de un trámite con costo derivado para atención, el
área registra «conforme»; con otro, «no conforme» con motivo; se comprueba que ambos quedan en el
historial, que un área de conocimiento no ve el voucher y que en un trámite sin costo no se ofrece
la acción.

**Escenarios de aceptación**:

1. **Dado** un expediente de un trámite con costo y una derivación de atención vigente, **cuando**
   el personal del área registra la conformidad del voucher, **entonces** queda registrada como
   conforme o no conforme, con quién, el área, la fecha y la hora, y el historial la registra.
2. **Dada** una conformidad **no conforme**, **cuando** se intenta registrar sin motivo, **entonces**
   el sistema no la registra.
3. **Dado** un expediente «recibido sin voucher» (constancia de 002), **cuando** el área registra
   la conformidad, **entonces** solo puede registrarla como no conforme, con el motivo.
4. **Dado** un trámite sin costo, **cuando** se abre el expediente, **entonces** no se ofrece
   registrar la conformidad.
5. **Dado** un área con solo derivación de conocimiento, o sin derivación vigente, **cuando** intenta
   ver el voucher o registrar la conformidad, **entonces** el sistema lo niega y lo registra.
6. **Dada** una conformidad ya registrada, **cuando** el área la cambia, **entonces** se registra
   una nueva conformidad; las anteriores permanecen en el historial y rige la última.
7. **Dada** la conformidad de un voucher, **cuando** el administrado consulta su expediente,
   **entonces** no la ve (la comunicación al administrado de un voucher no conforme corresponde a
   la observación, funcionalidad 004, ya construida en [004-observacion-subsanacion](../004-observacion-subsanacion/spec.md); la conformidad sigue sin implementar).

---

### Historia de usuario 3 - Consulta de seguimiento del administrado (Prioridad: P1)

El administrado, sin cuenta, consulta dónde y en qué estado está su expediente con su código y su
clave de consulta, ve las respuestas de las áreas y descarga sus documentos (HU14).

**Por qué esta prioridad**: es lo que evita que el administrado vaya de área en área (OB-01) y el
único camino por el que recibe la respuesta; depende de la historia 1.

**Prueba independiente**: con un expediente derivado, con una respuesta y un documento de
respuesta: consultar con código y clave correctos (ve estado, área actual, recorrido, respuesta y
descarga); consultar con clave incorrecta, con un código inexistente y con 6 intentos fallidos
seguidos; comparar que las respuestas de «clave incorrecta» y «código inexistente» son idénticas.

**Escenarios de aceptación**:

1. **Dado** un administrado con su código y su clave correctos, **cuando** consulta, **entonces**
   ve el estado, el área actual, el recorrido, las respuestas de las áreas y los documentos de
   respuesta, todo en lenguaje del administrado.
2. **Dado** un recorrido, **cuando** el administrado lo ve, **entonces** cada paso muestra la fecha
   y la hora, el área y qué ocurrió con textos como «Recibido en Mesa de Partes», «Enviado a
   Secretaría Académica», «Recibido en Secretaría Académica», «Respondido», «Archivado»; no muestra
   códigos de rol, nombres de personal, motivos, indicaciones ni documentos internos de las áreas
   (hallazgos **b**, **h** e **i** de 003).
3. **Dada** una respuesta con documento, **cuando** el administrado lo descarga, **entonces** se
   entrega el documento tal como se guardó, tras comprobar su huella, y la descarga queda
   registrada.
4. **Dado** un código inexistente, **cuando** se consulta con cualquier clave, **entonces** la
   respuesta (texto, forma y tiempo) es **indistinguible** de la de un código existente con clave
   incorrecta: «El código o la clave no son correctos».
5. **Dado** un código con clave incorrecta, **cuando** el administrado alcanza el máximo de
   intentos fallidos permitidos para ese código en la ventana de tiempo (valor inicial: **5 en 15
   minutos**, configurable), **entonces** las consultas a ese código se bloquean temporalmente
   (valor inicial: **15 minutos**) y las consultas bloqueadas reciben una respuesta **429** propia,
   con el mismo mensaje y formato para cualquier código (existente o no), distinta de «El código o
   la clave no son correctos», que no revela si el código existe ni indica el tiempo restante ni cuál
   límite se alcanzó (sin `Retry-After`); pasado el tiempo, puede volver a intentar.
6. **Dado** un mismo origen que acumula demasiadas consultas fallidas sobre cualquier código
   (valor inicial: **20 en 1 hora**, configurable), **cuando** sigue intentando, **entonces** se
   bloquea temporalmente (valor inicial: **1 hora**) sin importar qué códigos pruebe.
7. **Dado** un administrado que consulta su expediente, **cuando** intenta descargar un documento
   de otro expediente, **entonces** el sistema lo niega con la misma respuesta genérica.
8. **Dado** un expediente archivado, **cuando** el administrado lo consulta, **entonces** ve su
   estado «Archivado», su recorrido, sus respuestas y puede descargar los documentos de respuesta.
9. **Dado** un expediente que todavía no fue derivado, **cuando** el administrado lo consulta,
   **entonces** ve el estado «Recibido» y como área actual Mesa de Partes.
10. **Dada** cualquier consulta (correcta o denegada), **cuando** ocurre, **entonces** queda
    registrada según FR-026.

---

### Historia de usuario 4 - Archivar el expediente (Prioridad: P2)

El área que atendió o concluyó un expediente lo archiva; Mesa de Partes archiva lo que ingresó y no
requiere más curso (HU16, HU22; decisión del 2026-11-20). Un expediente archivado es de solo
lectura y se consulta en una vista de archivados.

**Por qué esta prioridad**: cierra el ciclo y limpia las bandejas; el flujo funciona sin ella
mientras tanto, pero las bandejas crecerían sin fin.

**Prueba independiente**: un área archiva un expediente que atendió; Mesa de Partes archiva un
oficio informativo que ingresó y no derivó; se comprueba que ambos salen de las bandejas, aparecen
en la vista de archivados, no admiten acciones y conservan el historial completo, y que se
deniega archivar a quien no corresponde.

**Escenarios de aceptación**:

1. **Dada** una derivación de atención vigente de su área, **cuando** el personal del área archiva
   el expediente con un motivo, **entonces** el expediente queda archivado con quién, el área, la
   fecha y la hora, y el historial registra el archivo.
2. **Dado** un expediente por derivar, o devuelto a Mesa de Partes y ya recibido por ella, **cuando**
   el operador de Mesa de Partes lo archiva con un motivo, **entonces** queda archivado.
3. **Dado** un expediente ya derivado, que no está en Mesa de Partes, **cuando** el operador de
   Mesa de Partes intenta archivarlo, **entonces** el sistema lo niega y registra el intento.
4. **Dado** un área sin derivación de atención vigente (cerrada, de conocimiento o ninguna),
   **cuando** intenta archivar, **entonces** el sistema lo niega y registra el intento.
5. **Dado** un expediente con una derivación pendiente de recepción, **cuando** se intenta
   archivar, **entonces** el sistema lo niega e indica que primero debe confirmarse o devolverse.
6. **Dado** un expediente archivado, **cuando** cualquiera intenta derivar, confirmar, devolver,
   responder, registrar la conformidad del voucher o archivar otra vez, **entonces** el sistema lo
   niega (RN-04); el administrado puede seguir consultándolo (historia 3).
7. **Dado** un expediente archivado, **cuando** el personal con acceso lo abre, **entonces** ve todo
   su historial y sus documentos tal como estaban, sin ninguna acción de modificación.
8. **Dada** la vista de archivados de un área, **cuando** el personal la abre, **entonces** ve los
   expedientes archivados en los que su área participó, con código, tipo, fecha de archivo y quién
   archivó, y puede buscarlos por código y fecha; Mesa de Partes ve todos los archivados.
9. **Dado** un archivo sin motivo, **cuando** se intenta registrar, **entonces** el sistema no lo
   registra.

---

### Casos límite

- **Dos personas actúan a la vez** (una archiva mientras otra responde o deriva): se aplica solo la
  primera; la segunda recibe el aviso con el estado actual y no crea registros (SC-007 de 003).
- **Doble clic o reenvío** de una respuesta, una conformidad o un archivo: no crea dos registros.
- **Expediente sin correo** (ingreso presencial sin correo): se registra la respuesta, no hay aviso
  y el administrado la ve al consultar.
- **Clave extraviada**: no se puede recuperar ni reimprimir (FR-017 de 002). **[PENDIENTE]**:
  cómo recupera el acceso el administrado queda fuera de esta versión (ver Supuestos).
- **Alguien bloquea a un administrado** probando su código a propósito: el bloqueo es temporal,
  expira solo y no impide que el administrado reciba el aviso de respuesta por correo.
- **El área de atención se desactiva** después de responder: sus respuestas y su historial se
  conservan; el administrado sigue viéndolas con el nombre del área.
- **Documento de respuesta alterado o faltante** al descargar: no se entrega, el administrado ve un
  error genérico y se informa al personal de TI con la verificación de 002.
- **Falla al registrar el evento**: la respuesta, la conformidad o el archivo no se aplican
  (Principio I).
- **Respuesta y observación** (004): una respuesta no reemplaza una observación; la relación
  entre ambas se define en la 004, que **no impide** responder ni archivar un expediente observado (limitación documentada, [PENDIENTE] 3 de la 004).

## Requisitos *(obligatorio)*

### Requisitos funcionales

**Respuesta del área (RF21, HU13)**

- **FR-001**: El sistema DEBE permitir que el personal de un área responda un expediente solo si
  su área cumple la regla de competencia **configurable**: valor inicial, **tener una derivación de
  atención vigente** (recibida) sobre ese expediente. No se necesita pasar por Dirección (requisito
  3.6). Todo otro intento DEBE denegarse y registrarse. **[PENDIENTE]** de validación con el
  instituto: qué áreas son competentes para responder cada tipo de trámite (D-03); mientras tanto,
  ningún área tiene competencias precargadas.
- **FR-002**: Cada respuesta DEBE registrar el expediente, el área, el responsable (con su rol y
  área vigentes), la fecha y la hora del servidor (America/Lima), no editables, el texto
  (obligatorio) y, opcionalmente, uno o más documentos.
- **FR-003**: Los documentos de la respuesta DEBEN validarse y guardarse con las mismas reglas de
  002 (validación del contenido real, huella, escritura única, ADR-012) y no pueden modificarse ni
  borrarse. El sistema NO genera los documentos.
- **FR-004**: Una respuesta registrada NO DEBE modificarse ni eliminarse. Una corrección se
  registra como una respuesta nueva que referencia a la anterior (Principio I).
- **FR-005**: Registrar una respuesta NO DEBE cambiar el estado de las derivaciones ni archivar el
  expediente (ver Supuestos).
- **FR-006**: Si el expediente tiene correo, el sistema DEBE notificar al administrado de la nueva
  respuesta de forma asíncrona, con la infraestructura de 002 (ADR-013): sin bloquear el
  registro, con reintentos y con el estado del envío visible para el área. El aviso NO DEBE incluir
  el contenido de la respuesta, los documentos ni la clave de consulta.
- **FR-007**: El sistema NO DEBE exigir la firma digital para responder; la respuesta debe poder
  asociarse después a una firma (funcionalidad 006) sin modificar sus datos.

**Conformidad del voucher (decisión de 003)**

- **FR-008**: En un expediente de un trámite con costo, el personal de un área con derivación de
  atención vigente DEBE poder registrar la **conformidad del voucher**: conforme o no conforme,
  con motivo obligatorio si no es conforme. Si el expediente llegó «sin voucher», solo puede
  registrarse como no conforme.
- **FR-009**: Cada conformidad DEBE registrar quién, el área, la fecha y la hora y el resultado.
  No se edita: un cambio es una conformidad nueva; rige la última y las anteriores se conservan.
- **FR-010**: El voucher y la conformidad DEBEN ser visibles solo para el área con derivación de
  atención vigente (decisión de 003). **[PENDIENTE]** de validación con el instituto: si la
  conformidad debe registrarse antes de responder. Valor inicial *(configurable)*: **no se exige**.
- **FR-011**: El resultado de la conformidad NO se muestra al administrado en esta funcionalidad.
  Qué ocurre con un voucher no conforme (observación, devolución al administrado) pertenece a la
  funcionalidad 004 ([004-observacion-subsanacion](../004-observacion-subsanacion/spec.md), construida; la conformidad del voucher no).

**Consulta de seguimiento (RF22, RF23, HU14; Principio IV, ADR-004)**

- **FR-012**: El sistema DEBE permitir consultar un expediente sin cuenta, exigiendo el **código
  del expediente y la clave de consulta** de 002. Conocer solo el código NO DEBE bastar.
- **FR-013**: La consulta DEBE mostrar, en lenguaje del administrado:
  - el **estado** del expediente: *Recibido* (sin derivar), *En trámite* (tiene alguna derivación,
    vigente o cerrada), *Respondido* (con al menos una respuesta y sin archivar) o *Archivado*
    **[PENDIENTE]** (nombres sin validar con el instituto). El estado se calcula, no se guarda, con
    la precedencia **ARCHIVADO, RESPONDIDO, EN_TRAMITE, RECIBIDO**: gana el primero que se cumple.
    Responder no cierra la derivación (FR-005), de modo que un expediente respondido sigue en
    trámite mientras tenga una derivación vigente, aunque la consulta muestre *Respondido* por la
    precedencia;
  - el **área actual**: el área con derivación de atención vigente; si no hay, el área con la
    derivación vigente más reciente; si no hay ninguna, Mesa de Partes;
  - el **recorrido**: cada paso con fecha, hora, área y un texto de lo ocurrido;
  - las **respuestas** de las áreas, con el área, la fecha, el texto y sus documentos.
- **FR-014**: La consulta NO DEBE mostrar: nombres de personal, roles o códigos internos, motivos o
  indicaciones de derivación y devolución, el voucher ni su conformidad, los documentos
  presentados ni más datos personales que los que el propio administrado consignó (no repite su
  documento de identidad ni su correo completo), ni eventos internos.
- **FR-015**: El administrado DEBE poder descargar los documentos de respuesta de su expediente.
  Antes de entregar un documento, el sistema DEBE comprobar su huella (FR-009 de 002). No se
  entrega ningún otro documento.
- **FR-016**: Con código inexistente, clave incorrecta o documento de otro expediente, la
  respuesta DEBE ser **la misma**: el mismo mensaje genérico, el mismo formato y un tiempo de
  respuesta que no permita distinguir los casos. El bloqueo temporal (FR-017) DEBE responder con un
  **429 propio**, con el mismo mensaje y formato para cualquier código (existente o no), distinto
  del mensaje de «código o clave no son correctos» y **sin indicar cuál límite (código u origen) se
  alcanzó ni el tiempo restante** (sin la cabecera `Retry-After`). El sistema NUNCA DEBE revelar si un
  código existe.
- **FR-017**: El sistema DEBE limitar los intentos fallidos de consulta, con valores
  **configurables** (AC07) y pendientes de validación por el instituto:
  - **por código**: máximo **5** intentos fallidos en **15 minutos**; luego, bloqueo temporal de
    **15 minutos**;
  - **por origen** (dirección de red): máximo **20** intentos fallidos en **1 hora** sobre
    cualquier código; luego, bloqueo temporal de **1 hora**.

  Los contadores cuentan igual los códigos inexistentes. El bloqueo es temporal y se levanta solo;
  nunca es definitivo. **Justificación**: la clave es aleatoria (002); con 5 intentos cada 15
  minutos se prueban como máximo 480 claves por código y día, un número despreciable frente al
  espacio de claves; el límite por origen frena el barrido de códigos consecutivos
  (enumeración); un bloqueo breve y que expira limita el daño de quien bloquea a otro a propósito
  y no deja sin servicio a un administrado que se equivocó al digitar.
- **FR-018**: La consulta NO DEBE ofrecer listas, búsquedas ni sugerencias de códigos, ni enlaces
  que contengan la clave. La clave nunca se registra (Principio IV, AC03).
- **FR-019**: Si el administrado consulta un expediente archivado, DEBE verlo igual (FR-013), con
  estado «Archivado».

**Archivo (RF24, RF25, HU16, HU22)**

- **FR-020**: El personal de un área DEBE poder archivar un expediente solo si su área tiene sobre
  él una derivación de atención vigente. El archivo exige un motivo. **[PENDIENTE]** de validación
  con el instituto: si exige haber respondido antes. Valor inicial *(configurable)*: **no se
  exige**, porque un trámite puede concluir sin respuesta escrita.
- **FR-021**: El Operador de Mesa de Partes DEBE poder archivar, con motivo, un expediente que
  ingresó y no requiere más curso: uno **por derivar** o uno **devuelto a Mesa de Partes** cuya
  recepción ya confirmó (decisión del 2026-11-20). Mesa de Partes NO DEBE archivar expedientes que
  están en un área.
- **FR-022**: NO DEBE archivarse un expediente que tenga una derivación **pendiente de recepción**:
  primero debe confirmarse o devolverse (constancia de recepción, OB-03).
- **FR-023**: Un expediente archivado DEBE ser **de solo lectura**: nadie puede derivar, confirmar,
  devolver, responder, registrar la conformidad del voucher ni archivarlo otra vez (RN-04). Conserva
  todo su historial y sus documentos. Sus derivaciones **no cambian de estado ni de datos de negocio**:
  solo reciben una marca de archivo (`archivada_en`), de **una sola escritura**, fijada al archivar; es
  la única excepción a FR-006 de la 003 («los datos de una derivación no se modifican»), que se lee así
  para este caso. El archivo no elimina nada.
  Reabrir un expediente archivado queda fuera de esta versión (ver Supuestos).
- **FR-024**: El archivo NO DEBE alterar los datos presentados por el administrado, el código ni las
  condiciones congeladas.
- **FR-025**: El sistema DEBE ofrecer una **vista de archivados**: cada área ve los expedientes
  archivados en los que participó, con el acceso a datos y documentos que sigue dando FR-026 de 003
  (la derivación vigente de cada área, sin cambios); Mesa de Partes ve todos. Filtros por fecha y
  búsqueda por código. Los expedientes archivados dejan de figurar en las bandejas de pendientes y
  de enviados por defecto y no cuentan como acción pendiente del área.

**Historial y auditoría (Principio I, RF32)**

- **FR-026**: Cada una de estas actuaciones DEBE registrar un evento con actor, rol, área, fecha y
  hora, tipo y motivo, en la misma operación que la produce (ADR-011):
  - cada respuesta y cada documento de respuesta incorporado;
  - cada conformidad del voucher;
  - cada archivo;
  - cada consulta de seguimiento exitosa y cada descarga de un documento de respuesta, con
    «administrado (sin cuenta)» como actor;
  - cada consulta de seguimiento **denegada** sobre un expediente existente por clave incorrecta
    (el máximo de FR-017 acota cuántas se registran) y cada intento denegado del personal
    (responder, conformidad, archivo, ver el voucher);
  - de los intentos **bloqueados** se registra **un solo evento por bloqueo**, el que lo origina;
    los demás intentos bloqueados van solo al registro de la aplicación (log), sin la clave ni el
    contenido consultado;
  - una consulta denegada sobre un código **inexistente** no tiene expediente al que asociarse:
    queda en la auditoría de accesos (RF33), sin la clave ni el contenido consultado.

  Ningún evento incluye la clave de consulta, el texto de las respuestas ni el contenido de los
  documentos. Si falla el registro del evento, la actuación no se aplica.
- **FR-027**: La verificación periódica de documentos de 002 (FR-009) DEBE incluir los documentos
  de respuesta, informar los alterados o faltantes junto con los demás y NO informar como huérfano
  un archivo que tiene su registro de respuesta (como FR-033 de 003).
- **FR-028**: El acceso del personal a los datos del administrado y a los documentos del expediente
  sigue regido por FR-026 de 003 y ADR-015: esta funcionalidad no lo amplía. Quien responde ve el
  expediente en la medida de su derivación vigente.

### Entidades clave

- **Respuesta**: texto del área al administrado, asociada al expediente, con área, responsable,
  fecha y hora y, opcionalmente, documentos. Inmutable; una corrección es otra respuesta que la
  referencia.
- **Documento de respuesta**: archivo inmutable con huella que acompaña a una respuesta.
- **Conformidad del voucher**: resultado (conforme o no conforme, con motivo) registrado por un área
  de atención. Inmutable; rige la última.
- **Archivo del expediente**: el acto de archivar, con quién, área, fecha, hora y motivo; marca al
  expediente como archivado y de solo lectura.
- **Intento de consulta**: registro de intentos fallidos por código y por origen, con su ventana y
  su bloqueo temporal, sin la clave.
- **Expediente**, **Derivación**, **Documento**, **Envío de notificación** *(de 002 y 003)* y
  **Área**, **Usuario** y **Evento** *(de 001)*.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

Las metas de tiempo son del proyecto para validar AC01, AC05 y AC06, no requisitos del instituto.

- **SC-001**: Un usuario de área registra una respuesta con texto y un documento en **2 minutos o
  menos**, medido en 10 respuestas cronometradas.
- **SC-002**: El 90 % o más de los participantes de una prueba con personal de nivel básico de
  computación responde, registra la conformidad y archiva al primer intento sin ayuda (AC05).
- **SC-003**: Un administrado consulta su expediente con su código y su clave y encuentra su
  estado y su área actual en **30 segundos o menos**; el 90 % o más de los participantes de una
  prueba descarga la respuesta al primer intento sin ayuda (AC05).
- **SC-004**: En el 100 % de las respuestas con correo, el aviso se encola en la misma operación y,
  con el servicio de correo disponible, llega en **15 minutos o menos**; un fallo del correo
  afecta a **0** respuestas registradas (RC05).
- **SC-005**: En las pruebas de seguridad, **0** consultas muestran datos o documentos con una
  clave incorrecta o sin ella; **0** diferencias observables (texto, forma, tiempo dentro del
  margen de medición) entre «código inexistente» y «clave incorrecta»; y, probando códigos
  consecutivos desde un mismo origen, el bloqueo actúa **antes de 25 intentos** (AC04).
- **SC-006**: Tras el máximo de intentos fallidos, el **100 %** de las consultas siguientes al
  mismo código se bloquea durante el tiempo configurado, y el administrado con la clave correcta
  puede consultar de nuevo al vencer el bloqueo.
- **SC-007**: En el 100 % de las consultas del administrado, **0** apariciones de códigos de rol,
  nombres de personal, motivos o indicaciones internas, voucher o documentos presentados (hallazgos
  **b**, **h**, **i** de 003).
- **SC-008**: El 100 % de las respuestas, conformidades, archivos, consultas del administrado y
  consultas denegadas tiene su registro en el historial o en la auditoría (AC03), con la excepción
  de los intentos bloqueados posteriores al que origina el bloqueo, que solo van al log de la
  aplicación (FR-026).
- **SC-009**: En las pruebas, **0** acciones sobre un expediente archivado (derivar, confirmar,
  devolver, responder, conformidad, archivar) y **0** pérdidas de historial al archivar.
- **SC-010**: En las pruebas de acciones simultáneas, **0** registros duplicados o contradictorios
  (por ejemplo, una respuesta y un archivo a la vez).
- **SC-011**: Con **30** usuarios del personal y **30** consultas del administrado a la vez, el
  **95 %** de las respuestas de consulta, respuesta, conformidad y archivo llega en **2 segundos o
  menos** y sin errores (AC01, AC06).

## Fuera de alcance

- Observaciones, subsanación y la comunicación de un voucher no conforme al administrado (004, construida; la conformidad del voucher sigue sin implementar).
- Firma digital de respuestas (006) y reportes (007).
- Derivación múltiple (historia 5 de 003, diferida).
- Pagos o su verificación contra una entidad bancaria.
- Reabrir o desarchivar un expediente; eliminar expedientes; plazos de conservación del archivo.
- Recuperar, regenerar o reimprimir la clave de consulta extraviada.
- Cuenta, perfil o bandeja del administrado; consulta de varios expedientes a la vez.
- Respuesta redactada o generada por el sistema (plantillas de oficios).
- Asignar el expediente a una persona dentro del área; control de plazos o semáforos.
- Reemplazar el recorrido interno del personal por la opción C (textos reservados, hallazgo **h**
  de 003): esta especificación solo aplica ese criterio a la consulta del administrado.
- Cualquier módulo ajeno a la gestión documentaria.

## Supuestos

Los valores *configurables* son iniciales y quedan **pendientes de validación por el instituto**
(Principio III). Se pueden cambiar sin modificar el sistema (AC07): FR-001, FR-010, FR-017 y FR-020.

- **Competencia para responder [PENDIENTE]** (D-03, FR-001): cualquier área con atención vigente.
- **Quién del personal** responde, registra la conformidad y archiva: personal activo del área con
  rol Usuario de área o Dirección General. El Administrador del sistema no actúa sobre expedientes.
  Mesa de Partes solo archiva los expedientes de FR-021 porque no recibe atención.
- **Respuesta y derivación**: responder no cierra la derivación de atención; el área decide si
  después archiva, deriva o devuelve. Por eso «Respondido» es un estado derivado de las respuestas,
  no un cierre.
- **Estados para el administrado [PENDIENTE]**: *Recibido*, *En trámite*, *Respondido* y
  *Archivado* se calculan a partir de las derivaciones, las respuestas y el archivo; los nombres
  deben validarse con el instituto. No hay estados de observación (004: «Observado» es una condición, no un estado).
- **Límites de consulta**: los de FR-017 son valores iniciales de proyecto, no del instituto, y se
  ajustan con la experiencia real. El bloqueo por código puede usarse para molestar al
  administrado; es una limitación aceptada y acotada a 15 minutos.
- **Origen de la consulta**: se identifica por la dirección de red tal como la entrega el
  servidor de entrada; se acepta que varios administrados detrás de una misma red compartan el
  límite por origen.
- **Correo**: la notificación usa el correo que el administrado consignó en 002 (ADR-013). Si no
  hay correo, no hay aviso. El aviso solo indica que hay una respuesta y cómo consultarla.
- **Conformidad del voucher**: solo en trámites con costo (condiciones congeladas de 002). No se
  exige antes de responder ni se comunica al administrado en esta funcionalidad.
- **Documentos de respuesta**: cantidad y tamaño máximos según los límites de 002 para los
  adjuntos. El administrado solo descarga documentos de respuesta, nunca los presentados ni los de
  derivación.
- **Archivo de áreas**: un área puede archivar sin haber respondido (FR-020, configurable). Un
  expediente con derivaciones de conocimiento ya recibidas puede archivarse; esas derivaciones
  siguen dando acceso de solo lectura mientras estén vigentes (ADR-015), sin acción pendiente.
- **Sin reapertura [PENDIENTE]**: un archivo equivocado no se corrige en esta versión; el
  instituto debe definir si hace falta una función de reapertura (posible nueva funcionalidad).
- **Clave extraviada [PENDIENTE]**: el administrado que pierde su clave no puede consultar; el
  instituto debe decidir un procedimiento seguro de recuperación (002 lo dejó «para la consulta»;
  se pospone por el plazo de la versión lite).
- **Diseño existente**: el diseño interno de módulos y el C4 contemplan Respuestas y Consulta y el
  archivo; el plan de esta funcionalidad debe actualizar `docs/` y registrar los ADR que
  correspondan (por ejemplo, el acceso público de consulta).
- **Dependencias**: Derivación (puerto de acceso, ADR-015), Recepción (expediente, documentos,
  clave y correo), Historial (ADR-011), Notificaciones (ADR-013) y Administración (áreas, roles).
