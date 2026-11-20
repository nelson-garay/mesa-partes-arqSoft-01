# Constitución del Sistema de Gestión Documentaria – Mesa de Partes (IES Público Manuel Antonio Hierro Pozo)

Proyecto del Instituto de Educación Superior Público "Manuel Antonio Hierro Pozo"
(Ayacucho, Perú). Toda la documentación del proyecto (especificaciones, planes, tareas,
ADR, diagramas, manuales y mensajes orientados al usuario) DEBE redactarse en español.

## Core Principles

### I. Trazabilidad Total

- Toda actuación sobre un expediente (registro, derivación, recepción por el área,
  observación, subsanación, respuesta, firma y archivo) DEBE generar un evento.
- Cada evento DEBE registrar como mínimo: actor, área, fecha y hora, tipo de actuación
  y motivo.
- Los eventos son inmutables: el historial NUNCA se edita ni se elimina. Una corrección
  se registra como un nuevo evento que referencia al anterior.
- Ninguna operación de negocio puede cambiar el estado de un expediente sin producir
  su evento correspondiente en la misma transacción.

**Justificación**: la Mesa de Partes es la evidencia oficial de lo ocurrido con cada
trámite; sin un historial completo e inalterable el sistema pierde su valor probatorio.

### II. Identidad del Expediente

- Cada expediente DEBE tener un código único e inmutable, asignado en el registro.
- La subsanación DEBE conservar el código original del expediente; NUNCA se crea un
  expediente nuevo para subsanar uno observado.
- Los documentos adjuntos DEBEN versionarse y NUNCA sobrescribirse. Para cada
  documento debe poder determinarse si fue agregado, reemplazado o corregido, cuándo,
  por quién y cuál era la versión previa.

**Justificación**: el ciudadano y las áreas deben referirse siempre al mismo trámite, y
cualquier documento presentado debe poder recuperarse tal como fue entregado.

### III. Especificación Primero

- No se implementa ninguna funcionalidad sin una especificación aprobada.
- Si durante la implementación surge una necesidad nueva, PRIMERO se actualiza y
  aprueba la especificación y después se modifica el código.
- No se inventan reglas de negocio, competencias de áreas, plazos ni requisitos legales.
  Todo dato no confirmado por el instituto DEBE marcarse explícitamente como
  "pendiente de validación" y no puede tratarse como requisito definitivo.

**Justificación**: el sistema refleja procedimientos institucionales y normativos reales;
una suposición implementada como regla genera trámites mal atendidos.

### IV. Protección de Datos y Seguridad

- El sistema DEBE cumplir la Ley N.° 29733, Ley de Protección de Datos Personales, y su
  reglamento.
- El ciudadano NO necesita cuenta para presentar ni consultar, pero la consulta de un
  expediente DEBE exigir un factor adicional al código del expediente (por ejemplo, un
  dato o clave que solo conozca el administrado). Conocer el código no basta.
- El personal DEBE autenticarse y operar con permisos mínimos según su rol y su área;
  nadie accede a expedientes fuera de su competencia sin autorización explícita.
- Todo el tráfico DEBE ir cifrado (HTTPS/TLS).
- Todo archivo recibido DEBE validarse (tipo, tamaño y contenido) antes de almacenarse.
- Las operaciones sensibles (accesos a datos personales, cambios de permisos, firmas,
  archivo, descargas masivas) DEBEN quedar auditadas.

**Justificación**: los expedientes contienen datos personales de ciudadanos y estudiantes;
su exposición tiene consecuencias legales y de confianza para el instituto.

### V. Legalidad del Procedimiento

- El sistema DEBE respetar el TUO de la Ley N.° 27444, Ley del Procedimiento
  Administrativo General.
- Mesa de Partes DEBE recibir todo documento presentado; el sistema NO permite que
  Mesa de Partes rechace un ingreso.
- Las observaciones DEBEN emitirlas únicamente las áreas competentes, nunca Mesa de
  Partes en el acto de recepción.
- Todo ingreso DEBE generar un cargo de recepción con la fecha y hora reales del
  servidor, no editables por el usuario.

**Justificación**: la recepción documental es un derecho del administrado y la fecha de
ingreso determina el cómputo de plazos legales.

### VI. Simplicidad Operable

- El sistema lo opera personal del instituto en un servidor propio; su instalación,
  respaldo y actualización DEBEN ser realizables por ese personal con la documentación
  del proyecto.
- Se elige la arquitectura más simple que cumpla los requisitos; el estilo
  arquitectónico se decide en el plan mediante un ADR que compare alternativas.
- Microservicios, caché, colas de mensajes u otros componentes de infraestructura
  adicionales SOLO se incorporan mediante un ADR aprobado que justifique su necesidad
  con un requisito concreto y documente su impacto operativo.

**Justificación**: un instituto público con recursos limitados no puede sostener una
infraestructura compleja; cada componente adicional es un costo permanente de operación.

### VII. Calidad Verificable

- Cada requisito DEBE tener criterios de aceptación comprobables.
- Se exigen pruebas unitarias, de integración y end-to-end para la funcionalidad
  entregada.
- Se exigen pruebas de rendimiento con k6 contra objetivos definidos en la
  especificación o el plan.
- La integración continua en GitHub DEBE ejecutar las pruebas en cada cambio; un cambio
  con la CI en rojo no se integra a la rama principal.
- Los secretos (contraseñas, claves, tokens, certificados) NUNCA se versionan en el
  repositorio.

**Justificación**: la calidad debe poder demostrarse con evidencia automática, no
afirmarse.

### VIII. Arquitectura Documentada y Viva

- La arquitectura DEBE documentarse con el modelo C4 (como mínimo contexto y
  contenedores; componentes cuando aporte claridad).
- Cada decisión arquitectónica relevante DEBE registrarse en un ADR con: contexto,
  alternativas consideradas, decisión y consecuencias.
- La documentación de arquitectura DEBE actualizarse en cada plan, no al final del
  proyecto.

**Justificación**: la documentación que se escribe al final no refleja las decisiones
reales ni sus motivos, y deja al personal operador sin referencia confiable.

## Restricciones de Cumplimiento y Operación

- **Idioma**: toda la documentación y la interfaz de usuario se redactan en español.
- **Marco normativo**: Ley N.° 29733 (protección de datos personales) y TUO de la
  Ley N.° 27444 (procedimiento administrativo general). Cualquier otra norma aplicable
  se incorpora solo tras confirmación del instituto (ver Principio III).
- **Despliegue**: servidor propio del instituto. No se asume dependencia de
  servicios en la nube ni de servicios externos, salvo las integraciones
  aprobadas expresamente (Firma Perú, en evaluación) o las que justifique un ADR.
- **Hora oficial**: las marcas de fecha y hora de eventos y cargos se toman del reloj
  del servidor, en la zona horaria de Perú (America/Lima).
- **Secretos**: se gestionan mediante variables de entorno o archivos excluidos del
  control de versiones.

## Flujo de Desarrollo y Puertas de Calidad

- **Flujo**: especificación aprobada → plan (con verificación de esta constitución,
  C4 y ADR actualizados) → tareas → implementación → revisión.
- **Verificación constitucional**: cada plan DEBE incluir una revisión explícita de
  cumplimiento de los ocho principios; toda excepción se registra con su justificación
  en la sección de seguimiento de complejidad del plan y, si es arquitectónica, en un ADR.
- **Puertas para integrar un cambio**:
  1. CI en GitHub en verde (unitarias, integración y end-to-end).
  2. Criterios de aceptación del requisito verificados.
  3. Sin secretos en el diff.
  4. Documentación C4/ADR actualizada si el cambio afecta la arquitectura.
  5. Pruebas k6 ejecutadas cuando el cambio afecte flujos con objetivos de rendimiento.

## Governance

- Esta constitución prevalece sobre cualquier otra práctica, guía o convención del
  proyecto. En caso de conflicto, rige la constitución.
- Toda enmienda requiere: justificación escrita, aprobación del responsable del
  proyecto e incremento de versión.
- **Política de versionado** (versionado semántico):
  - MAJOR: eliminación o redefinición incompatible de un principio o regla de gobierno.
  - MINOR: incorporación de un principio o sección, o ampliación material de una guía.
  - PATCH: aclaraciones, redacción o correcciones sin cambio semántico.
- **Revisión de cumplimiento**: cada plan DEBE verificar el cumplimiento de esta
  constitución antes de la fase de diseño y nuevamente tras ella; las revisiones de
  código DEBEN rechazar cambios que la contravengan sin excepción justificada.

**Version**: 1.0.0 | **Ratified**: 2026-11-20 | **Last Amended**: 2026-11-20
