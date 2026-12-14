# Especificación de funcionalidad: Recepción y registro de expedientes

**Rama de la funcionalidad**: `002-recepcion-expedientes`

**Creada**: 2026-12-02

**Estado**: Aprobada (2026-12-02)

**Entrada**: descripción del usuario: "Recepción y registro de expedientes del Sistema de Gestión
Documentaria – Mesa de Partes del IES Público Manuel Antonio Hierro Pozo: catálogo público,
presentación virtual sin cuenta, adjuntos validados, voucher de pago, registro presencial,
documentos fuera del catálogo, código y cargo de recepción, condiciones congeladas, notificación
por correo, bandeja de ingresos virtuales e historial."

**Trazabilidad**: RF01 a RF11 · HU01 a HU06 · AC01, AC02, AC03, AC04, AC05, AC06 · RC04, RC05,
RC06 · Principios I, II, III, IV, V y VII de la constitución · Se apoya en la funcionalidad
[001-base-administracion](../001-base-administracion/spec.md) (acceso del personal, áreas,
catálogo con versiones de condiciones FR-021 a FR-025 e historial inalterable FR-026 a FR-031).

## Clarificaciones

### Sesión 2026-12-02

- P: ¿Qué fecha de presentación debe registrar el sistema para un trámite virtual recibido fuera
  del horario de atención o en un día no hábil? → R: una regla configurable con dos modos ("misma
  fecha de recepción" y "siguiente día hábil"); el valor inicial es "misma fecha de recepción",
  pendiente de confirmación por el Director (D-01).
- P: ¿Cómo debe comprobar el sistema que el correo que escribe el administrado en el formulario
  web es realmente suyo? → R: con un código de un solo uso enviado al correo, que el administrado
  escribe en el formulario antes de enviar el trámite.
- P: ¿Quién verifica el voucher de pago adjunto, y en qué momento? → R: el área destino, al
  atender el trámite (funcionalidades 003 y 004); en esta funcionalidad el voucher solo se recibe,
  se guarda y queda visible. *(Nota posterior del 2026-12-08, al especificar la 003: en la 003 el
  voucher solo queda visible para el área de atención; su conformidad se registra en la 005 y, si
  no es conforme, el área lo observa según la 004.)* *(Nota posterior del 2026-12-13: la observación y la subsanación ya están construidas en [004-observacion-subsanacion](../004-observacion-subsanacion/spec.md); la conformidad del voucher sigue sin implementar, de modo que la observación se registra por el motivo que escriba el área.)*
- P: ¿Puede el administrado presentar por la web un documento que no corresponde a ningún tipo
  del catálogo? → R: sí; el formulario web ofrece "Otro documento (fuera del catálogo)", con su
  clase (oficio, documento externo, denuncia u otro) y su asunto, sin costo ni voucher.
- P: ¿Se pueden presentar denuncias de forma anónima o con reserva de identidad? → R: no; el
  denunciante siempre se identifica, como cualquier administrado. La reserva de identidad queda
  pendiente de validación por el instituto.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Presentar un trámite por la web sin cuenta (Prioridad: P1)

El administrado (ciudadano o estudiante) entra al portal público del instituto, consulta los
tipos de trámite que se ofrecen con sus requisitos, costo y plazo, elige uno y lo presenta:

- ingresa sus datos de identificación y de contacto, incluido un correo electrónico verificado;
- adjunta su solicitud y sus documentos, y el voucher de pago si el trámite tiene costo.

Al terminar recibe en pantalla, y luego en su correo, el cargo de recepción con el código del
expediente, la fecha y la hora reales de recepción y la clave de consulta.

**Por qué esta prioridad**: es el canal oficial de recepción del instituto (OB-02). Evita que el
administrado tenga que viajar, y sin él no existen expedientes virtuales que revisar, derivar ni
atender.

**Prueba independiente**: sin iniciar sesión:

1. Se consulta el catálogo.
2. Se presenta un trámite gratuito con un PDF y otro con costo, con su voucher.
3. Se comprueba que cada uno tiene un código distinto, un cargo con la fecha y la hora del
   servidor y la lista de documentos, una clave de consulta, sus eventos en el historial y el
   correo con el cargo enviado.

**Escenarios de aceptación**:

1. **Dado** un visitante sin sesión, **cuando** abre el catálogo público, **entonces** ve solo los
   tipos de trámite ofrecibles (FR-025 de 001), cada uno con sus requisitos, su costo ("gratuito"
   si es 0) y su plazo en días hábiles, según las condiciones vigentes en ese momento.
2. **Dado** un tipo de trámite gratuito, **cuando** el administrado completa sus datos, verifica
   su correo, adjunta al menos un documento válido y envía, **entonces**:
   - se registra un expediente con un código único;
   - se muestra el cargo de recepción;
   - se registra el evento de registro;
   - se programa el envío del cargo a su correo.
3. **Dado** un tipo de trámite con costo, **cuando** el administrado intenta enviar sin adjuntar el
   voucher digital de pago, **entonces** el formulario no se envía y le indica que el voucher es
   obligatorio para ese trámite. Esto no es un rechazo del ingreso: el trámite aún no se
   presentó.
4. **Dado** un administrado que escribe un código de verificación incorrecto o vencido,
   **cuando** intenta enviar, **entonces** el formulario no se envía, le indica el problema y le
   permite pedir un código nuevo sin perder los datos ni los archivos ya adjuntados.
5. **Dado** un archivo que dice ser PDF pero no lo es, o que supera el tamaño máximo, o que está
   dañado, **cuando** el administrado lo adjunta, **entonces** el sistema no lo acepta, le dice por
   qué y le permite adjuntar otro, sin perder los datos ya ingresados.
6. **Dado** un expediente registrado, **cuando** el catálogo cambia después (costo, requisitos,
   plazo o área destino), **entonces** el expediente conserva las condiciones vigentes en el
   momento de su presentación (FR-024 de 001).
7. **Dado** un administrado que quiere presentar una queja que no figura en el catálogo,
   **cuando** elige "Otro documento (fuera del catálogo)", indica la clase "denuncia u otro", un
   asunto y adjunta su escrito, **entonces** se registra el expediente con código y cargo, sin
   condiciones de catálogo ni voucher, y aparece en la bandeja de ingresos virtuales.
8. **Dado** que el servicio de correo no responde, **cuando** se registra el expediente,
   **entonces**:
   - el registro y el cargo en pantalla no se afectan;
   - el envío se reintenta automáticamente;
   - el historial registra cada envío fallido y el envío finalmente exitoso.

---

### Historia de usuario 2 - Registrar un ingreso presencial (Prioridad: P1)

El operador de Mesa de Partes atiende en ventanilla:

1. Registra los datos del administrado; el correo es opcional.
2. Elige el tipo de trámite del catálogo o indica que es un documento fuera del catálogo (un
   oficio, un documento externo o una denuncia).
3. Incorpora los documentos digitalizados y emite el cargo de recepción.

**Por qué esta prioridad**: la mayoría de los trámites aún llegan en persona. El registro debe
ser más rápido que el cuaderno (AC01, OB-06) para que el sistema se adopte.

**Prueba independiente**: con un operador:

1. Se registra un ingreso presencial con un PDF escaneado y sin correo.
2. Se registra un documento fuera del catálogo.
3. Se comprueba que ambos tienen código y cargo imprimible, que el historial registra al
   operador con su rol y su área, y que el registro, sin contar el escaneo, toma 60 s o menos.

**Escenarios de aceptación**:

1. **Dado** un operador de Mesa de Partes con sesión iniciada, **cuando** registra un ingreso con
   un tipo del catálogo, los datos del administrado y al menos un documento digitalizado,
   **entonces**:
   - se crea el expediente con un código único;
   - se genera el cargo, listo para imprimir o descargar;
   - el historial registra la actuación con el actor, su rol y su área.
2. **Dado** un documento que no corresponde a ningún tipo del catálogo, **cuando** el operador lo
   registra como "documento fuera del catálogo" con su clase (oficio, documento externo,
   denuncia u otro) y un asunto, **entonces** se registra como expediente con código y cargo, sin
   condiciones de catálogo.
3. **Dado** un administrado sin correo, **cuando** el operador completa el registro,
   **entonces** el cargo se entrega impreso o descargado en ventanilla y no se programa ningún
   envío.
4. **Dado** un trámite con costo cuyo administrado no trae voucher, **cuando** el operador lo
   registra, **entonces**:
   - el sistema lo recibe igual (Mesa de Partes no rechaza ingresos);
   - deja constancia de que se recibió sin voucher;
   - el cargo lo indica.
5. **Dado** cualquier ingreso, **cuando** el operador intenta modificar la fecha o la hora de
   recepción, **entonces** no puede: son las del servidor (America/Lima).
6. **Dado** un usuario sin el rol de Operador de Mesa de Partes, **cuando** intenta registrar un
   ingreso presencial, **entonces** el sistema lo niega y registra el intento (FR-015 de 001).

---

### Historia de usuario 3 - Revisar los ingresos virtuales (Prioridad: P2)

El operador de Mesa de Partes revisa cada día los trámites presentados por la web:

- ve la lista de ingresos virtuales, abre cada uno con sus datos y documentos, y lo marca como
  revisado;
- no puede rechazarlo ni modificar lo que presentó el administrado.

La derivación al área se hará en la funcionalidad 003.

**Por qué esta prioridad**: sin la bandeja, los ingresos virtuales quedarían sin atender. Depende
de la Historia 1.

**Prueba independiente**: tras presentar tres trámites por la web, un operador abre la bandeja,
ve los tres como "por revisar" del más antiguo al más reciente, abre uno, descarga sus
documentos, lo marca como revisado y comprueba que:

- deja la lista de pendientes;
- quedan registrados los eventos de consulta y de revisión;
- no existe ninguna acción para rechazarlo.

**Escenarios de aceptación**:

1. **Dado** varios ingresos virtuales, **cuando** el operador abre la bandeja, **entonces** ve los
   pendientes de revisión, del más antiguo al más reciente. De cada uno ve el código, la fecha y
   la hora de recepción, el tipo de trámite y el nombre del administrado.
2. **Dado** un ingreso de la bandeja, **cuando** el operador lo abre, **entonces**:
   - ve los datos del administrado, las condiciones congeladas y la lista de documentos con su
     huella;
   - puede descargarlos;
   - el historial registra la consulta y cada descarga (Principio IV).
3. **Dado** un ingreso abierto, **cuando** el operador lo marca como revisado, **entonces** deja de
   aparecer entre los pendientes y el historial registra quién lo revisó y cuándo.
4. **Dado** cualquier ingreso, **cuando** el operador busca una acción para rechazarlo, devolverlo o
   eliminarlo, **entonces** no existe (RF11, Principio V).
5. **Dado** un usuario sin el rol de Operador de Mesa de Partes, **cuando** intenta abrir la bandeja,
   **entonces** el sistema lo niega y registra el intento.

---

### Casos límite

- **Presentación fuera del horario o en día no hábil**:
  - un trámite enviado un sábado a las 23:00 se recibe igual (AC02) y su cargo muestra la fecha y
    la hora reales de recepción;
  - con el modo inicial ("misma fecha de recepción"), su fecha de presentación es la del sábado;
    con el modo "siguiente día hábil", sería el lunes hábil siguiente (FR-015, D-01).
- **Dos presentaciones simultáneas**: dos trámites enviados en el mismo segundo reciben códigos
  distintos. Ningún código se repite ni se reutiliza.
- **Correo caído al pedir el código**: si el servicio de correo no responde, el código no llega y
  no se puede presentar por la web en ese momento. El formulario lo explica e indica que se puede
  reintentar más tarde o presentar en ventanilla.
- **Corte durante la presentación**: si el envío se interrumpe antes de confirmarse, no queda un
  expediente a medias ni un código consumido sin expediente visible. El administrado puede
  volver a enviar sus datos.
- **Doble clic o reenvío del mismo formulario**: un mismo envío confirmado dos veces no crea dos
  expedientes.
- **Tipo desactivado durante la presentación**: si el tipo deja de ser ofrecible mientras el
  administrado llena el formulario, el envío le avisa y le pide elegir un tipo vigente. No se
  registra con un tipo no ofrecible.
- **Cambio de condiciones durante la presentación**: si las condiciones cambian entre que el
  administrado abrió el formulario y lo envía, el expediente queda con las condiciones vigentes
  en el momento del registro, y el cargo las muestra.
- **ZIP con contenido no permitido**: un ZIP dañado, cifrado, con archivos de tipos no
  permitidos, con archivos comprimidos dentro, o cuyo contenido descomprimido supera el límite,
  no se acepta.
- **Archivo duplicado**: un mismo archivo adjuntado dos veces en el mismo envío se acepta una
  sola vez; la huella permite reconocerlo.
- **Correo que rebota**: si el correo no existe y el servicio lo informa, el envío se marca como
  fallido definitivo. El expediente sigue registrado y la clave sigue visible en el cargo que
  se mostró en pantalla.
- **Uso abusivo del formulario público**: muchos envíos desde un mismo origen en poco tiempo se
  frenan sin afectar a los demás administrados (FR-022).
- **Administrado presencial que vuelve por su cargo**: el operador puede volver a imprimir el
  cargo de un expediente. Es el mismo cargo con la misma fecha y hora, y la reimpresión se
  registra. No se puede reimprimir la clave de consulta (FR-017).

## Requisitos *(obligatorio)*

### Requisitos funcionales

**Catálogo público (RF04, HU03)**

- **FR-001**: El sistema DEBE mostrar sin sesión los tipos de trámite ofrecibles (FR-025 de 001),
  cada uno con su nombre, sus requisitos (cero o más), su costo ("gratuito" si es 0) y su plazo de
  atención en días hábiles, según la versión de condiciones vigente en ese momento.
- **FR-002**: El catálogo público NO DEBE mostrar datos internos: ni quién registró las
  condiciones ni el área destino.

**Presentación virtual (RF01, RF03, HU01, HU02)**

- **FR-003**: El administrado DEBE poder presentar un trámite por la web sin crear una cuenta.
  Para ello:
  1. elige un tipo ofrecible, o "Otro documento (fuera del catálogo)" (FR-011);
  2. ingresa sus datos de identificación (FR-019) y un correo electrónico verificado;
  3. adjunta al menos un documento (su solicitud) y los demás que estime necesarios.
- **FR-004**: El correo del canal virtual DEBE verificarse **antes** de registrar el expediente,
  con un código de un solo uso:
  1. el administrado pide el código, que se envía a su correo;
  2. lo escribe en el formulario;
  3. solo con un código válido puede enviar el trámite.

  El código vence a los 10 minutos, admite como máximo 5 intentos y sirve para un solo envío
  (valores configurables). Puede pedir un código nuevo, dentro de los límites de FR-022. Sin un
  código válido no se registra ningún expediente, y eso no es un rechazo del ingreso: el trámite
  aún no se presentó.
- **FR-005**: En un tipo de trámite con costo mayor que 0, el formulario virtual DEBE exigir el
  voucher digital de pago antes de enviarse. El sistema NO procesa pagos ni se integra con
  pasarelas (RC04). Exigir un requisito del formulario no es rechazar un ingreso: el trámite se
  presenta cuando el administrado completa el formulario.
- **FR-006**: El voucher se registra como un documento más del expediente, marcado como
  "voucher de pago", y queda visible para el operador. Esta funcionalidad **no** verifica el
  voucher ni registra su conformidad: lo verifica el área destino al atender el trámite. La
  funcionalidad 003 lo deja visible para el área de atención, la conformidad se registra en la
  005 y, si no es conforme, esa área lo observa (004, Principio V; la observación ya existe en [004-observacion-subsanacion](../004-observacion-subsanacion/spec.md), la conformidad aún no).

**Adjuntos (RF02, Principio II)**

- **FR-007**: El sistema DEBE validar cada archivo **antes** de aceptarlo:
  - su tipo real, por su contenido y no por su nombre ni su extensión;
  - su tamaño, contra el máximo configurable (FR-021);
  - su contenido.

  Se admiten PDF y ZIP:
  - **PDF**: debe ser un documento legible, no estar protegido con contraseña y no tener
    contenido activo: código que se ejecuta al abrirlo, acciones que abren otros programas ni
    archivos incrustados dentro del PDF.
  - **ZIP**: debe ser íntegro y no estar cifrado. Solo puede contener PDF, sin archivos
    comprimidos dentro, y su tamaño descomprimido y su número de archivos deben respetar los
    límites configurables. Cada PDF del ZIP cumple las mismas reglas que un PDF suelto.

  Un archivo inválido no se acepta, y se indica el motivo en lenguaje sencillo. Para un PDF con
  contenido activo, el mensaje explica que el archivo tiene elementos que no se aceptan por
  seguridad y que puede guardarlo de nuevo como PDF (por ejemplo, con "Imprimir como PDF") y
  volver a adjuntarlo.
- **FR-008**: Cada documento aceptado DEBE guardarse fuera de la base de datos, con:
  - su huella (resumen criptográfico);
  - su nombre original, su tamaño y su tipo;
  - quién lo incorporó y cuándo;
  - su clase: solicitud, documento, voucher de pago o documento digitalizado.

  Un documento guardado NUNCA se sobrescribe ni se elimina (Principio II, FR-031 de 001).
- **FR-009**: El sistema DEBE poder comprobar en cualquier momento que un documento guardado
  coincide con su huella.
  _Nota (2026-12-09, spec 003, FR-033): la verificación periódica también comprueba la huella de
  los documentos de derivación y no los informa como huérfanos. Recepción lo hace por un puerto
  que declara y que `aplicacion.ts` conecta con Derivación; el comportamiento sobre sus propios
  documentos no cambia._

**Registro presencial y documentos fuera del catálogo (RF05, RF09, HU05; RF09 también por la web)**

- **FR-010**: El Operador de Mesa de Partes DEBE poder registrar un ingreso presencial con:
  - los datos de identificación del administrado (FR-019);
  - un correo opcional;
  - el tipo de trámite;
  - al menos un documento digitalizado.
- **FR-011**: Tanto el operador (en ventanilla) como el administrado (por la web, con la opción
  "Otro documento (fuera del catálogo)") DEBEN poder registrar un documento que no corresponda a
  un tipo del catálogo, indicando su clase (oficio, documento externo, denuncia u otro) y un
  asunto. Ese expediente no tiene condiciones de catálogo, costo ni voucher. Por la web sigue
  las mismas reglas del canal virtual (correo verificado, adjuntos validados, cargo y bandeja de
  revisión).
- **FR-012**: El sistema NO DEBE permitir que Mesa de Partes rechace, devuelva o elimine un
  ingreso (RF11, Principio V). Un ingreso presencial de un trámite con costo sin voucher se
  recibe igual, y queda constancia de que llegó sin voucher.

**Código, fecha y cargo (RF06, RF07, RF08, HU04, Principio V)**

- **FR-013**: Cada expediente DEBE recibir al registrarse un código único e inmutable, en el
  formato configurable de FR-021. Ningún código se repite ni se reutiliza, ni siquiera si un
  registro falla.
- **FR-014**: Cada expediente DEBE guardar la fecha y la hora **reales** de recepción, tomadas del
  reloj del servidor (America/Lima). Ningún usuario puede editarlas.
- **FR-015**: Cada expediente DEBE guardar su **fecha de presentación** para el cómputo de plazos
  (RF08), según una regla configurable con dos modos:
  - **misma fecha de recepción** *(valor inicial)*: la fecha de presentación es la fecha de
    recepción, a cualquier hora y en cualquier día;
  - **siguiente día hábil**: un ingreso recibido fuera del horario de atención o en un día no
    hábil se considera presentado el siguiente día hábil.

  El modo vigente queda **pendiente de confirmación por el Director (D-01)**. Cada expediente
  guarda la fecha de presentación calculada al registrarse; un cambio posterior de la regla no
  altera los expedientes ya registrados. Los ingresos presenciales, que se reciben dentro del
  horario de atención, tienen siempre como fecha de presentación la de su recepción.
- **FR-016**: Todo ingreso DEBE generar un cargo de recepción con:
  - el nombre del instituto;
  - el código del expediente;
  - la fecha y la hora de recepción, y la fecha de presentación;
  - el canal (virtual o presencial);
  - el tipo de trámite con sus condiciones congeladas (o la clase del documento fuera del
    catálogo);
  - el nombre del administrado;
  - la lista de documentos recibidos, con su nombre y su huella abreviada;
  - si corresponde, la constancia "recibido sin voucher";
  - la clave de consulta.

  El cargo DEBE poder imprimirse y descargarse como documento.
- **FR-017**: La clave de consulta DEBE:
  - generarse al azar para cada expediente;
  - entregarse al administrado **solo** en el cargo (en pantalla, impreso y por correo);
  - guardarse de forma que ningún usuario del sistema, incluido el personal, pueda leerla.

  Conocer solo el código no permite consultar el expediente (Principio IV); la consulta llega
  con la funcionalidad 005. Las reimpresiones del cargo no incluyen la clave.

**Condiciones congeladas (FR-023 y FR-024 de 001)**

- **FR-018**: Un expediente de un tipo del catálogo DEBE quedar asociado a la versión de
  condiciones vigente en el momento de su registro. Muestra siempre esas condiciones, aunque el
  catálogo cambie después.

**Datos del administrado (Ley N.° 29733)**

- **FR-019**: El sistema DEBE pedir los datos de identificación mínimos:
  - tipo de documento: DNI, carné de extranjería o pasaporte;
  - número de documento;
  - nombres y apellidos;
  - correo electrónico, obligatorio en el canal virtual y opcional en el presencial;
  - teléfono, opcional.

  Para documentos fuera del catálogo que presenta una entidad, se piden la razón social y el RUC,
  tanto en ventanilla como por la web.
  Estos datos son obligatorios en todos los ingresos, incluidas las denuncias: no se admiten
  ingresos anónimos.
  El formulario DEBE informar la finalidad del tratamiento de los datos (Ley N.° 29733).
- **FR-020**: El personal solo accede a los datos del administrado de los expedientes de su
  competencia. En esta funcionalidad, eso es Mesa de Partes. Toda consulta del detalle de un
  expediente y toda descarga de un documento DEBEN registrarse en el historial (Principio IV).
  - *Nota del 2026-12-08 ([003](../003-derivacion-expedientes/spec.md), FR-026): una vez derivado
    el expediente, Mesa de Partes sigue viendo sus datos y la lista de documentos, pero solo puede
    descargarlos si su área tiene una derivación vigente.*

**Configuración y protección**

- **FR-021**: Estos valores DEBEN ser configurables sin cambiar el sistema, con valores iniciales
  pendientes de validación por el instituto (ver Supuestos):
  - el tamaño máximo por archivo y por envío;
  - los límites del ZIP;
  - el formato del código;
  - la vigencia y los intentos del código de verificación del correo (FR-004);
  - el modo de la fecha de presentación (FR-015);
  - el horario de atención y los días no hábiles;
  - los reintentos del envío de correo.
- **FR-022**: El formulario público DEBE protegerse contra el uso abusivo o automatizado. Limita
  el número de verificaciones de correo y de envíos por origen y por correo en un periodo
  configurable, sin impedir el uso normal de un administrado.

**Notificación (RC05)**

- **FR-023**: Cuando el expediente tiene correo, el cargo DEBE enviarse a ese correo de forma
  asíncrona, después de confirmado el registro:
  - un fallo del envío no afecta al expediente;
  - el envío se reintenta automáticamente según la configuración;
  - si se agotan los reintentos, queda como fallido definitivo y visible para el operador.
- **FR-024**: El operador DEBE poder ver el estado del envío del cargo de cada expediente
  (pendiente, enviado o fallido) y pedir un nuevo envío de uno fallido. El reenvío no incluye la
  clave de consulta (FR-017).

**Bandeja de ingresos virtuales (RF10, HU06)**

- **FR-025**: El Operador de Mesa de Partes DEBE ver una bandeja con:
  - los ingresos virtuales pendientes de revisión, del más antiguo al más reciente;
  - filtros por fecha de recepción, tipo de trámite y estado de revisión;
  - una búsqueda por código.
  - *Nota del 2026-12-08 ([003](../003-derivacion-expedientes/spec.md), FR-012): la bandeja agrega
    la vista "por derivar", con los ingresos de ambos canales que todavía no se derivaron.*
- **FR-026**: El operador DEBE poder abrir un ingreso, ver sus datos, sus condiciones congeladas
  y sus documentos, descargarlos y marcarlo como revisado. Marcarlo no modifica nada de lo
  presentado.
  - *Nota del 2026-12-08 ([003](../003-derivacion-expedientes/spec.md), FR-026 y FR-032): la
    descarga de un expediente derivado queda limitada como indica la nota de FR-020, y derivar un
    ingreso virtual sin revisar lo marca como revisado.*

**Historial (Principio I, FR-026 de 001)**

- **FR-027**: Cada una de estas actuaciones DEBE registrar un evento en la misma operación que
  la produce:
  - el registro de un expediente;
  - cada documento incorporado (con su huella);
  - cada verificación de correo solicitada;
  - cada envío de correo (programado, enviado, fallido o reintentado);
  - cada consulta del detalle y cada descarga;
  - cada revisión y cada reimpresión del cargo.

  Ningún evento incluye la clave de consulta ni el contenido de los documentos.
- **FR-028**: Las actuaciones del administrado se registran con un actor que lo identifique por
  su tipo y número de documento, sin requerir una cuenta. Las del personal, con su usuario, rol y
  área vigentes (FR-013 de 001).

### Entidades clave

- **Expediente**: un ingreso recibido. Tiene:
  - código único e inmutable;
  - canal (virtual o presencial);
  - fecha y hora reales de recepción, y fecha de presentación;
  - administrado;
  - tipo de trámite y versión de condiciones congelada, o la clase y el asunto si está fuera del
    catálogo;
  - constancia de voucher, si corresponde;
  - estado de revisión (solo los virtuales);
  - clave de consulta protegida.
- **Administrado**: quien presenta el trámite: persona natural, o entidad para los documentos
  fuera del catálogo. Tiene tipo y número de documento, nombres o razón social, correo
  (verificado en el canal virtual) y teléfono. No tiene cuenta.
- **Documento del expediente**: un archivo recibido. Tiene clase (solicitud, documento, voucher o
  digitalizado), nombre original, tipo real, tamaño, huella, fecha y quién lo incorporó. Es
  inmutable y se guarda fuera de la base de datos.
- **Cargo de recepción**: la constancia de la presentación, generada a partir del expediente. Se
  puede imprimir, descargar y reimprimir (sin la clave).
- **Envío de notificación**: el envío asíncrono del cargo a un correo. Tiene estado (pendiente,
  enviado o fallido), intentos y fechas.
- **Verificación de correo**: el código de un solo uso enviado al correo que indica el
  administrado. Tiene el correo, la vigencia, los intentos usados y si ya se usó. El código se
  guarda de forma que nadie pueda leerlo.
- **Condiciones del tipo de trámite** *(de 001)*: la versión vigente a la que queda asociado el
  expediente.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: Un administrado completa la presentación virtual de un trámite gratuito, con un
  documento, en 10 minutos o menos sin ayuda, sin contar el tiempo que tarde en llegarle el
  correo de verificación. El 90 % o más de los participantes de una prueba con 5 a 8 personas
  lo logra al primer intento (AC05).
- **SC-002**: Un operador registra un ingreso presencial en 60 segundos o menos sin contar el
  escaneo, medido en 10 registros cronometrados (AC01).
- **SC-003**: El 100 % de los expedientes tiene un código único, y en ninguna prueba se repite un
  código, ni con registros simultáneos.
- **SC-004**: El 100 % de los ingresos tiene un cargo con la fecha y la hora del servidor, y
  ningún usuario puede modificarlas (OB-05).
- **SC-005**: Ningún flujo del sistema permite a Mesa de Partes rechazar, devolver ni eliminar un
  ingreso (0 casos en las pruebas).
- **SC-006**: El 100 % de los archivos que no son PDF ni ZIP válidos, o que superan los límites,
  se rechaza antes de guardarse. El 100 % de los documentos guardados coincide con su huella.
- **SC-007**: Con el servicio de correo disponible, el 95 % de los cargos llega al correo en 5
  minutos o menos. Con el servicio caído, el 100 % de los registros se completa igual.
- **SC-008**: Con 30 personas presentando o registrando a la vez, el 95 % de las respuestas llega
  en 2 segundos o menos, sin contar la subida de archivos, y no hay errores (AC01, AC06).
- **SC-009**: El 100 % de las actuaciones de esta funcionalidad tiene su evento en el historial,
  y ningún evento ni registro contiene la clave de consulta (AC03).
- **SC-010**: Un expediente presentado con unas condiciones sigue mostrando exactamente esas
  condiciones después de cualquier cambio posterior en el catálogo.

## Fuera de alcance

- Derivación a las áreas y constancia de recepción por el área (funcionalidad 003).
- Observación y subsanación (004; construida en [004-observacion-subsanacion](../004-observacion-subsanacion/spec.md)).
- Consulta del expediente por el administrado con su código y su clave, respuestas y archivo
  (005).
- Firma digital (006) y reportes (007).
- Pagos en línea y conciliación automática de vouchers (RC04).
- La verificación del voucher y su conformidad (las hace el área destino al atender; la
  conformidad se registra en 005 y la observación, en 004, ya construida; la conformidad sigue sin implementar).
- Recuperar o regenerar la clave de consulta perdida (se definirá con la consulta, en 005).
- Integración con la mesa virtual de la DREA o con Mesa Digital Perú (D-04).
- Denuncias anónimas o con reserva de identidad: el denunciante se identifica como cualquier
  administrado. Si el instituto confirma una norma de reserva de identidad, se especificará
  después, sobre todo para la derivación (003).

## Supuestos

Los valores marcados como *configurables* son iniciales y quedan **pendientes de validación por
el instituto** (Principio III).

- **Tamaño de los archivos** *(configurable)*: 10 MB por archivo y 30 MB por envío. Para un ZIP,
  como máximo 50 archivos y 50 MB descomprimido.
- **Formato del código** *(configurable)*: `EXP-AAAA-NNNNNN`, con el año de recepción y un
  correlativo anual de seis dígitos que no se reinicia ni se reutiliza dentro del año (por
  ejemplo, `EXP-2026-000123`).
- **Datos de identificación**: el FUT no está disponible. Se piden los datos mínimos de FR-019,
  suficientes para identificar al administrado y contactarlo. El instituto puede agregar campos
  cuando confirme su formato.
- **Cargo de un administrado presencial sin correo**: el operador se lo entrega impreso, o se lo
  descarga, en ventanilla.
- **Protección del formulario público** *(configurable)*:
  - el código de verificación del correo frena por sí mismo el uso automatizado;
  - además, se limitan las verificaciones y los envíos por origen y por correo (FR-022);
  - no se usa un servicio externo de desafío ("captcha"), porque el despliegue es en un servidor
    propio (RC02).
- **Correo institucional**: la cuenta remitente y el servidor de correo son configurables.
  Mientras el instituto no los entregue, los envíos se prueban con un servidor de correo de
  pruebas.
- **Horario de atención** *(configurable)*: de lunes a viernes, de 8:00 a 16:00 (America/Lima).
  Los días no hábiles (feriados) se configuran. Solo se usan con el modo "siguiente día hábil" de
  FR-015.
- **Reintentos del correo** *(configurable)*: hasta 8 intentos con esperas crecientes, en un
  plazo máximo de 24 horas.
- **Revisión de los ingresos virtuales**: "revisar" es dejar constancia de que Mesa de Partes vio
  el ingreso. No cambia lo presentado ni puede rechazarlo; la derivación queda para 003.
- **Roles**: registra y revisa el Operador de Mesa de Partes. El Administrador del sistema no
  registra ingresos (permisos mínimos, FR-014 de 001).
