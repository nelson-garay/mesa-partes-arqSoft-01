# Componentes arquitectónicos

![Diagrama de componentes del Sistema de Gestión Documentaria](../../img/componentes-arquitectonicos.drawio.svg)

## Componentes y relaciones

| Componente | Responsabilidad | Se relaciona con |
|---|---|---|
| **API REST** | Expone `/api/v1`, autentica, autoriza por rol y área, valida la entrada e invoca los casos de uso. | Todos los módulos |
| **Recepción** | Registra expedientes virtuales y presenciales y emite el cargo. | Notificaciones: envía el código de verificación y el cargo · Administración: consulta el catálogo y la condición vigente |
| **Derivación** | Deriva expedientes a un área, para atención o conocimiento (la derivación a varias áreas a la vez es la historia 5, aún sin implementar); cada área confirma la recepción en su bandeja, puede devolver con motivo y ve lo que envió. También **archiva** el expediente con motivo (el área con la atención recibida o Mesa de Partes en lo que ingresó): el expediente queda de solo lectura y se ofrece la vista de archivados; no hay reapertura. Es la fuente única de la regla de acceso por expediente (ADR-015) y entrega a Respuestas y a Consulta, por puertos inyectados, si el expediente está archivado y los hechos del recorrido. | Administración: consulta áreas y responsables · Firma: solicita la firma de la derivación |
| **Observaciones** | Registra observaciones y subsanaciones. | Recepción: registra los documentos de subsanación conservando el código · Notificaciones: comunica la observación |
| **Respuestas** | El área con una derivación de atención recibida registra una respuesta inmutable (texto y documentos opcionales); las correcciones son respuestas nuevas. Entrega al administrado el aviso por correo. La conformidad del voucher (historia 2) **aún no está implementada**. | Derivación: consulta si el área puede responder, por el puerto `CompuertaExpediente` · Recepción: guarda los documentos de respuesta · Notificaciones: encola el aviso · Historial: registra la actuación · Firma: solicitará la firma de la respuesta (aún sin implementar) |
| **Consulta** | Atiende la consulta pública del administrado con código y clave, sin cuenta: calcula estado, área actual, recorrido y respuestas con lenguaje del administrado; descarga documentos de respuesta; limita los intentos por código y por origen con contadores en PostgreSQL (ADR-016, ADR-017) y da respuestas indistinguibles. Es una hoja: ningún módulo la usa. | Recepción, Derivación y Respuestas: leen hechos neutros por puertos · Administración: nombres de áreas · Historial: registra las consultas y los bloqueos · PostgreSQL: contadores de intentos |
| **Firma** | Gestiona la firma digital de derivaciones y respuestas. | Firma Perú: envía los parámetros y recibe el documento firmado [HTTPS] |
| **Notificaciones** | Envía al administrado el cargo, las observaciones y las respuestas. | Servicio de correo: envío asíncrono [SMTP mediante la cola pg-boss] |
| **Historial** | Registra de forma inmutable las actuaciones de todos los módulos. | Recibe los eventos de todos los módulos |
| **Administración** | Gestiona usuarios, roles, áreas y tipos de trámite. | Caché: almacena los catálogos [Redis] |
| **Reportes** | Genera reportes por día, mes, año y estado. | Historial: consulta las actuaciones |

Cada módulo se usa solo a través de su interfaz pública (servicio) y nunca accede a las tablas de otro módulo. Todos los módulos guardan sus datos en PostgreSQL y los documentos en el almacenamiento de archivos, junto con su hash.