# Especificación de funcionalidad: Base y administración del sistema

**Rama de la funcionalidad**: `001-base-administracion`

**Creada**: 2026-12-01

**Estado**: Aprobada (2026-12-01)

**Entrada**: descripción del usuario: "Base y administración del Sistema de Gestión Documentaria
– Mesa de Partes del IES Público Manuel Antonio Hierro Pozo: acceso del personal (RF28), usuarios
y roles (RF29, HU18), áreas (RF30), catálogo de tipos de trámite (RF31, HU19) e historial
inalterable (RF32)."

**Trazabilidad**: RF28, RF29, RF30, RF31, RF32 · HU18, HU19 · AC03, AC04, AC05, AC07 ·
RC06 · Principios I, III, IV y VII de la constitución.

## Clarificaciones

### Sesión 2026-12-01

- P: ¿Cuántos intentos fallidos seguidos de inicio de sesión bloquean la cuenta y por cuánto
  tiempo? → R: 5 intentos fallidos consecutivos bloquean la cuenta 15 minutos, con desbloqueo
  automático; ambos valores son configurables.
- P: ¿Una persona trabaja en una sola área a la vez o puede estar asignada a varias áreas al
  mismo tiempo? → R: una sola área a la vez; cubrir otra área implica cambiar la asignación.
- P: ¿Qué condiciones mínimas debe cumplir una contraseña? → R: mínimo 15 caracteres, sin
  reglas de composición.
- P: ¿Todo usuario debe tener un área asignada, o algunos roles pueden no tenerla? → R: todo
  usuario tiene un área, sin excepción (el Administrador del sistema pertenece, por ejemplo, al
  área de TI).
- P: ¿Quién verifica la integridad del historial y cuándo? → R: automáticamente una vez al día
  y, además, bajo demanda por el Administrador del sistema; cada resultado se registra como
  evento y, si se detecta una alteración, se alerta al administrador en su siguiente inicio de
  sesión. *(Nota posterior del 2026-12-01: por decisión del responsable, FR-029 amplía la alerta
  también a las verificaciones que terminan con error.)*

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Acceso del personal al sistema (Prioridad: P1)

Una persona del instituto (Operador de Mesa de Partes, Usuario de área, Dirección General o
Administrador del sistema) ingresa su usuario y contraseña para empezar a trabajar. Si los datos
son correctos y su cuenta está activa, entra al sistema con las funciones de su rol y su área;
al terminar, cierra la sesión. Todo intento de ingreso, exitoso o fallido, queda registrado.

**Por qué esta prioridad**: sin autenticación no puede habilitarse ninguna otra operación
interna; es el requisito mínimo para que solo el personal autorizado opere el sistema.

**Prueba independiente**: con un usuario inicial precargado, se verifica que pueda ingresar,
que un usuario con contraseña errónea o desactivado no pueda, que cerrar sesión impida seguir
operando y que cada intento quede en el historial.

**Escenarios de aceptación**:

1. **Dado** un usuario activo con credenciales correctas, **cuando** inicia sesión, **entonces**
   accede al sistema con las funciones de su rol y su área, y se registra un evento de inicio de
   sesión exitoso con el usuario, la fecha y hora del servidor y el resultado.
2. **Dado** un usuario que escribe una contraseña incorrecta, **cuando** intenta iniciar sesión,
   **entonces** el sistema niega el acceso con un mensaje que no revela si el usuario existe, y
   registra un evento de intento fallido con el usuario intentado, la fecha y hora y el resultado.
3. **Dado** un usuario desactivado, **cuando** intenta iniciar sesión con credenciales correctas,
   **entonces** el sistema niega el acceso y registra el intento fallido.
4. **Dado** un usuario con sesión iniciada, **cuando** cierra la sesión, **entonces** ya no puede
   realizar ninguna operación interna sin volver a autenticarse, y se registra el cierre.
5. **Dada** una persona sin sesión iniciada, **cuando** intenta acceder a cualquier función
   interna, **entonces** el sistema le exige autenticarse primero.
6. **Dado** cualquier intento de inicio de sesión, **cuando** se revisa lo que el sistema guardó,
   **entonces** en ningún lugar aparece la contraseña escrita.
7. **Dado** un usuario con contraseña asignada por el administrador, **cuando** inicia sesión,
   **entonces** el sistema le exige cambiarla antes de permitir cualquier otra operación, y
   registra el cambio.
8. **Dado** un usuario que cambia su contraseña, **cuando** escribe una de 14 caracteres,
   **entonces** el sistema la rechaza indicando el mínimo de 15 caracteres.
9. **Dado** un usuario que cambia su contraseña, **cuando** escribe una que figura en la lista
   de contraseñas bloqueadas, **entonces** el sistema la rechaza por ser común o previsible.

---

### Historia de usuario 2 - Historial inalterable de actuaciones (Prioridad: P1)

Cada actuación realizada en el sistema (inicios de sesión y todas las operaciones de
administración) genera un evento que indica quién actuó, qué acción hizo, sobre qué registro,
cuándo (fecha y hora del servidor) y con qué detalle. Nadie, ni siquiera el administrador, puede
modificar ni borrar un evento. Este mecanismo queda disponible para que las funcionalidades
posteriores (recepción, derivación, observación, respuesta, firma) registren sus propios eventos.

**Por qué esta prioridad**: la trazabilidad total (Principio I) es condición para el valor
probatorio del sistema; todas las demás historias dependen de poder registrar eventos.

**Prueba independiente**: se realizan varias operaciones (inicio de sesión, creación de un
área) y se verifica que cada una produjo su evento con todos los datos, que ningún rol puede
editarlo ni borrarlo y que una alteración forzada fuera del sistema se detecta.

**Escenarios de aceptación**:

1. **Dada** cualquier operación de administración completada, **cuando** se revisa el historial,
   **entonces** existe exactamente un evento con actor, acción, registro afectado, fecha y hora del
   servidor y detalle (valores anteriores y nuevos cuando hubo cambios).
2. **Dada** una operación que falla o se cancela, **cuando** se revisa el historial, **entonces**
   no existe un evento que la presente como realizada, y el cambio tampoco se aplicó.
3. **Dado** un usuario con rol Administrador del sistema, **cuando** intenta modificar o eliminar
   un evento por cualquier medio que ofrezca el sistema, **entonces** el sistema no lo permite.
4. **Dado** un evento alterado o eliminado directamente en el almacenamiento, fuera del sistema,
   **cuando** se verifica la integridad del historial, **entonces** la alteración se detecta e
   identifica el punto del historial afectado.
5. **Dado** un evento referido a un usuario, área o tipo de trámite que luego fue desactivado,
   **cuando** se consulta el evento, **entonces** sigue mostrando ese registro identificado.
6. **Dada** una alerta de integridad sin revisar, **cuando** cualquier administrador inicia
   sesión, **entonces** la ve; **y cuando** uno de ellos la marca como revisada, **entonces**
   deja de mostrarse a todos los administradores y la revisión queda registrada en el historial.
7. **Dado** que falta el registro externo de control del historial, o que un evento no figura en
   él, **cuando** se verifica la integridad, **entonces** la verificación no se da por correcta,
   se registra como error y los administradores ven la alerta con el motivo en su siguiente
   inicio de sesión.

---

### Historia de usuario 3 - Gestión de usuarios, roles y áreas asignadas (Prioridad: P2)

El Administrador del sistema crea las cuentas del personal, les asigna un rol (Operador de Mesa
de Partes, Usuario de área, Dirección General o Administrador del sistema) y el área en la que
trabajan, edita sus datos, y los activa o desactiva. Como las funciones se asignan por encargo,
el rol y el área de una persona pueden cambiar con el tiempo, y el sistema conserva cuándo y
quién hizo cada cambio.

**Por qué esta prioridad**: permite operar con el personal real y aplicar el principio de
permisos mínimos por rol y área (Principio IV, AC04); depende del acceso (Historia 1).

**Prueba independiente**: el administrador crea un usuario con rol y área, este inicia sesión y
solo ve las funciones de su rol; luego se le cambia el área, se le desactiva y se verifica que
ya no pueda ingresar y que todos los cambios estén en el historial.

**Escenarios de aceptación**:

1. **Dado** el administrador con sesión iniciada, **cuando** crea un usuario con nombre completo,
   nombre de usuario único, rol, área y contraseña inicial, **entonces** el usuario queda activo y
   se registra el evento de creación (sin la contraseña).
2. **Dado** un nombre de usuario ya existente, activo o desactivado, **cuando** el administrador
   intenta crear otro usuario con el mismo nombre, **entonces** el sistema lo rechaza.
3. **Dado** un usuario existente, **cuando** el administrador le cambia el rol o el área,
   **entonces** el cambio rige desde ese momento, el historial registra el valor anterior, el
   nuevo, quién lo cambió y cuándo, y las actuaciones previas del usuario conservan el rol y el
   área que tenía al realizarlas.
4. **Dado** un usuario activo, **cuando** el administrador lo desactiva, **entonces** no puede
   iniciar sesión, cualquier sesión abierta suya deja de permitir operaciones y el usuario sigue
   apareciendo en el historial.
5. **Dado** un usuario desactivado, **cuando** el administrador lo reactiva, **entonces** puede
   volver a iniciar sesión y se registra el evento.
6. **Dado** un usuario sin rol Administrador del sistema, **cuando** intenta acceder a la gestión
   de usuarios, áreas o catálogo, **entonces** el sistema lo niega y registra el intento.
7. **Dado** un área desactivada, **cuando** el administrador intenta asignarla a un usuario,
   **entonces** el sistema no lo permite.
8. **Dado** el administrador con sesión iniciada, **cuando** consulta el listado de usuarios, el
   detalle de uno o su historial de asignaciones, **entonces** el historial registra la consulta
   con el actor y los filtros o el usuario consultado, sin los datos devueltos.

---

### Historia de usuario 4 - Gestión de áreas de la institución (Prioridad: P2)

El Administrador del sistema registra las áreas de la institución (por ejemplo, Mesa de Partes,
Secretaría Académica, Dirección General), edita sus datos y las activa o desactiva, sin
necesidad de cambios en el sistema (AC07).

**Por qué esta prioridad**: los usuarios y los tipos de trámite necesitan un área; es requisito
previo de las Historias 3 y 5.

**Prueba independiente**: el administrador registra un área nueva, la asigna a un usuario y la
usa como destino de un tipo de trámite; luego la desactiva y se verifica que ya no se ofrezca
para nuevas asignaciones pero siga visible en el historial.

**Escenarios de aceptación**:

1. **Dado** el administrador con sesión iniciada, **cuando** registra un área con un nombre que no
   existe, **entonces** el área queda activa y se registra el evento.
2. **Dado** un nombre de área ya registrado, **cuando** se intenta registrar otra con el mismo
   nombre, **entonces** el sistema lo rechaza.
3. **Dada** un área activa, **cuando** el administrador la desactiva, **entonces** ya no se ofrece
   para asignar usuarios ni como destino de tipos de trámite, y sigue apareciendo en el historial.
4. **Dada** un área con usuarios activos o con tipos de trámite activos que la tienen como
   destino, **cuando** el administrador intenta desactivarla, **entonces** el sistema le advierte
   cuántos usuarios y cuántos tipos de trámite la usan, sin mostrar sus nombres, y no la desactiva
   hasta que se reasignen; para saber quiénes son, el administrador consulta el listado de
   usuarios filtrado por el área (consulta que se registra, FR-035) y el de tipos de trámite
   filtrado por área destino.

---

### Historia de usuario 5 - Catálogo de tipos de trámite (Prioridad: P3)

El Administrador del sistema registra y mantiene los tipos de trámite según el Manual de
Procesos Académicos vigente: nombre, requisitos, costo (que puede ser gratuito), plazo de
atención y área destino. Puede activarlos o desactivarlos; solo los activos se ofrecerán al
presentar un trámite. Un cambio en el catálogo solo afecta a los trámites que se presenten
después.

**Por qué esta prioridad**: es imprescindible antes de recibir expedientes, pero depende de que
existan áreas y puede cargarse una vez operativa la administración básica.

**Prueba independiente**: el administrador registra un tipo de trámite, lo edita y lo desactiva;
se verifica la lista de tipos ofrecibles en cada momento y que las condiciones anteriores sigan
recuperables con su periodo de vigencia.

**Escenarios de aceptación**:

1. **Dado** el administrador con sesión iniciada, **cuando** registra un tipo de trámite con
   nombre, cero o más requisitos, costo (monto en soles o "gratuito"), plazo de atención en días
   hábiles y un área destino activa, **entonces** el tipo queda activo y se registra el evento.
2. **Dado** un tipo de trámite con datos incompletos o inválidos (sin área destino, costo
   negativo, plazo nulo o negativo), **cuando** se intenta guardar, **entonces** el sistema lo
   rechaza indicando qué falta.
3. **Dado** un tipo de trámite activo, **cuando** el administrador cambia su costo, requisitos,
   plazo o área destino, **entonces** se conservan las condiciones anteriores con su periodo de
   vigencia, las nuevas rigen desde ese momento y el historial registra ambos valores.
4. **Dado** un tipo de trámite desactivado, **cuando** se consulta la lista de tipos que se
   ofrecerán al presentar un trámite, **entonces** no aparece; al reactivarlo vuelve a aparecer.
5. **Dados** tipos de trámite activos e inactivos, **cuando** se consulta la lista ofrecible,
   **entonces** contiene exactamente los activos con un área destino activa.

---

### Casos límite

- **Último administrador**: el sistema no permite desactivar ni quitar el rol de Administrador
  del sistema al único administrador activo, para no dejar el sistema sin gestión posible.
- **Autodesactivación**: un administrador no puede desactivarse a sí mismo.
- **Primer acceso**: al instalarse, el sistema debe contar con una cuenta de administrador
  inicial asignada a un área inicial (por ejemplo, la de TI); su primera acción registrada es
  su propio inicio de sesión.
- **Usuario inexistente**: un intento con un nombre de usuario que no existe se registra igual
  que cualquier intento fallido y el mensaje al usuario es idéntico.
- **Intentos fallidos repetidos**: tras 5 intentos fallidos consecutivos la cuenta se bloquea
  15 minutos y luego se desbloquea sola; mientras dura el bloqueo, ni la contraseña correcta
  permite ingresar. Un inicio de sesión exitoso reinicia el conteo. El bloqueo y su fin se
  registran en el historial; el fin se registra en el primer intento de inicio de sesión
  posterior al vencimiento, e indica en su detalle la hora en que el bloqueo venció.
- **Cambio de rol con sesión abierta**: si a un usuario se le cambia el rol, el área o se le
  desactiva mientras tiene una sesión abierta, sus siguientes operaciones se evalúan con los
  permisos vigentes, no con los del momento en que inició sesión.
- **Datos con nombres parecidos**: la unicidad de nombres de usuario y áreas no distingue
  mayúsculas, minúsculas ni espacios al inicio o al final.
- **Falla al registrar el evento**: si el evento de una operación no puede registrarse, la
  operación no se aplica (Principio I).

## Requisitos *(obligatorio)*

### Requisitos funcionales

**Acceso del personal (RF28)**

- **FR-001**: El sistema DEBE exigir autenticación con usuario y contraseña antes de permitir
  cualquier operación interna.
- **FR-002**: El sistema DEBE permitir al usuario cerrar su sesión; tras cerrarla, ninguna
  operación interna es posible sin autenticarse de nuevo.
- **FR-003**: El sistema DEBE cerrar automáticamente la sesión tras un periodo de inactividad
  configurable.
- **FR-004**: El sistema DEBE registrar cada intento de inicio de sesión, exitoso o fallido, con
  el usuario intentado, la fecha y hora del servidor y el resultado (y el motivo del fallo:
  credenciales inválidas, usuario desactivado o cuenta bloqueada).
- **FR-005**: El sistema NUNCA DEBE almacenar ni registrar la contraseña en forma legible, ni en
  los datos de usuario ni en el historial.
- **FR-006**: El mensaje de fallo de inicio de sesión DEBE ser el mismo sin importar si el
  usuario existe, está desactivado o la contraseña es incorrecta.
- **FR-007**: El sistema DEBE bloquear una cuenta durante 15 minutos tras 5 intentos fallidos
  consecutivos, desbloquearla automáticamente al vencer ese plazo y registrar el bloqueo. Ambos
  valores DEBEN ser configurables.
- **FR-008**: Un usuario desactivado NO DEBE poder iniciar sesión, y sus sesiones abiertas DEBEN
  dejar de permitir operaciones en cuanto se desactiva.
- **FR-032**: El sistema DEBE exigir que el usuario cambie la contraseña asignada por el
  administrador (al crear la cuenta o al reasignarla) en su siguiente inicio de sesión, antes de
  permitirle cualquier otra operación. El cambio de contraseña se registra en el historial sin
  incluir la contraseña.
- **FR-033**: El sistema DEBE aceptar solo contraseñas de 15 caracteres o más, tanto las que
  asigna el administrador como las que elige el usuario, sin exigir reglas de composición
  (mayúsculas, números o símbolos); DEBE rechazar las más cortas indicando el mínimo requerido.
  Además:
  - la contraseña DEBE ser distinta del nombre de usuario y, cuando la elige el usuario,
    distinta de la contraseña asignada por el administrador;
  - el sistema DEBE rechazar contraseñas comunes o previsibles según una lista de contraseñas
    bloqueadas, que incluya términos propios del instituto;
  - la contraseña NO DEBE contener el nombre de usuario (comparados tras normalizar mayúsculas y
    tildes), porque NIST SP 800-63B rev. 4 pide rechazar valores propios del contexto del
    servicio y del usuario;
  - la contraseña DEBE tener como máximo 128 caracteres: NIST exige admitir al menos 64, y el
    tope evita que una contraseña desmedida consuma tiempo de cálculo del hash;
  - se aceptan espacios y tildes;
  - NO hay vencimiento periódico: la contraseña solo cambia por reasignación del administrador
    o por decisión del usuario;
  - el mínimo de 15 caracteres es configurable.
- **FR-034**: El sistema DEBE cerrar la sesión al cumplir una duración máxima, aunque haya
  actividad; el valor inicial es 12 horas, configurable y pendiente de validación por el
  instituto.

**Usuarios y roles (RF29, HU18)**

- **FR-009**: El Administrador del sistema DEBE poder crear, editar, activar y desactivar
  usuarios.
- **FR-010**: Cada usuario DEBE tener un nombre de usuario único, nombre completo, un rol y
  exactamente un área a la vez; para que cubra otra área, el administrador cambia su asignación.
  Esto rige para todos los roles, sin excepción, incluido el Administrador del sistema; el
  sistema NO DEBE permitir guardar un usuario sin área.
- **FR-011**: El sistema DEBE ofrecer exactamente cuatro roles: Operador de Mesa de Partes,
  Usuario de área, Dirección General y Administrador del sistema.
- **FR-012**: El sistema DEBE permitir cambiar el rol y el área de un usuario, conservando el
  historial de asignaciones (rol, área, desde cuándo, hasta cuándo, quién la hizo).
  _Nota (2026-12-09, spec 003): en la ficha del usuario, guardar el nombre, cambiar la asignación o
  cambiar el estado no descarta lo que la persona editó y aún no guardó en otro formulario de la
  ficha. Solo "Recargar" tras un conflicto (412) reemplaza todo por lo del servidor._
- **FR-013**: Un cambio de rol o de área NO DEBE alterar el rol y el área con que quedaron
  registradas las actuaciones anteriores del usuario (los datos del actor se definen en FR-026).
- **FR-014**: El sistema DEBE permitir a cada usuario solo las funciones de su rol vigente; las
  funciones de administración (usuarios, áreas, catálogo) son exclusivas del Administrador del
  sistema.
- **FR-015**: Todo intento de acceder a una función no permitida por el rol DEBE denegarse y
  registrarse.
- **FR-016**: El sistema NO DEBE permitir desactivar ni retirar el rol al último Administrador
  del sistema activo, ni que un administrador se desactive a sí mismo.
- **FR-035**: Toda consulta de datos de usuarios (listado, detalle y asignaciones) DEBE
  registrarse en el historial con el actor, los filtros o el identificador consultado, conforme
  al Principio IV y a la Ley N.° 29733.

**Áreas (RF30)**

- **FR-017**: El Administrador del sistema DEBE poder registrar, editar, activar y desactivar
  áreas, sin requerir cambios en el sistema.
- **FR-018**: El nombre de cada área DEBE ser único.
- **FR-019**: Un área desactivada NO DEBE ofrecerse para asignar usuarios ni como destino de
  tipos de trámite.
- **FR-020**: El sistema NO DEBE desactivar un área que tenga usuarios activos asignados o tipos
  de trámite activos que la tengan como destino; DEBE informar **cuántos** usuarios activos y
  cuántos tipos de trámite activos la usan, sin nombres ni otros datos. Para identificarlos, el
  administrador usa el listado de usuarios filtrado por área (registrado por FR-035) y el listado
  de tipos de trámite filtrado por área destino. Justificación: minimización de datos (Ley
  N.° 29733).

**Catálogo de tipos de trámite (RF31, HU19)**

- **FR-021**: El Administrador del sistema DEBE poder registrar, editar, activar y desactivar
  tipos de trámite, sin requerir cambios en el sistema.
- **FR-022**: Cada tipo de trámite DEBE tener: nombre único, una lista de requisitos (cero o más), costo
  (monto en soles mayor o igual a cero; cero significa gratuito), plazo de atención en días hábiles (entero positivo) y un área destino activa.
- **FR-023**: El sistema DEBE conservar cada versión de las condiciones de un tipo de trámite
  (requisitos, costo, plazo, área destino) con su periodo de vigencia, de modo que un expediente
  presentado en una fecha pueda referirse a las condiciones vigentes en esa fecha.
- **FR-024**: Un cambio en el catálogo NO DEBE alterar las condiciones de los expedientes ya
  presentados.
- **FR-025**: El sistema DEBE proporcionar la lista de tipos de trámite ofrecibles: solo los
  activos cuya área destino esté activa.

**Historial inalterable (RF32)**

- **FR-026**: El sistema DEBE registrar un evento por cada actuación con: actor (o usuario
  intentado si no hubo autenticación), rol y área del actor, acción, registro afectado, fecha y
  hora del servidor en la zona horaria America/Lima y detalle (valores anteriores y nuevos
  cuando corresponda).
- **FR-027**: Toda operación de administración (crear, editar, activar, desactivar, cambiar rol
  o área) DEBE producir su evento en la misma operación; si el evento no puede registrarse, la
  operación no se aplica.
- **FR-028**: Ningún usuario, incluido el Administrador del sistema, DEBE poder modificar ni
  eliminar un evento; las correcciones se registran como eventos nuevos que referencian al
  anterior.
- **FR-029**: El sistema DEBE verificar la integridad del historial automáticamente una vez al
  día y, además, cuando lo solicite el Administrador del sistema, detectando cualquier evento
  alterado, eliminado o insertado fuera del sistema. Cada verificación DEBE registrarse como
  evento con su resultado. Si detecta una alteración, o si la verificación no puede confirmar la
  integridad (resultado de error, por ejemplo porque falta el registro externo de control), el
  sistema DEBE alertar a los administradores en su siguiente inicio de sesión, indicando el punto
  del historial afectado o el motivo del error.
  La alerta DEBE seguir mostrándose a los administradores hasta que uno de ellos la marque como
  revisada, y esa revisión DEBE registrarse en el historial.
- **FR-030**: El mecanismo de registro de eventos DEBE poder ser usado por las funcionalidades
  posteriores (recepción, derivación, observación, respuesta, firma, archivo) para registrar sus
  propias actuaciones con los mismos datos mínimos y garantías.
- **FR-031**: Usuarios, áreas y tipos de trámite NUNCA DEBEN eliminarse; solo se desactivan, y
  los eventos que los mencionan siguen identificándolos.

### Entidades clave

- **Usuario**: persona del personal que opera el sistema. Nombre de usuario (único), nombre
  completo, credencial protegida, estado (activo/desactivado), asignación vigente de rol y área.
- **Rol**: conjunto fijo de funciones permitidas: Operador de Mesa de Partes, Usuario de área,
  Dirección General, Administrador del sistema.
- **Asignación**: vínculo de un usuario con un rol y un área durante un periodo (desde, hasta),
  con quién la registró. Las asignaciones de un mismo usuario no se superponen en el tiempo.
  Permite reconstruir los encargos en el tiempo.
- **Área**: unidad orgánica del instituto. Nombre (único), estado (activa/desactivada).
- **Tipo de trámite**: trámite que el administrado puede presentar. Nombre (único), estado.
- **Versión de condiciones del tipo de trámite**: requisitos, costo, plazo de atención en días
  hábiles y área destino vigentes durante un periodo.
- **Evento**: registro inalterable de una actuación: actor, rol y área del actor, acción,
  registro afectado, fecha y hora del servidor, detalle y la información necesaria para
  verificar que no fue alterado.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: el 100 % de los inicios de sesión (exitosos y fallidos) y de las operaciones de
  administración tienen su evento en el historial con todos los datos mínimos.
- **SC-002**: el 100 % de las alteraciones, eliminaciones o inserciones hechas al historial
  fuera del sistema se detectan en la verificación de integridad, que identifica el primer punto
  afectado, siempre que los eventos alterados ya figuren en el registro externo de control que el
  sistema actualiza tras cada evento. Si falta ese registro, o un evento no figura en él, la
  verificación nunca se da por correcta y se alerta a los administradores. La garantía no cubre a
  quien altere a la vez el historial y su registro de control con acceso total al servidor; para
  eso están los respaldos.
- **SC-003**: el 100 % de los intentos de acceso a funciones no permitidas por el rol, o de
  usuarios desactivados, se deniegan y quedan registrados.
- **SC-004**: en ninguna revisión de los datos almacenados ni del historial aparece una
  contraseña en forma legible.
- **SC-005**: el administrador agrega un área nueva y un tipo de trámite nuevo, y estos quedan
  disponibles, sin ningún cambio en el sistema (AC07).
- **SC-006**: el personal con nivel básico de computación inicia y cierra sesión sin ayuda en el
  primer intento en al menos el 90 % de los casos; el administrador crea un usuario completo en
  menos de 2 minutos. Estas metas son del proyecto para validar AC05, no requisitos del
  instituto.
- **SC-007**: el 95 % de los inicios de sesión y de las operaciones de administración se
  completan en 2 segundos o menos con la carga normal del instituto (AC01).
- **SC-008**: para cualquier tipo de trámite se pueden recuperar las condiciones vigentes en
  cualquier fecha pasada, y para cualquier usuario el rol y el área que tenía en cualquier fecha.

## Fuera de alcance

- El administrado no usa esta funcionalidad; su acceso sin cuenta se especificará en una
  funcionalidad posterior.
- La pantalla de consulta de auditoría (RF33, HU20) queda fuera de alcance; aquí solo se
  registran los eventos y se garantiza su integridad.
- Quedan fuera de alcance: presentación y registro de expedientes, derivación, observaciones,
  respuestas, firma digital, notificaciones por correo, consulta del administrado y reportes.

## Supuestos

- La contraseña inicial la define el administrador al crear el usuario; el usuario la cambia en
  su primer ingreso (FR-032). La recuperación de contraseña la realiza el administrador asignando una
  nueva (no hay recuperación por correo en esta funcionalidad).
- El periodo de inactividad para cerrar la sesión (FR-003) es de 30 minutos como valor inicial
  configurable, pendiente de validación por el instituto.
- La lista oficial de áreas y de áreas competentes por tipo de trámite está pendiente de
  validación por el instituto; el sistema no la precarga como definitiva: el administrador la
  registra cuando el instituto la confirme.
- La cantidad de usuarios internos es confidencial hasta la puesta en producción; se asume un
  personal reducido, coherente con la prueba de carga de 30 usuarios simultáneos de AC06.
- Los plazos de conservación de los eventos y registros están pendientes de validación; mientras
  tanto, nada se elimina (los eventos se conservan indefinidamente y los demás registros solo se
  desactivan).
- Los costos se expresan en soles (PEN) y los plazos en días hábiles, conforme al TUO de la
  Ley N.° 27444.
- Las fechas y horas se toman del reloj del servidor en la zona horaria America/Lima.
- Los valores de bloqueo de cuenta (5 intentos fallidos consecutivos, 15 minutos; FR-007) y el
  mínimo de 15 caracteres de las contraseñas (FR-033) son valores iniciales configurables,
  pendientes de validación por el instituto.
- La regla de contraseñas (FR-033) toma como fuente el estándar NIST SP 800-63B, revisión 4.

## Decisiones del responsable

**Fecha**: 2026-12-01

El responsable del proyecto aprueba:

- **FR-003**: cierre automático de la sesión por inactividad.
- **FR-016**: protección del último Administrador del sistema activo (no puede desactivarse ni
  perder el rol, y un administrador no puede desactivarse a sí mismo).
- **FR-020**: no se desactivan áreas en uso (con usuarios activos o tipos de trámite activos que
  las tengan como destino); el aviso informa solo las cantidades, sin nombres (minimización de
  datos, Ley N.° 29733).
- **Supuesto de contraseñas**: la reasignación de contraseña la realiza el administrador, sin
  recuperación por correo.
- **FR-032**: cambio obligatorio de la contraseña asignada por el administrador (al crear la
  cuenta o al reasignarla) en el siguiente inicio de sesión, registrado en el historial sin
  incluir la contraseña.
- **FR-034**: cierre de la sesión al cumplir una duración máxima, aunque haya actividad (12 horas
  como valor inicial, configurable y pendiente de validación por el instituto).
- **FR-035**: registro en el historial de toda consulta de datos de usuarios (Principio IV, Ley
  N.° 29733).
- **FR-029**: una verificación de integridad que termina con error también alerta a los
  administradores, igual que una alteración.
