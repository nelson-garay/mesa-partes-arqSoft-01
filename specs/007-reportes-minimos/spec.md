# Especificación de funcionalidad: Reportes mínimos de expedientes (007)

**Rama de la funcionalidad**: `007-reportes-minimos`

**Creada**: 2026-12-12

**Estado**: Borrador

**Entrada**: descripción del usuario: "Reportes mínimos de expedientes (007)". Cubre RF34 y RF35 y la
HU21: conteos de expedientes por día, mes y año, y por estado, en pantalla y, como segunda
prioridad, en un informe PDF para el Operador de Mesa de Partes.

**Trazabilidad**: RF34, RF35 · HU21 · Principios I, III, IV, VI y VII de la constitución · ADR-015
(el módulo nuevo `reportes` no importa de otros módulos) · Se apoya en
[001-base-administracion](../001-base-administracion/spec.md) (roles, áreas, auditoría),
[002-recepcion-expedientes](../002-recepcion-expedientes/spec.md) (fecha de ingreso),
[003-derivacion-expedientes](../003-derivacion-expedientes/spec.md) (derivaciones) y
[005-respuesta-consulta-archivo](../005-respuesta-consulta-archivo/spec.md) (respuesta, archivo y
estado público).

## Aclaraciones

### Sesión 2026-12-12

- Q: ¿Quién asigna la fecha de ingreso (`recibido_en`)? → A: Siempre la aplicación, con el puerto
  Reloj, al registrar el expediente (`registrar-expediente.ts:155`), en hora de Lima. En el ingreso
  presencial el Operador no puede indicarla ni modificarla (el esquema es estricto y responde 400 si
  llega `recibidoEn`; prueba en `registro-presencial.test.ts`) y el canal virtual tampoco acepta
  fecha. Tras el registro no cambia: el trigger `expediente_protegido` rechaza todo UPDATE salvo
  revisado, derivado y archivado. [SUPUESTO] No hay otra vía de escritura en producción fuera de
  `src/`, `migrations/` y `tests/` (sin verificar).
- Q: ¿Un usuario de Dirección General tiene siempre un área asignada? → A: Sí. Todo usuario tiene
  exactamente una asignación vigente con área obligatoria (`administracion.asignacion.area_id NOT
  NULL`; validación en `domain/asignacion.ts`), y sin asignación vigente no inicia sesión
  (`UsuarioAutenticado.areaId` es obligatorio). No existe el caso "Dirección General sin área".
- Alineación con la decisión F del plan (2026-12-12): el filtro por estado es solo de presentación. El
  escenario 4 de la historia 1 pasa de «solo el conteo de ese estado» a «los cuatro estados y el total, con el
  elegido destacado»; la respuesta del servidor ya traía siempre los cuatro estados y el total.
- Corrección (hechos verificados en el código): el alcance de Dirección General y Usuario de área
  **no** es la regla de la vista Archivados, que solo considera derivaciones ya archivadas. Es:
  expedientes donde el área del usuario fue origen o destino de alguna derivación, en cualquier
  estado, archivada o no. Un expediente sin derivación (Recibido) no lo cuenta ningún área; solo lo
  cuentan el Operador y el Administrador.

## Términos usados

- **Fecha de ingreso**: la fecha y hora reales en que el expediente quedó recibido (`recibido_en`),
  fijada por el servidor al registrarlo, vista en hora de Lima, y no modificable después. Es la única
  fecha que usa el reporte. No se usa la fecha de presentación.
- **Estado actual**: el estado público del expediente **hoy**, calculado con la misma regla y la
  misma precedencia que la consulta del administrado: Archivado, si el expediente tiene registro de
  archivo; si no, Respondido, si tiene al menos una respuesta; si no, En trámite, si tiene alguna
  derivación; si no, Recibido. Un expediente respondido y luego archivado cuenta como Archivado.
  El sistema no guarda estados: el reporte no crea estados nuevos.
- **Pendientes**: agrupación de Recibido + En trámite. No es un estado.
- **Alcance del usuario**: el conjunto de expedientes que el rol del usuario puede contar (FR-008 y FR-009).
- **Expediente de un área**: expediente donde esa área fue origen o destino de alguna derivación, en
  cualquier estado de la derivación (archivada o no). Un expediente sin derivación no es de ningún
  área.
- **Periodo**: el día, el mes o el año elegido, según la fecha de ingreso en hora de Lima.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Reporte en pantalla por periodo y estado (Prioridad: P1)

Un usuario autorizado abre el reporte, elige un periodo (día, mes o año) y, si lo desea, un estado,
y ve cuántos expedientes ingresaron en ese periodo y cuántos hay en cada estado actual (HU21,
RF34, RF35). El Operador de Mesa de Partes puede además filtrar por área.

**Por qué esta prioridad**: es lo mínimo que pide la HU21: conocer la carga de trabajo. Sin el
reporte en pantalla no hay funcionalidad; el PDF solo lo complementa.

**Prueba independiente**: con expedientes ingresados en distintos días, meses y años y en los
cuatro estados, se consulta cada periodo y se comprueba que el total y los conteos por estado
coinciden con los datos conocidos, y que la suma de los cuatro estados es igual al total.

**Escenarios de aceptación**:

1. **Dado** expedientes ingresados en un día, **cuando** el usuario elige ese día, **entonces** ve
   el total del día y el conteo de Recibido, En trámite, Respondido y Archivado, y la suma de los
   cuatro es igual al total.
2. **Dado** expedientes ingresados en distintos días de un mes, **cuando** el usuario elige el mes,
   **entonces** el total y los conteos incluyen todos los días de ese mes y ninguno de otro.
3. **Dado** lo mismo para un año, **cuando** el usuario elige el año, **entonces** el total y los
   conteos incluyen todo ese año.
4. **Dado** que el usuario elige un estado, **cuando** consulta, **entonces** el reporte sigue
   mostrando los **cuatro estados y el total** del periodo, con el estado elegido **destacado**; el
   filtro es de presentación y no oculta los demás conteos.
5. **Dado** un periodo sin expedientes, **cuando** el usuario consulta, **entonces** el reporte
   muestra total y todos los estados en cero, sin error.
6. **Dado** el reporte en pantalla, **cuando** se muestra, **entonces** indica con claridad que
   los estados son los **actuales** y no los que tenía el expediente en la fecha de ingreso.
7. **Dado** el reporte, **cuando** se muestra, **entonces** también muestra "Pendientes" como
   agrupación de Recibido + En trámite, sin presentarlo como un estado.

---

### Historia de usuario 2 - Alcance según el rol (Prioridad: P1)

Cada rol ve solo los expedientes que le corresponden. El Operador ve todo el sistema; Dirección
General y Usuario de área ven los expedientes donde su área fue origen o destino de alguna
derivación, en cualquier estado de la derivación; el Administrador ve conteos globales sin acceso a
ningún dato de expediente. Un expediente sin derivación solo lo cuentan el Operador y el
Administrador.

**Por qué esta prioridad**: sin esta separación el reporte filtraría información ajena
(Principio IV), así que va junto con la historia 1.

**Prueba independiente**: con expedientes de varias áreas, se consulta el mismo periodo con un
Operador, un Usuario de área, un usuario de Dirección General y un Administrador, y se comprueba
que cada uno obtiene su conteo y que ninguno de los tres últimos cuenta expedientes ajenos.

**Escenarios de aceptación**:

1. **Dado** un Operador, **cuando** consulta sin filtro de área, **entonces** cuenta todos los
   expedientes del sistema en el periodo.
2. **Dado** un Operador, **cuando** filtra por un área, **entonces** cuenta solo los expedientes
   donde esa área fue origen o destino de alguna derivación, archivada o no.
3. **Dado** un Usuario de área o de Dirección General, **cuando** consulta, **entonces** cuenta
   solo los expedientes donde su área fue origen o destino de alguna derivación, archivada o no, y
   no ve ni usa un filtro de área.
4. **Dado** un expediente Recibido sin ninguna derivación, **cuando** consulta un Usuario de área o
   de Dirección General, **entonces** no lo cuenta; **cuando** consulta el Operador o el
   Administrador, **entonces** sí lo cuenta.
5. **Dado** un Administrador, **cuando** consulta, **entonces** ve los conteos globales por
   periodo y estado, y no obtiene ningún documento, código, nombre ni otro dato de expediente.
6. **Dado** un usuario sin sesión, **cuando** intenta abrir el reporte, **entonces** se le exige
   iniciar sesión y no ve ningún conteo.

---

### Historia de usuario 3 - Informe PDF del reporte (Prioridad: P2)

El Operador de Mesa de Partes descarga un informe en PDF con el mismo contenido que ve en pantalla,
para conservarlo o presentarlo.

**Por qué esta prioridad**: es útil pero no indispensable; el reporte en pantalla ya cumple la
HU21. Debe poder recortarse sin afectar la historia 1.

**Prueba independiente**: el Operador pide el PDF con filtros conocidos y se comprueba que trae los
mismos conteos que la pantalla, quién lo generó, cuándo, con qué filtros y la leyenda de que no es
un documento firmado digitalmente, y que queda un evento de auditoría.

**Escenarios de aceptación**:

1. **Dado** un Operador con un reporte en pantalla, **cuando** pide el PDF, **entonces** recibe un
   PDF con los mismos conteos, la aclaración de que los estados son los actuales, quién lo generó,
   la fecha y hora de generación y los filtros aplicados.
2. **Dado** el PDF, **cuando** se abre, **entonces** incluye la leyenda de que no es un documento
   firmado digitalmente y no contiene nombres del administrado ni datos personales.
3. **Dado** que se pide el PDF, **cuando** el sistema lo entrega, **entonces** el evento de
   auditoría quedó registrado antes de generarlo.
4. **Dado** que el evento de auditoría no se puede registrar, **cuando** se pide el PDF, **entonces**
   el PDF no se entrega y el usuario ve un aviso claro.
5. **Dado** un Usuario de área, un usuario de Dirección General o un Administrador, **cuando**
   intenta obtener el PDF, **entonces** se le niega y no se genera nada.
6. **Dado** un periodo sin expedientes, **cuando** el Operador pide el PDF, **entonces** el PDF se
   genera con ceros.

---

### Casos límite

- Expediente ingresado a las 23:30 hora de Lima: cuenta en ese día, aunque en UTC ya sea el
  siguiente. Igual con el último día del mes y del año.
- Expediente ingresado a las 00:00 hora de Lima: cuenta en ese día y no en el anterior.
- Expediente ingresado un día y archivado otro: cuenta en el día de ingreso, con estado Archivado.
- Expediente con varias derivaciones o varias respuestas: se cuenta una sola vez.
- Expediente derivado entre dos áreas donde el usuario es origen en una y destino en otra: se
  cuenta una sola vez para ese usuario.
- Área sin expedientes, o área desactivada: el reporte muestra ceros, sin error; el filtro del
  Operador sigue pudiendo elegirla.
- Periodo futuro: se muestra en ceros, sin error.
- Día, mes o año mal formado o fuera de rango: el sistema lo rechaza con un mensaje claro y no
  muestra datos engañosos.
- Expediente Recibido sin ninguna derivación: lo cuentan el Operador y el Administrador; ningún
  Usuario de área ni Dirección General.
- Un expediente archivado antes de la fecha del reporte y reabierto: fuera de alcance, el sistema
  no reabre expedientes.

## Requisitos *(obligatorio)*

### Requisitos funcionales

**Conteo por periodo (RF34)**

- **FR-001**: El sistema DEBE permitir consultar el número de expedientes ingresados por **día**,
  por **mes** y por **año**, según la fecha de ingreso en hora de Lima. Un instante cuenta en el
  día de Lima en que ocurrió, no en el día UTC.
- **FR-002**: El sistema NO DEBE usar la fecha de presentación para ubicar un expediente en un
  periodo.

**Conteo por estado (RF35)**

- **FR-003**: El sistema DEBE mostrar, para el periodo y el alcance del usuario, el conteo de
  expedientes en cada uno de los cuatro estados públicos: Recibido, En trámite, Respondido y
  Archivado, además del total.
- **FR-004**: El estado de cada expediente en el reporte DEBE calcularse con la misma regla y
  precedencia que la consulta del administrado (Archivado, Respondido, En trámite, Recibido). Un
  expediente respondido y luego archivado cuenta como Archivado. La suma de los cuatro estados DEBE
  ser igual al total del periodo.
- **FR-005**: El sistema DEBE mostrar "Pendientes" como agrupación de Recibido + En trámite, sin
  tratarla como un estado.
- **FR-006**: El sistema NO DEBE crear estados nuevos, y NO DEBE presentar "Atendidos" como estado
  ni como conteo: [PENDIENTE] el significado de "atendidos" (RF35) queda por validar con el docente.
- **FR-007**: La pantalla y el PDF DEBEN indicar que el estado es el **actual** y no el que tenía
  el expediente en su fecha de ingreso.

**Alcance por rol**

- **FR-008**: El Operador de Mesa de Partes DEBE contar todos los expedientes del sistema y PUEDE
  filtrar por área; con el filtro cuenta los expedientes donde esa área fue origen o destino de
  alguna derivación, archivada o no.
- **FR-009**: Dirección General y Usuario de área DEBEN contar solo los expedientes donde su área
  fue origen o destino de alguna derivación, en cualquier estado, archivada o no. Esta regla NO es
  la de la vista Archivados, que solo considera derivaciones ya archivadas. Un expediente sin
  derivación no lo cuenta ningún área. Dirección General se trata igual que un área, como ya hace
  el sistema, y toda su cuenta tiene un área asignada. No tienen filtro de área.
- **FR-010**: El Administrador DEBE ver los conteos globales y NO DEBE obtener ningún documento ni
  dato de expediente (código, administrado, asunto, área de un expediente concreto u otro).
  [SUPUESTO] El Administrador no accede hoy a expedientes por separación de funciones; la razón no
  está escrita en los documentos. [PENDIENTE] Validar con el docente estos permisos, incluida la
  diferencia con la HU21 ("Dirección u operador"). Si el reporte incorporara listados con detalle
  de expedientes, el alcance del Administrador DEBE revisarse.
- **FR-011**: El servidor DEBE aplicar el alcance; ocultarlo en la pantalla no basta. Un Usuario de
  área o de Dirección General nunca DEBE contar expedientes ajenos, ni siquiera manipulando los
  filtros.
- **FR-012**: Un expediente con varias derivaciones DEBE contarse una sola vez.

**Contenido**

- **FR-013**: El reporte DEBE contener solo conteos. NO DEBE incluir nombres del administrado,
  correos, documentos de identidad ni otros datos personales.
- **FR-014**: Un periodo sin datos DEBE mostrar total y estados en cero, y no un error.
- **FR-015**: El sistema DEBE validar los filtros (día, mes, año, estado, área) y rechazar los
  inválidos con un mensaje claro, sin exponer detalles técnicos.
- **FR-016**: El reporte en pantalla NO DEBE auditarse, igual que las bandejas.

**Informe PDF (Prioridad 2)**

- **FR-017**: El Operador de Mesa de Partes DEBE poder obtener un informe PDF con los mismos
  conteos y filtros que ve en pantalla. Ningún otro rol puede obtenerlo.
- **FR-018**: El PDF DEBE indicar quién lo generó, cuándo (fecha y hora de Lima) y con qué filtros;
  DEBE incluir la aclaración de FR-007 y la leyenda de que **no es un documento firmado
  digitalmente**.
- **FR-019**: El PDF se genera con la librería de PDF que el proyecto ya usa, sin dependencias
  nuevas.
- **FR-020**: Cada entrega del PDF DEBE registrar un evento de auditoría nuevo en el catálogo de
  eventos, con quién, cuándo y con qué filtros. El evento DEBE registrarse **antes** de generar el
  PDF; si no se puede registrar, el PDF no se entrega.
- **FR-021**: La prioridad 2 DEBE poder recortarse sin romper la prioridad 1: el reporte en
  pantalla funciona completo sin el PDF.

**Restricciones de diseño**

- **FR-022**: El reporte vive en un módulo nuevo `reportes` que no importa de otros módulos
  (ADR-015). La forma de obtener los estados se decide en el plan, no en esta especificación.

### Entidades clave

- **Reporte de expedientes**: vista calculada, no guardada, con periodo, filtros, total y conteos
  por estado. No es un registro persistente.
- **Filtros del reporte**: periodo (día, mes o año), estado opcional y área opcional (solo
  Operador).
- **Evento de auditoría del informe**: registro nuevo del catálogo que deja constancia de quién
  generó el PDF, cuándo y con qué filtros.
- **Expediente, derivación, respuesta y archivo**: ya existen (002, 003, 005); el reporte solo los
  lee para contar.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: En el 100 % de las consultas, la suma de los conteos por estado es igual al total del
  periodo.
- **SC-002**: En el 100 % de una muestra de expedientes de prueba que cubra los cuatro estados, el
  estado que cuenta el reporte coincide con el que muestra la consulta del administrado.
- **SC-003**: En pruebas con expedientes de varias áreas, un Usuario de área y un usuario de
  Dirección General cuentan 0 expedientes ajenos.
- **SC-004**: Un Administrador obtiene 0 datos de expediente en pantalla y en las respuestas del
  sistema.
- **SC-005**: Un expediente ingresado a las 23:30 hora de Lima cuenta en ese día, y uno ingresado
  a las 00:00 del día siguiente cuenta en ese día siguiente, en el 100 % de los casos de prueba (incluido fin de mes y de
  año).
- **SC-006**: Un periodo sin datos muestra ceros y ningún error en el 100 % de los casos.
- **SC-007**: El PDF se entrega solo con evento de auditoría registrado: en 100 % de las pruebas
  con fallo de auditoría simulado, no se entrega ningún PDF.
- **SC-008**: Un Operador obtiene el reporte en pantalla, con un periodo y un estado elegidos, en
  menos de 5 segundos con el volumen de datos de prueba del proyecto.

## Fuera de alcance

- Estado Observado (no existe, depende de la 004).
- Plazos y expedientes vencidos.
- "Atendido" como estado nuevo.
- Consulta del historial (RF33).
- Gráficos, exportación a CSV o XLSX.
- Listados con detalle de expedientes.
- Firma digital del informe.
- Cualquier integración con sistemas externos.

## Supuestos

- La fecha de ingreso es la ya guardada por 002; esta spec no cambia cómo se asigna. La fija el
  servidor al registrar y no se modifica después (ver Aclaraciones). [SUPUESTO] No hay otra vía de
  escritura en producción fuera de `src/`, `migrations/` y `tests/` (sin verificar).
- El sistema trabaja en la zona horaria America/Lima.
- Los roles son los existentes: Operador de Mesa de Partes, Usuario de área, Dirección General y
  Administrador del sistema.
- El alcance de Dirección General y Usuario de área es el de FR-009 (origen o destino de cualquier
  derivación), no el de la vista Archivados. Todo usuario tiene un área asignada.
- El reporte se calcula al momento de la consulta; no hay fotografías históricas del estado.
- El volumen de datos es el de un proyecto académico; no se prevén optimizaciones especiales.

## Puntos pendientes

1. [PENDIENTE] Significado de "atendidos" en RF35 (FR-006).
2. [PENDIENTE] Validar con el docente los permisos de FR-010 y la diferencia con la HU21.

Resueltos el 2026-12-12 (ver Aclaraciones): quién asigna `recibido_en` y el área de Dirección General.
