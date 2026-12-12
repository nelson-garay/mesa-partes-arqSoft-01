# Nivel 3 · Diagrama de componentes

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes · **Contenedor detallado:** API Backend  
> **Modelo:** C4 · Nivel 3 de 4 · **Versión:** 1.0

---

## 1. Objetivo

Abrir el contenedor **API Backend** del nivel 2 y mostrar sus **componentes**: los módulos del monolito modular, la responsabilidad de cada uno y cómo se relacionan entre sí y con la base de datos, la caché, el almacenamiento de archivos y los sistemas externos.

| Aspecto | Descripción |
|---|---|
| Pregunta que responde | ¿Cómo se divide el backend por dentro y qué hace cada parte? |
| Audiencia | Arquitectos y desarrolladores |
| Qué es un componente | Un grupo de funcionalidades con una responsabilidad clara, accesible mediante una interfaz. En este proyecto, cada **módulo** del monolito es un componente |
| Nivel anterior | `Nivel2-DiagramadeContenedores.md` |
| Siguiente nivel | `Nivel4-DiagramadeCodigo.md` |

---

## 2. Diagrama

![Diagrama de componentes de la API Backend](../../img/componentes-arquitectonicos.drawio.svg)

> Es el mismo diagrama de `02-arquitectura-software/componentes-arquitectonicos.md`, para que exista una sola versión.

---

## 3. Componentes

| Componente | Responsabilidad | Funcionalidades principales | Carpeta en el código |
|---|---|---|---|
| **API REST** | Punto de entrada HTTP del contenedor | Rutas `/api/v1`, autenticación, autorización por rol y área, validación de la entrada, manejo de errores | `src/shared/http/` |
| **Recepción** | Ingreso de expedientes | Registro virtual y presencial, código único, cargo con clave de consulta, archivo de documentos de ingreso | `src/modules/recepcion/` |
| **Derivación** | Recorrido interno del expediente | Derivar a un área para atención o conocimiento (a varias áreas a la vez: historia 5, pendiente), confirmar la recepción en la bandeja del área, devolver con motivo, vista de enviados y recorrido; archivar el expediente y la vista de archivados (005); fuente única de la regla de acceso por expediente (ADR-015) | `src/modules/derivacion/` |
| **Observaciones** | Observación y subsanación | Registrar el motivo, recibir la subsanación conservando el código y las versiones de documentos | `src/modules/observaciones/` |
| **Respuestas** | Atención del área | Registrar la respuesta del área al administrado, con documentos; conformidad del voucher (005) | `src/modules/respuestas/` |
| **Consulta** | Seguimiento del administrado | Consulta pública con código y clave: estado, área actual, recorrido, respuestas y descarga, con respuestas indistinguibles y límites de intentos por código y por origen (ADR-016, ADR-017) | `src/modules/consulta/` |
| **Firma** | Firma digital | Preparar la firma con Firma Perú y guardar el documento firmado | `src/modules/firma/` |
| **Notificaciones** | Comunicación con el administrado | Enviar el cargo, las observaciones y las respuestas por correo mediante la cola | `src/modules/notificaciones/` |
| **Historial** | Trazabilidad | Registrar de forma inmutable todas las actuaciones | `src/modules/historial/` |
| **Administración** | Configuración del sistema | Usuarios, roles, áreas y tipos de trámite | `src/modules/administracion/` |
| **Reportes** | Información de gestión | Reportes por día, mes, año y estado | `src/modules/reportes/` |

---

## 4. Relaciones entre componentes

| Origen | Destino | Descripción | Tipo de comunicación |
|---|---|---|---|
| Aplicación web | API REST | Llama a la API | HTTPS/JSON |
| API REST | Módulos de negocio | Invoca los casos de uso | Llamada en memoria |
| Derivación | Recepción | Consulta el expediente y los nombres de la bandeja por lote; marca el ingreso como revisado y derivado; descarga sus documentos; guarda el documento de derivación en el almacén de documentos (ADR-012) | Llamada en memoria (API pública del módulo), en la misma transacción (ADR-011) |
| Recepción | Derivación | Pregunta si el área del operador tiene una derivación vigente antes de permitir la descarga de un expediente derivado (FR-026 de 003) | Puerto `AccesoDocumentos` de Recepción, inyectado en `aplicacion.ts` con la `ConsultaAcceso` de Derivación; sin `import` hacia Derivación (ADR-015) |
| Recepción | Derivación | Pide la ruta y la huella de los documentos de derivación para incluirlos en la verificación periódica de documentos (FR-033 de 003), de modo que no se informen como huérfanos | Puerto `DocumentosExternos` de Recepción, inyectado en `aplicacion.ts` con `crearConsultaDocumentos(pool)` de Derivación; sin `import` hacia Derivación (ADR-015) |
| Derivación | Administración | Consulta las áreas activas y cuántas personas activas tiene cada una | Llamada en memoria |
| Administración | Derivación | Pregunta cuántas derivaciones que requieren acción tiene un área antes de desactivarla (pendientes de recepción, o de atención recibidas) | Puerto inyectado en `aplicacion.ts` (ADR-015) |
| Derivación | Firma | Solicita la firma de la derivación (spec 006; en la 003 solo hay un puerto reservado) | Llamada en memoria |
| Observaciones | Recepción | Registra los documentos de subsanación | Llamada en memoria |
| Observaciones | Notificaciones | Comunica la observación | Llamada en memoria + cola |
| Recepción | Notificaciones | Envía el código de verificación y el cargo | Llamada en memoria + cola de pg-boss encolada en la misma transacción (ADR-013) |
| Recepción | Administración | Consulta los tipos ofrecibles y la condición ofrecible vigente para congelarla en el expediente | Llamada en memoria (API pública del módulo) |
| Notificaciones | Historial | Registra el resultado de cada envío | Llamada en memoria |
| Respuestas | Recepción | Consulta el expediente (código, correo, condiciones congeladas) y guarda los documentos de respuesta en el almacén de documentos (ADR-012) | Llamada en memoria (API pública del módulo), en la misma transacción (ADR-011) |
| Respuestas | Notificaciones | Encola el aviso de respuesta al administrado, sin su contenido ni la clave | Llamada en memoria + cola de pg-boss encolada en la misma transacción (ADR-013) |
| Respuestas | Derivación | Toma el bloqueo por expediente y pregunta si el área tiene atención vigente y si el expediente está archivado | Puerto `CompuertaExpediente` de Respuestas, inyectado en `aplicacion.ts` con `crearCompuertaExpediente(pool)` de Derivación; sin `import` hacia Derivación (ADR-015) |
| Respuestas | Firma | Solicitará la firma de la respuesta (spec 006; en la 005 no hay integración) | Llamada en memoria |
| Consulta | Recepción | Localiza el expediente por código y lee los documentos de respuesta verificando su huella | Llamada en memoria (API pública del módulo) |
| Consulta | Derivación | Lee hechos neutros del recorrido (derivaciones, recepciones, devoluciones, archivo), sin motivos, indicaciones ni personal | Puerto `SeguimientoPublico` de Consulta, inyectado en `aplicacion.ts`; sin `import` (ADR-016) |
| Consulta | Respuestas | Lee las respuestas y sus documentos, atados al expediente | Puerto `RespuestasPublicas` de Consulta, inyectado en `aplicacion.ts`; sin `import` (ADR-016) |
| Consulta | Administración | Consulta el nombre de las áreas, también desactivadas | Llamada en memoria (API pública del módulo) |
| Recepción | Respuestas | Pide la ruta y la huella de los documentos de respuesta para la verificación periódica (FR-027 de 005) | Puerto `DocumentosExternos` de Recepción (lista de fuentes), inyectado en `aplicacion.ts`; sin `import` |
| Derivación | Recepción | Fija una vez la marca de expediente archivado al archivar (005) | Llamada en memoria, en la misma transacción (ADR-011) |
| Reportes | Historial | Consulta las actuaciones | Llamada en memoria |
| Todos los módulos | Historial | Registran cada actuación | Llamada en memoria |

---

## 5. Relaciones con contenedores y sistemas externos

| Componente | Destino | Descripción | Protocolo | Patrón aplicado |
|---|---|---|---|---|
| Todos los módulos | Base de datos (PostgreSQL) | Cada módulo lee y escribe **solo sus propias tablas** | SQL | Repository |
| Módulos con documentos | Almacenamiento de archivos | Guardan y leen documentos con su hash | E/S | Repository |
| Administración | Caché (Redis) | Guarda y lee los catálogos en memoria | TCP | Decorator |
| Firma | Firma Perú | Envía los parámetros y recibe el documento firmado | HTTPS | Adapter |
| Notificaciones | Servicio de correo | Envía los correos de forma asíncrona | SMTP (cola pg-boss) | Adapter + cola de trabajos |

---

## 6. Reglas del monolito modular

| # | Regla | Motivo |
|---|---|---|
| 1 | Todos los componentes se despliegan juntos en el contenedor API Backend | Es un monolito: un solo proceso y un solo despliegue |
| 2 | Un módulo usa a otro solo a través de su API pública (`index.ts`) | Evita que un cambio interno en un módulo rompa a los demás |
| 3 | Un módulo no lee ni escribe las tablas de otro módulo | Mantiene la independencia de los datos de cada módulo |
| 4 | Cada sistema externo se integra en un único módulo | La integración queda en un solo lugar y es fácil de reemplazar |
| 5 | Cada módulo se organiza por dentro con Clean Architecture | Las reglas del proceso no dependen de la tecnología (ver nivel 4) |
| 6 | dependency-cruiser verifica las reglas 2 y 5 en la CI | Las reglas se cumplen de forma automática, no solo por acuerdo |