# 03 – Requisitos funcionales

## EP01 – Recepción y registro

| ID | Requisito funcional |
|---|---|
| RF01 | El sistema debe permitir que el administrado presente un trámite por la web sin registrarse. |
| RF02 | El sistema debe permitir adjuntar documentos y validar el tipo real, el tamaño y el contenido de cada archivo antes de aceptarlo. |
| RF03 | El sistema debe exigir el voucher digital de pago en los tipos de trámite que tienen costo. |
| RF04 | El sistema debe mostrar el catálogo de tipos de trámite con sus requisitos, costo y plazo de atención. |
| RF05 | El sistema debe permitir que Mesa de Partes registre un ingreso presencial e incorpore los documentos digitalizados. |
| RF06 | El sistema debe asignar a cada expediente un código único e inmutable al registrarlo. |
| RF07 | El sistema debe generar un cargo de recepción con el código, la fecha y la hora del servidor y la lista de documentos recibidos. |
| RF08 | El sistema debe registrar la fecha y la hora reales de recepción y la fecha de presentación según la regla aprobada (D-01). |
| RF09 | El sistema debe permitir registrar documentos que no correspondan a un tipo del catálogo (oficios, documentos externos, denuncias). |
| RF10 | El sistema debe mostrar a Mesa de Partes los ingresos virtuales recibidos para su revisión. |
| RF11 | El sistema no debe permitir que Mesa de Partes rechace un ingreso. |

## EP02 – Derivación y recepción por área

| ID | Requisito funcional |
|---|---|
| RF12 | El sistema debe proponer el área destino según el tipo de trámite del expediente. |
| RF13 | El sistema debe registrar cada derivación con el área de origen, el área de destino, el responsable, la fecha y la hora, y las indicaciones. |
| RF14 | El sistema debe mostrar a cada área su bandeja de expedientes derivados y pendientes. |
| RF15 | El sistema debe permitir que el área confirme la recepción de un expediente derivado. |
| RF16 | El sistema debe permitir que un área o Dirección derive un expediente a otra área. |

## EP03 – Observación y subsanación

| ID | Requisito funcional |
|---|---|
| RF17 | El sistema debe permitir que el área competente observe un expediente registrando el motivo. |
| RF18 | El sistema debe comunicar la observación al administrado. |
| RF19 | El sistema debe permitir que el administrado subsane conservando el código original del expediente. |
| RF20 | El sistema debe conservar todas las versiones de los documentos e indicar si cada uno fue agregado, reemplazado o corregido. |

## EP04 – Respuesta, consulta y cierre

| ID | Requisito funcional |
|---|---|
| RF21 | El sistema debe permitir que el área registre una respuesta con sus documentos, indicando el área y el responsable. |
| RF22 | El sistema debe permitir que el administrado consulte su expediente presentando su código y un factor adicional de verificación. |
| RF23 | El sistema debe mostrar el estado, el área actual y el historial de actuaciones de un expediente. |
| RF24 | El sistema debe permitir que Mesa de Partes archive los documentos y trámites ingresados. |
| RF25 | El sistema debe permitir que el área archive un expediente atendido o concluido en ella. |

## EP05 – Firma digital

| ID | Requisito funcional |
|---|---|
| RF26 | El sistema debe permitir que el firmante firme digitalmente con su DNIe una derivación o una respuesta mediante Firma Perú. |
| RF27 | El sistema debe conservar la evidencia de la firma y verificar la integridad del documento firmado. |

## EP06 – Administración y auditoría

| ID | Requisito funcional |
|---|---|
| RF28 | El sistema debe autenticar al personal antes de permitirle cualquier operación interna. |
| RF29 | El sistema debe permitir gestionar usuarios, roles y su asignación a áreas. |
| RF30 | El sistema debe permitir gestionar las áreas de la institución. |
| RF31 | El sistema debe permitir gestionar el catálogo de tipos de trámite (requisitos, costo, plazo y área destino). |
| RF32 | El sistema debe registrar un evento inalterable por cada actuación sobre un expediente. |
| RF33 | El sistema debe permitir consultar la auditoría de accesos y actuaciones. |

## EP07 – Reportes

| ID | Requisito funcional |
|---|---|
| RF34 | El sistema debe generar reportes de expedientes por día, mes y año. |
| RF35 | El sistema debe generar reportes de expedientes por estado (recibidos, pendientes, atendidos, entre otros). |

## Relación entre historias de usuario y requisitos funcionales

| Historia de usuario | Requisitos funcionales relacionados |
|---|---|
| HU01 Presentar trámite por la web | RF01, RF11 |
| HU02 Adjuntar documentos y voucher | RF02, RF03 |
| HU03 Conocer requisitos del trámite | RF04 |
| HU04 Recibir cargo de recepción | RF06, RF07, RF08 |
| HU05 Registrar ingreso presencial | RF05, RF06, RF09, RF11 |
| HU06 Revisar ingresos virtuales | RF10 |
| HU07 Derivar según tipo de trámite | RF12, RF13 |
| HU08 Confirmar recepción en el área | RF15 |
| HU09 Derivar a otra área | RF13, RF16 |
| HU10 Ver bandeja de pendientes | RF14 |
| HU11 Observar expediente | RF17 (funcionalidad 004: construida; verificación completa pendiente, ver `specs/004-observacion-subsanacion/validacion.md`) |
| HU12 Subsanar observación | RF18, RF19, RF20 (funcionalidad 004: construida; verificación completa pendiente; sin pasos nuevos en el recorrido público ni reenvío manual del aviso) |
| HU13 Registrar respuesta | RF21 |
| HU14 Consultar estado del expediente | RF22, RF23 |
| HU15 Ver historial del expediente | RF23, RF32 |
| HU16 Archivar documentos ingresados | RF24 |
| HU17 Firmar digitalmente | RF26, RF27 |
| HU18 Gestionar usuarios, roles y áreas | RF28, RF29, RF30 |
| HU19 Mantener catálogo de trámites | RF31 |
| HU20 Consultar auditoría | RF32, RF33 |
| HU21 Generar reportes | RF34, RF35 (implementados por la funcionalidad 007, `specs/007-reportes-minimos/`) |
| HU22 Archivar expediente atendido | RF25 |

## Trazabilidad de EP07 – Reportes con la funcionalidad 007

| Requisito o historia | Funcionalidad | Dónde se implementa |
|---|---|---|
| RF34 · reportes por día, mes y año (HU21) | 007 `reportes-minimos` | `GET /api/v1/reportes/expedientes` con periodo día, mes o año (hora de Lima); módulo `src/modules/reportes/` |
| RF35 · reportes por estado (HU21) | 007 `reportes-minimos` | Mismo endpoint: cuatro estados (Recibido, En trámite, Respondido, Archivado) y «Pendientes» (Recibido más En trámite) |
| HU21 · informe | 007 `reportes-minimos` | Informe PDF del Operador, `GET /api/v1/reportes/expedientes/informe`, con evento de auditoría previo |

**[PENDIENTE] con el docente** (se mantienen las decisiones aprobadas hasta que responda):

1. **Qué significa «atendidos» (RF35).** El requisito lista «recibidos, pendientes, atendidos, entre otros», pero el sistema calcula cuatro estados del expediente. Hoy el reporte no tiene una categoría «atendidos»; «Respondido» y «Archivado» son estados separados y «Pendientes» agrupa Recibido y En trámite.
2. **Permisos del Administrador frente a la HU21.** La HU21 dice «Dirección u operador de Mesa de Partes». Hoy el Administrador del sistema **puede consultar** el reporte de todo el sistema (decisión de ADR-021) pero **no** descargar el informe PDF (solo el Operador; otro rol recibe 403). Si el docente decide otra cosa, solo cambia la función `alcanceDe` y su prueba.
