# Especificación de funcionalidad: Observación y subsanación de expedientes (004-lite)

**Rama de la funcionalidad**: `004-observacion-subsanacion`

**Creada**: 2026-12-13

**Estado**: Construida (fases A a D, núcleo) con la verificación **incompleta**: faltan la corrida de cierre de integración y contrato (T069), el E2E, el recorrido manual y el k6; las fases recortables E1 a E4 **no se implementaron**. Ver [validacion.md](validacion.md)

**Entrada**: descripción del usuario: "Funcionalidad 004 – Observación y subsanación de expedientes".
Es una versión recortada (lite) por el plazo de entrega. Especifica solo el qué y el por qué.

**Trazabilidad**: RF17, RF18, RF19, RF20 · HU11, HU12 · RC05 · Principios I, II, III, IV y V de la
constitución (`.specify/memory/constitution.md`, líneas 29, 43, 44 y 87) · FR-029 y FR-030 de la 003 ·
spec 005 (líneas 117, 228 y 272) · ADR-018 (línea 86) · spec 007 (línea 293) · C4 nivel 3, módulo
Observaciones (líneas 37, 60 y 61). Se apoya en
[002-recepcion-expedientes](../002-recepcion-expedientes/spec.md) (expediente, documentos, correo),
[003-derivacion-expedientes](../003-derivacion-expedientes/spec.md) (atención vigente, solo lectura) y
[005-respuesta-consulta-archivo](../005-respuesta-consulta-archivo/spec.md) (consulta pública, aviso por
correo, archivo) y de [007-reportes-minimos](../007-reportes-minimos/spec.md) (estados del reporte).

**Etiquetas usadas**: **[CONFIRMADO]** (viene de una fuente del proyecto), **[PROPUESTA]** (valor
inicial que propone esta spec), **[SUPUESTO]** (se da por cierto sin confirmarlo), **[PENDIENTE]**
(lo debe confirmar el docente o el instituto) y **[DECISIÓN]** (ya tomada por el responsable).
No hay marcas [NEEDS CLARIFICATION]: lo no resuelto va como [PENDIENTE] con su valor inicial.

## Términos usados

- **Observación**: comunicación de un área al administrado de que su expediente tiene algo que
  completar o corregir, con un **motivo**. Es un registro nuevo e inmutable; no modifica el
  expediente ni sus derivaciones.
- **Observación vigente**: la que aún no se subsanó. Un expediente tiene **a lo sumo una**.
- **Observado**: **condición** del expediente mientras tiene una observación vigente. **No es una
  etapa ni un estado** del recorrido: el estado público (Recibido, En trámite, Respondido,
  Archivado) se calcula igual que antes. [CONFIRMADO] (spec 007, línea 293; ADR-018).
- **Subsanación**: el envío único del administrado con los documentos que atienden la observación
  vigente. La recibe el sistema con el **mismo código** del expediente; nunca se crea otro
  expediente. [CONFIRMADO] (constitución, línea 44).
- **Documento vigente / versión**: cada documento del expediente tiene una o más versiones. La
  **vigente** es la última que no fue reemplazada. Las versiones anteriores siguen existiendo y se
  pueden consultar. [CONFIRMADO] (constitución, línea 44).
- **AGREGA / REEMPLAZA**: lo que el administrado declara de cada documento que presenta: agrega un
  documento nuevo, o reemplaza (una nueva versión de) uno ya presentado.
- **Atención vigente**: derivación de finalidad atención, ya recibida, de un área sobre el
  expediente (003). Es el mismo criterio que da derecho a responder (005).
- **Lenguaje del administrado**: textos sin códigos internos, sin nombres de personal y sin
  indicaciones internas entre áreas (005).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Observar un expediente (Prioridad: P1)

Un usuario de un área que atiende un expediente registra una observación con el motivo, para que el
administrado complete lo que falta (HU11, RF17). Mesa de Partes no observa: lo que falte lo observa
el área competente. [CONFIRMADO] (constitución, línea 87; 003, FR-030).

**Por qué esta prioridad**: sin observación no hay subsanación; es el origen de todo el flujo y
evita que el administrado tenga que iniciar otro trámite.

**Prueba independiente**: con un expediente derivado para atención y recibido por un área, un usuario
de esa área registra una observación con motivo; se comprueba que queda en el historial con área,
responsable, motivo y fecha, que el expediente figura como observado, que sus derivaciones no
cambiaron y que Mesa de Partes y las áreas sin atención vigente no pueden observar.

**Escenarios de aceptación**:

1. **Dado** un expediente con atención vigente en mi área y sin observación vigente, **cuando**
   registro una observación con un motivo de 1 a 2000 caracteres, **entonces** el sistema la guarda
   con mi área, mi usuario, el motivo y la fecha y hora del servidor, el expediente queda observado
   y se registra el evento.
2. **Dado** el mismo caso, **cuando** el motivo está vacío, es solo espacios o supera 2000
   caracteres, **entonces** el sistema lo rechaza con un mensaje claro y no queda nada.
3. **Dado** un usuario de Mesa de Partes, **cuando** intenta observar cualquier expediente,
   **entonces** el sistema lo niega y registra el intento.
4. **Dado** un usuario de un área que solo tiene el expediente para conocimiento, o cuya atención
   aún no confirmó su recepción, o que no tiene derivación vigente, **cuando** intenta observar,
   **entonces** el sistema lo niega con el motivo y registra el intento.
5. **Dado** un expediente archivado, **cuando** el área intenta observarlo, **entonces** el sistema
   lo rechaza: un expediente archivado es de solo lectura.
6. **Dado** un expediente que ya tiene una observación vigente, **cuando** cualquier área intenta
   registrar otra, **entonces** el sistema lo rechaza e indica que ya hay una vigente.
7. **Dado** que dos usuarios intentan observar el mismo expediente a la vez, **cuando** ambas
   solicitudes llegan, **entonces** solo una queda registrada y la otra recibe el rechazo del
   escenario 6.
8. **Dado** una observación registrada, **cuando** se consulta el recorrido de derivaciones,
   **entonces** ninguna derivación fue modificada, cerrada ni eliminada. [CONFIRMADO] (003, FR-029).

---

### Historia de usuario 2 - El administrado se entera de la observación (Prioridad: P1)

El administrado recibe un correo que le avisa que su expediente tiene una observación y lo remite a
la consulta de seguimiento, donde ve el motivo y la fecha (HU12, RF18, RC05). [PROPUESTA] El correo
**no** lleva el motivo ni la clave de consulta, igual que el aviso de respuesta de la 005.

**Por qué esta prioridad**: una observación que el administrado no conoce no se subsana.

**Prueba independiente**: se observa un expediente con correo; se comprueba que se encola un aviso sin
motivo ni clave, que el área ve su estado, y que con código y clave el administrado ve la observación
vigente con motivo y fecha.

**Escenarios de aceptación**:

1. **Dado** un expediente con correo del administrado, **cuando** el área registra la observación,
   **entonces** en la misma operación se programa un aviso por correo que menciona el código del
   expediente y remite a la consulta, **sin** el motivo y **sin** la clave de consulta.
2. **Dado** un expediente sin correo (ingreso presencial sin correo), **cuando** el área observa,
   **entonces** la observación se registra, no hay error y el área ve el estado «sin correo».
3. **Dado** un aviso cuyo envío falla, **cuando** se agotan o no los reintentos, **entonces** la
   observación sigue registrada y vigente; el fallo y su causa quedan en el historial y el área ve el
   estado del aviso (PENDIENTE, ENVIADO, FALLIDO o SIN_CORREO). El reenvío manual por el personal no
   está en esta entrega (ver «Fuera de alcance»). [DECISIÓN]
4. **Dado** que no se puede programar el aviso o registrar el evento, **cuando** el área registra la
   observación, **entonces** no queda ni la observación ni el aviso (todo o nada).
5. **Dado** un expediente con observación vigente, **cuando** el administrado consulta con su código
   y clave correctos, **entonces** ve que tiene una observación vigente, su motivo y su fecha, en
   lenguaje del administrado, sin nombres de personal.
6. **Dado** un expediente sin observación vigente, **cuando** el administrado consulta, **entonces**
   no ve ningún apartado de observación, aunque haya tenido observaciones antes ya subsanadas.

---

### Historia de usuario 3 - Subsanar con el mismo código (Prioridad: P1)

El administrado presenta, en un solo envío, los documentos que atienden la observación, conservando
el código de su expediente (HU12, RF19, RF20). Cada documento declara si **agrega** uno nuevo o
**reemplaza** uno ya presentado. Se autentica con su código y clave en esa misma petición, sin
iniciar sesión ni obtener un token nuevo. [CONFIRMADO] (constitución, líneas 43 y 44).

**Por qué esta prioridad**: es el segundo y último paso del flujo; sin él la observación no tiene
salida y el administrado tendría que abrir otro trámite, lo que la constitución prohíbe.

**Prueba independiente**: con un expediente observado, se envía una subsanación con un documento que
agrega y otro que reemplaza; se comprueba que el código no cambia, que la observación queda cerrada,
que el documento reemplazado sigue existiendo como versión anterior, que cada documento queda con su
declaración y que todo consta en el historial.

**Escenarios de aceptación**:

1. **Dado** un expediente con observación vigente, **cuando** el administrado envía código, clave y
   uno o más documentos PDF o ZIP, cada uno declarado AGREGA o REEMPLAZA, **entonces** el sistema
   registra la subsanación, incorpora los documentos, cierra la observación y mantiene el código.
2. **Dado** un documento declarado REEMPLAZA que indica un documento vigente del expediente,
   **cuando** se registra la subsanación, **entonces** el nuevo es la versión vigente de ese
   documento y el anterior queda como versión anterior, intacto y consultable; ninguno se sobrescribe.
3. **Dado** un envío con un archivo que no es PDF ni ZIP, está dañado, protegido, supera 10 MB, o
   cuyo conjunto supera 30 MB, **cuando** se envía, **entonces** se rechaza **todo** el envío con el
   motivo, no se incorpora nada y la observación sigue vigente. Se aplica la misma validación del
   contenido que en la recepción (002).
4. **Dado** un documento declarado REEMPLAZA que apunta a un documento que no existe, que es de otro
   expediente o que ya fue reemplazado por otra versión, **cuando** se envía, **entonces** se
   rechaza **todo** el envío y el mensaje indica que debe reemplazarse la versión vigente.
5. **Dado** un expediente sin observación vigente, **cuando** se envía una subsanación con
   credenciales correctas, **entonces** el sistema la rechaza con un mensaje claro y no incorpora nada.
6. **Dado** un envío sin ningún documento, **cuando** se envía, **entonces** se rechaza.
7. **Dado** un envío repetido por el mismo formulario (reintento por red), **cuando** llega más de
   una vez, **entonces** se registra una sola subsanación.
8. **Dado** un expediente archivado con observación vigente, **cuando** se envía una subsanación,
   **entonces** el sistema la rechaza (archivado = solo lectura). Ver [PENDIENTE] 5.
9. **Dado** que ocurre un fallo al guardar un documento o al registrar el evento, **cuando** se
   procesa, **entonces** no queda nada de la subsanación y la observación sigue vigente.
10. **Dado** que el administrado necesita saber qué documento reemplazar, **cuando** consulta un
    expediente con observación vigente, **entonces** ve la lista de documentos vigentes que presentó
    (nombre, clase y fecha) para elegir, sin poder descargarlos en esta funcionalidad. [PROPUESTA]

---

### Historia de usuario 4 - El área ve lo observado y lo subsanado (Prioridad: P2)

El área ve en su bandeja y en el detalle que el expediente está observado y, tras la subsanación, qué
documentos se agregaron o reemplazaron, con sus versiones anteriores.

**Por qué esta prioridad**: sin esta vista el área no sabe que ya puede continuar ni qué cambió; aun
así, el flujo del administrado (historias 1 a 3) se prueba sin ella.

**Prueba independiente**: se observa un expediente y se lo subsana; el área con acceso lo ve marcado
como observado antes y, después, con la lista de documentos agregados o reemplazados y sus versiones.

**Escenarios de aceptación**:

1. **Dado** un expediente con observación vigente, **cuando** un área con derivación vigente abre su
   bandeja o el detalle, **entonces** lo ve marcado como observado, con el motivo, quién observó y
   cuándo. La marca no altera las etiquetas de estado ni de finalidad de la derivación. [PROPUESTA]
2. **Dado** una subsanación recibida, **cuando** el área abre el detalle, **entonces** ve cuándo se
   recibió y, por cada documento, si se agregó o reemplazó, cuál reemplazó y puede abrir también la
   versión anterior.
3. **Dado** un área sin derivación vigente del expediente, **cuando** intenta ver la observación o
   las versiones, **entonces** se le niega y queda registrado (misma regla de acceso de la 003).
4. **Dado** un expediente observado, **cuando** el Operador de Mesa de Partes abre su detalle,
   **entonces** ve la condición observado, solo de lectura, sin poder observar. [PROPUESTA]
5. **Dado** el detalle de un expediente, **cuando** el área lo abre, **entonces** ve el historial de
   observaciones anteriores (motivo, fechas y si fueron subsanadas).

---

### Historia de usuario 5 - El reporte no cambia (Prioridad: P2)

Un expediente observado cuenta en el reporte con el mismo estado que ve el ciudadano. «Observado» no
es un estado y no se crean reportes nuevos. [CONFIRMADO] (spec 007, línea 293; ADR-018, línea 86).

**Por qué esta prioridad**: ADR-018 obliga a quien cambie los hechos de estado a demostrar que el
reporte sigue coincidiendo con la consulta pública; aquí la demostración es que **no** cambian.

**Prueba independiente**: con expedientes en los cuatro estados, algunos observados, el reporte y la
consulta pública dan el mismo estado para cada uno, y el filtro «Observado» se rechaza.

**Escenarios de aceptación**:

1. **Dado** un expediente En trámite que se observa, **cuando** se consulta el estado público y el
   reporte, **entonces** ambos siguen mostrando «En trámite», antes, durante y después de la
   subsanación.
2. **Dado** expedientes observados y no observados, **cuando** se genera el reporte, **entonces** los
   conteos por estado son los mismos que sin observaciones.
3. **Dado** un filtro de estado «Observado», **cuando** se solicita el reporte, **entonces** se
   rechaza como valor inválido, como hoy.

---

### Casos límite

- **Observación sobre expediente archivado**: se rechaza (historia 1, escenario 5).
- **Segunda observación con una vigente**: se rechaza; hay que esperar la subsanación (escenario 6).
  Tras subsanar se puede observar de nuevo, y el historial conserva todas.
- **Subsanación sin observación vigente**: se rechaza tras autenticar; no incorpora nada (historia 3,
  escenario 5).
- **Archivo inválido**: se rechaza todo el envío con el motivo; nada queda a medias (escenario 3).
- **Expediente presencial sin correo**: se observa sin error; el área ve «sin correo»; el
  administrado se entera solo al consultar (historia 2, escenario 2). [PENDIENTE] 2.
- **Reemplazo de un documento ya reemplazado**: se rechaza todo el envío; solo se reemplaza la
  versión vigente (historia 3, escenario 4). Dos envíos simultáneos sobre el mismo documento: solo
  uno prospera.
- **Clave bloqueada**: si el código o el origen están bloqueados por intentos fallidos, la subsanación
  recibe la misma respuesta de bloqueo que la consulta, sin revelar si el código existe ni si hay
  observación, y no incorpora nada.
- **Código inexistente o clave errónea**: la misma respuesta, sin diferencia observable, y cuenta
  para los mismos límites que la consulta.
- **Respuesta con observación vigente**: el área puede responder y archivar; la respuesta **no**
  cierra la observación (fuera de alcance, [PENDIENTE] 3).
- **Área desactivada o sin correo del administrado más tarde**: la observación ya registrada no se
  altera; el aviso se rige por los estados de la 002.
- **Motivo con datos sensibles**: el motivo lo ve el administrado; el área debe redactarlo para él.

## Requisitos *(obligatorio)*

### Requisitos funcionales

**Observar (HU11, RF17)**

- **FR-001**: El sistema DEBE permitir que un usuario de un área con **atención vigente** (derivación
  de atención recibida) sobre el expediente registre una observación. [PROPUESTA] El criterio y los
  roles son los de responder (005); la competencia por tipo de trámite sigue **[PENDIENTE]** (D-03).
- **FR-002**: La observación DEBE llevar un motivo obligatorio de 1 a 2000 caracteres, sin contar los
  espacios sobrantes de los extremos, y se guarda con área, usuario, rol y fecha y hora del servidor,
  no editables.
- **FR-003**: Mesa de Partes NUNCA DEBE poder observar ni ver una acción para hacerlo. [CONFIRMADO]
  (constitución, línea 87).
- **FR-004**: El sistema NO DEBE permitir observar un expediente archivado.
- **FR-005**: Un expediente DEBE tener a lo sumo una observación vigente. Una segunda se rechaza
  mientras exista una vigente, incluso con solicitudes simultáneas. Puede haber varias a lo largo del
  tiempo; todas se conservan.
- **FR-006**: Una observación DEBE ser un registro inmutable; nunca se edita ni se elimina. Su cierre
  solo ocurre por una subsanación.
- **FR-007**: Una observación NO DEBE modificar, cerrar ni eliminar derivaciones, ni cambiar el estado
  público calculado del expediente. [CONFIRMADO] (003, FR-029).
- **FR-008**: «Observado» DEBE ser una condición derivada de la existencia de una observación
  vigente; el sistema NO DEBE guardar un estado «Observado».
- **FR-009**: Registrar una observación DEBE ser una operación única: o se registran la observación,
  el aviso (si hay correo) y su evento, o no queda nada. Repetir la misma solicitud (misma clave de
  formulario) no duplica la observación.
- **FR-010**: Un intento de observar sin permiso DEBE negarse y registrarse, sin revelar contenido del
  expediente a quien no tiene acceso.

**Comunicación al administrado (RF18, RC05)**

- **FR-011**: Al observar, si el expediente tiene correo, el sistema DEBE programar un aviso por correo
  al administrado, en la misma operación. [PROPUESTA] El aviso menciona el código del expediente y
  remite a la consulta; NO incluye el motivo ni la clave de consulta. **[PENDIENTE]** 1.
- **FR-012**: Sin correo, el sistema NO DEBE fallar; el área ve el estado «sin correo». Con correo, el
  área ve el estado del aviso (pendiente, enviado, fallido), como en la 005.
- **FR-013**: Si el envío del aviso falla, la observación DEBE seguir vigente. El aviso DEBE
  reintentarse automáticamente con los mismos reintentos y el mismo registro de fallo con su causa que
  ya existen (002, 005), y el área DEBE ver el estado del aviso: PENDIENTE, ENVIADO, FALLIDO o
  SIN_CORREO. El reenvío manual por el personal NO forma parte de esta entrega. [DECISIÓN]
- **FR-014**: El contenido del aviso DEBE escaparse y no incluir datos personales del administrado más
  allá del código del expediente.

**Consulta pública (HU12)**

- **FR-015**: La consulta de seguimiento DEBE informar, solo si hay observación vigente, que el
  expediente está observado, el motivo y la fecha de la observación, en lenguaje del administrado y sin
  nombres de personal. La observación DEBE mostrarse como un **aviso destacado** de la consulta; no
  se agregan pasos nuevos al recorrido público. [DECISIÓN] Sin observación vigente no muestra nada de
  observaciones.
- **FR-016**: La consulta NO DEBE agregar un estado a los cuatro estados públicos. [CONFIRMADO]
  (005, FR-006; 007, línea 293).
- **FR-017**: Con observación vigente, la consulta DEBE mostrar al administrado la lista de documentos
  vigentes que presentó (nombre, clase y fecha) para que pueda declarar cuál reemplaza. [DECISIÓN]
  de mantenerla en esta entrega; sigue como **[PENDIENTE]** 7 con el docente. No incluye la descarga
  de los documentos presentados.

**Subsanación (HU12, RF19, RF20)**

- **FR-018**: El administrado DEBE poder presentar una subsanación autenticándose con código y clave
  en la misma petición, sin sesión ni token adicional. La clave nunca viaja en la dirección ni se
  registra.
- **FR-019**: La subsanación DEBE conservar el código original del expediente; el sistema NO DEBE
  crear un expediente nuevo. [CONFIRMADO] (constitución, línea 44).
- **FR-020**: La subsanación DEBE presentarse en **un solo envío** con uno o más documentos. Cada
  documento DEBE declararse AGREGA o REEMPLAZA; si REEMPLAZA, DEBE indicar el documento vigente que
  reemplaza.
- **FR-021**: Cada archivo DEBE ser PDF o ZIP, de hasta 10 MB, y el envío de hasta 30 MB, con la misma
  validación del contenido que la recepción (002): PDF dañado, protegido o con contenido activo, ZIP
  cifrado, anidado o con contenido que no sea PDF se rechazan. [CONFIRMADO] (002) Además, el envío
  admite un número máximo de archivos (ver FR-038).
- **FR-038**: Un envío DEBE admitir como máximo **10 archivos**. Es un **límite técnico configurable**
  que protege al sistema, **no una regla institucional**: el instituto no lo definió y puede
  cambiarse sin modificar esta especificación. Un envío con más archivos se rechaza entero. [DECISIÓN]
- **FR-022**: Los documentos DEBEN versionarse y NUNCA sobrescribirse ni borrarse. De cada documento
  DEBE poder determinarse si fue agregado o reemplazado, cuándo y quién (el administrado), y cuál
  versión reemplaza. [CONFIRMADO] (constitución, línea 44).
- **FR-023**: Solo se PUEDE reemplazar la versión **vigente** de un documento del expediente. Reemplazar
  una versión ya reemplazada, un documento inexistente o de otro expediente rechaza todo el envío.
- **FR-024**: La subsanación DEBE cerrar la observación vigente en el mismo acto en que se incorporan
  los documentos. Si el envío se rechaza, la observación sigue vigente.
- **FR-025**: La subsanación solo se acepta con una observación vigente y un expediente no archivado;
  en otro caso se rechaza sin incorporar nada.
- **FR-026**: La subsanación DEBE ser todo o nada: documentos, cierre y eventos se confirman juntos.
  Un reenvío con la misma clave de formulario no duplica nada.
- **FR-027**: Los documentos de la subsanación DEBEN integrarse a la verificación periódica de
  integridad de documentos de la 002, y su entrega al personal DEBE verificar su huella antes de
  entregarlos (002, 003, 005).

**Vista del área**

- **FR-028**: La bandeja y el detalle del área con derivación vigente DEBEN mostrar si el expediente
  está observado, con motivo, área, fecha y estado del aviso.
- **FR-029**: Tras la subsanación, el detalle DEBE mostrar fecha de recepción y, por documento, si se
  agregó o reemplazó, cuál reemplazó y el acceso a la versión anterior, con la misma regla de acceso
  por derivación vigente (003).
- **FR-030**: El detalle DEBE mostrar el historial de observaciones del expediente (vigente y
  subsanadas). El Operador de Mesa de Partes ve la condición observado solo de lectura. [PROPUESTA]

**Historial (Principio I)**

- **FR-031**: El sistema DEBE registrar un evento por cada actuación: observación registrada,
  subsanación recibida, documento incorporado (agregado) y documento reemplazado, con actor, área
  (si aplica), fecha y hora, motivo (observación) y los datos mínimos de cada documento (nombre,
  tipo, tamaño y huella, sin su contenido). Los eventos de aviso programado, enviado y fallido
  reutilizan los de Notificaciones. [CONFIRMADO] (constitución, línea 29).
- **FR-032**: El actor de la subsanación DEBE registrarse como el administrado identificado por el
  expediente, sin su clave. Una consulta denegada DEBE registrar el intento sin revelar el contenido
  de la observación ni de los documentos.
- **FR-033**: Las operaciones sensibles (observar, subsanar, entregar versiones anteriores) DEBEN
  registrar su evento **antes** de entregar o confirmar el resultado; si el registro falla, no se
  entrega ni se aplica nada. [CONFIRMADO] (ADR-022 como patrón).

**Seguridad**

- **FR-034**: La subsanación DEBE contar para los **mismos límites y contadores** de la consulta
  pública, por código y por origen, y fallar cerrado si no se pueden aplicar. Un código inexistente,
  una clave errónea, una forma inválida y un bloqueo DEBEN dar la misma respuesta que en la consulta,
  sin revelar si el código existe, si hay observación ni su contenido. [CONFIRMADO] (005, FR-016, FR-017).
- **FR-035**: Un envío válido DEBE devolver la reserva de intentos, como una consulta acertada; los
  fallos de contenido de los archivos, una vez autenticado, no cuentan como intentos de clave.
- **FR-036**: El motivo de la observación NUNCA DEBE viajar por correo.

**Reportes (ADR-018)**

- **FR-037**: El reporte NO DEBE cambiar. Un expediente observado DEBE contar en el reporte con el
  mismo estado que la consulta pública, y el filtro «Observado» DEBE seguir rechazándose.
  [CONFIRMADO] (007, línea 293; ADR-018, línea 86).

### Entidades clave

- **Observación**: registro inmutable de un expediente. Motivo, área, responsable y rol, fecha y hora,
  si tiene correo el estado de su aviso, y su cierre (la subsanación que la cierra, con su fecha). A lo
  sumo una vigente por expediente.
- **Subsanación**: el envío del administrado que cierra una observación. Fecha y hora, observación que
  cierra y los documentos que incorpora. Sin sesión ni cuenta.
- **Versión de documento**: cada documento del expediente es una cadena de versiones. Cada versión
  tiene su declaración (AGREGA o REEMPLAZA), a qué versión reemplaza, quién y cuándo la incorporó y su
  huella. Los documentos de la 002 son la versión inicial de su cadena.
- **Aviso de observación**: envío de Notificaciones con una plantilla propia, ligado al expediente;
  hereda los estados y reintentos existentes.
- **Condición observado**: no se guarda; se deduce de que exista una observación vigente.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: Un usuario de un área con atención vigente registra una observación en menos de 1
  minuto, desde que abre el detalle del expediente.
- **SC-002**: En el 100 % de las observaciones registradas con correo, el aviso queda programado en la
  misma operación y en el 0 % contiene el motivo o la clave de consulta (verificado sobre el contenido
  del aviso).
- **SC-003**: Un administrado que recibe el aviso completa la subsanación (consultar, elegir los
  documentos, declararlos y enviar) en menos de 5 minutos en una prueba con 5 personas, y al menos 4
  la completan sin ayuda.
- **SC-004**: En el 100 % de los casos de subsanación, el código del expediente no cambia y no se crea
  ningún expediente nuevo.
- **SC-005**: En el 100 % de los reemplazos, la versión anterior sigue consultable por el personal con
  acceso, con la huella verificada; **0** documentos se sobrescriben o borran.
- **SC-006**: En el 100 % de las subsanaciones rechazadas (archivo inválido, reemplazo inválido, sin
  observación vigente, archivado, fallo del registro), no queda ningún documento, evento de
  incorporación ni cambio en la observación.
- **SC-007**: **0** diferencias observables (contenido, forma y tiempo dentro del margen definido por
  la 005) entre un código inexistente y una clave errónea al enviar una subsanación; con el límite
  superado, todas las solicitudes reciben la misma respuesta de bloqueo.
- **SC-008**: **0** derivaciones modificadas por una observación o una subsanación (comparación antes y
  después en el 100 % de las pruebas).
- **SC-009**: En una prueba con expedientes en los cuatro estados, algunos observados, el reporte y la
  consulta pública coinciden en el estado del 100 % de los expedientes, y el filtro «Observado» se
  rechaza.
- **SC-010**: Con dos solicitudes simultáneas para observar el mismo expediente, o para reemplazar el
  mismo documento, exactamente **una** prospera en el 100 % de las repeticiones de la prueba.
- **SC-011**: Cada observación, subsanación y documento incorporado o reemplazado tiene su evento en el
  historial; **0** actuaciones sin evento.
- **SC-012**: La consulta de seguimiento y la bandeja del área mantienen los tiempos de respuesta de la
  005 con observaciones y versiones (sin degradación medible en la prueba de carga existente).

## Fuera de alcance

- **Plazos de subsanación y vencimientos**: no hay Reglamento Interno; esta spec NO define plazos, ni
  consecuencias por no subsanar (archivo, abandono, caducidad). La observación permanece vigente hasta
  que se subsane. [PENDIENTE] 4.
- **Subsanación registrada por el Operador de Mesa de Partes** (por ejemplo, documentos entregados en
  ventanilla): no se incluye; solo el administrado subsana, por la consulta.
- **Aviso por correo al área cuando el administrado subsana**: no se incluye; el área ve la subsanación
  en su bandeja y su detalle.
- **Bloqueo de respuesta o de archivo con observación vigente**: no se incluye. Un área puede responder
  o archivar un expediente observado. Limitación documentada, **[PENDIENTE]** 3.
- **Conformidad del voucher** (005, fase 5): un voucher no conforme se podrá comunicar mediante una
  observación (005, líneas 117 y 272), pero la conformidad no se implementa aquí.
- **Firma digital** (ADR-023) de observaciones o de documentos.
- **Reportes nuevos** y filtros por observación: el reporte no cambia (FR-037).
- **Reenvío manual del aviso de observación** por el personal: no se incluye en la primera entrega
  (el aviso se reintenta automáticamente y el área ve su estado, FR-013). El reenvío existente de
  Recepción solo reenvía el cargo. [DECISIÓN]
- **Pasos nuevos en el recorrido público** («observación registrada», «subsanación recibida»): no se
  incluyen; la observación se muestra como aviso destacado (FR-015). [DECISIÓN]
- **Descarga por el administrado** de los documentos que presentó o de sus versiones anteriores.
- **Competencia por tipo de trámite** (D-03): sigue el criterio de la 005.
- **Notificaciones por otros canales** (mensajes de texto) y recordatorios.

## Limitaciones de esta entrega

Lo que la entrega **no** hace, además de lo ya listado en «Fuera de alcance»:

- **Fases recortables no implementadas (E1 a E4)**, por falta de tiempo antes del corte (lunes 2026-12-14, 14:00), en el
  orden de recorte pactado: **E1** marca de solo lectura «Observado» en Mesa de Partes (D6); **E2** historial de
  observaciones anteriores en pantalla (D5; la API sigue devolviéndolo en `GET …/observaciones`); **E3** marca
  «observado» en las bandejas (D1); **E4** reenvío manual del aviso (A10, opcional). El puerto `CondicionObservado`
  y `crearCondicionObservado` existen, pero ningún módulo los usa.
- **Sin pasos nuevos en el recorrido público** («observación registrada», «subsanación recibida»): la observación es un
  aviso destacado (FR-015).
- **Responder y archivar con observación vigente no se impide** ([PENDIENTE] 3).
- **Sin aviso al área** cuando el administrado subsana, y **sin descarga por el administrado** de sus documentos.
- FR-029 de la 003 (presentación del expediente observado en las bandejas) sigue **Parcial**, porque E3 no se hizo.

## Dependencias

- **Recepción (002)**: datos del expediente y del administrado (correo), y los documentos presentados,
  que pasan a ser la versión inicial de cada cadena. El expediente y sus documentos no se modifican.
- **Notificaciones (002)**: cola y reintentos. Agrega una **plantilla de aviso de
  observación**. Esto exige una migración, y [DECISIÓN] la 004 usará el número **013**; la reserva de
  la fase 5 de la 005 (conformidad del voucher) pasaría al **014** si algún día se hace. Como la
  fase 5 no está implementada, ninguna base ya migrada se ve afectada.
- **Derivación (003)**: solo lectura, para saber si un área tiene atención vigente y si el expediente
  está archivado. No se modifica ninguna derivación.
- **Consulta (005)**: autenticación por código y clave, límites y contadores, y el modelo de la
  consulta pública, que se extiende con la observación vigente y la lista de documentos.
- **Historial (001)**: nuevos eventos, sin cambios en la inmutabilidad.
- **Reportes (007)**: sin cambios; solo pruebas de que siguen coincidiendo.

## Supuestos

- [CONFIRMADO] El administrado no tiene cuenta: toda la interacción pública usa código y clave (002,
  005).
- [SUPUESTO] El administrado conserva su clave de consulta; recuperarla queda fuera de esta spec,
  como en la 005.
- [PROPUESTA] La observación vigente se cierra solo con una subsanación; una subsanación parcial no
  existe: un envío siempre cierra la vigente.
- [PROPUESTA] Pueden reemplazarse los documentos presentados (también el voucher) y las versiones de
  una subsanación anterior; los documentos de respuesta y de derivación no se reemplazan.
- [PROPUESTA] El motivo se muestra al administrado tal cual lo escribió el área; no hay un campo
  interno aparte.
- [PROPUESTA] Un expediente observado sigue visible en las bandejas como cualquier otro, con una marca.
- [SUPUESTO] La zona horaria de las fechas es la de Lima, como en el resto del sistema.
- [SUPUESTO] El volumen esperado es bajo (una minoría de expedientes se observa), por lo que no se
  fijan metas de capacidad nuevas más allá de SC-012.

## Pendientes para el docente

1. **[PENDIENTE] Aviso sin motivo.** ¿Es suficiente que el correo avise solo que hay una observación
   y remita a la consulta, sin incluir el motivo? Valor inicial: sin motivo y sin clave.
2. **[PENDIENTE] Administrado sin correo.** Para ingresos presenciales sin correo, ¿cómo se entera el
   administrado de la observación? Valor inicial: solo al consultar su expediente; no hay otro canal.
3. **[PENDIENTE] Respuesta o archivo con observación vigente.** ¿Debe impedirse responder o archivar
   un expediente observado? Valor inicial: **no se impide**; limitación documentada.
4. **[PENDIENTE] Plazos.** ¿Hay un plazo para subsanar y qué ocurre al vencer? Valor inicial: no hay
   plazo ni consecuencia; la spec no inventa reglas institucionales.
5. **[PENDIENTE] Observación vigente y archivo.** Si un expediente se archiva con una observación
   vigente, ¿se puede aún subsanar? Valor inicial: no (archivado es solo lectura), y la consulta
   indica al administrado que el expediente está archivado.
6. **[PENDIENTE] Competencia (D-03).** ¿Qué áreas son competentes para observar según el tipo de
   trámite? Valor inicial: cualquier área con atención vigente.
7. **[PENDIENTE] Visibilidad de documentos.** ¿Debe el administrado ver los nombres de los documentos
   que presentó para declarar el reemplazo (FR-017)? Valor inicial: sí, solo la lista, sin descarga.
