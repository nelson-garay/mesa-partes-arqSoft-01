# Patrones de diseño

## Objetivo

Documentar los patrones de diseño aplicados en el backend del Sistema de Gestión Documentaria, indicando dónde se usan, qué problema resuelven y con qué tecnología se implementan, para que el equipo programe de forma uniforme.

## Contexto

- **Estilo:** monolito modular con capas internas (Node.js + Express + TypeScript).
- **Enfoque interno:** Clean Architecture.
- **Base:** diagrama de componentes (C4 nivel 3) y diseño interno de módulos.

## Patrones aplicados

| Patrón | Dónde se usa | Problema que resuelve | Se implementa con | Archivos en el código |
|---|---|---|---|---|
| Repository | Todos los módulos → Base de datos | El negocio no debe conocer SQL | PostgreSQL (librería `pg`) | `derivacion.repository.ts`, `postgres-derivacion.repository.ts` |
| Adapter | Firma → Firma Perú | El firmador de Firma Perú tiene su propia forma de comunicarse | HTTPS, según la documentación técnica de Firma Perú | `solicitud-firma.port.ts`, `firma-peru.adapter.ts` |
| Adapter | Notificaciones → Servicio de correo | El servidor de correo usa su propio protocolo | SMTP con `nodemailer` (ADR-013) | `envio-correo.port.ts`, `correo-smtp.adapter.ts` |
| Adapter | Recepción → Administración | Recepción necesita el catálogo y la condición ofrecible, pero no debe conocer las tablas de Administración | API pública (`index.ts`) de Administración, traducida a un puerto propio | `catalogo.port.ts`, `catalogo.adapter.ts` |
| Adapter | Recepción → Notificaciones | Recepción pide un envío sin conocer la cola ni el cifrado de Notificaciones | API pública de Notificaciones, traducida a un puerto propio | `notificador.port.ts`, `notificaciones.adapter.ts` |
| Adapter | Recepción → Almacenamiento de archivos | El negocio pide "guardar" y "leer verificado" sin saber de rutas, `link` ni permisos | Volumen del servidor: `link` que falla si el destino existe, permiso 0440 y SHA-256 (ADR-012) | `almacen-documentos.port.ts`, `volumen-almacen-documentos.ts` |
| Adapter | Recepción → Generador del cargo | El cargo en PDF no debe atar el negocio a la librería que lo dibuja | `@cantoo/pdf-lib` | `generador-cargo.port.ts`, `cargo-pdf.ts` |
| Adapter | Derivación → otros módulos | Cada módulo expone sus datos en su propio lenguaje | API pública (`index.ts`) del otro módulo | `consulta-expedientes.port.ts`, `recepcion-expedientes.adapter.ts` |
| Facade | `index.ts` de cada módulo | Otros módulos no deben entrar a las clases ni a las tablas internas | Exportaciones de TypeScript | `index.ts` |
| Inyección de dependencias + Composition Root | `x.module.ts` de cada módulo | Los casos de uso no deben crear sus propias dependencias | Inyección por constructor, sin contenedor externo | `derivacion.module.ts` |
| Decorator | Administración → Caché | Consultar los catálogos de áreas y tipos de trámite más rápido sin modificar el repositorio | Redis | `cached-catalogo.repository.ts` (`CachedCatalogoRepository` y `CachedAreasRepository`) |
| Cola de trabajos (productor–consumidor) | Módulos → Notificaciones | Un fallo del correo no debe detener el trámite | pg-boss sobre PostgreSQL, encolado en la misma transacción (ADR-013) | `programar-envio.use-case.ts`, `pgboss-cola-envios.ts`, `enviar-correo.worker.ts` |
| Unit of Work | Todos los módulos → Historial (ADR-011) | Guardar una actuación y registrarla en el historial deben ir en una sola transacción | Transacción de `pg` compartida mediante `AsyncLocalStorage` | `src/shared/db/unidad-de-trabajo.ts` |
| Sección crítica por expediente | Observaciones, Respuestas, Derivación → Derivación | Dos actuaciones simultáneas sobre un expediente (dos observaciones, dos reemplazos del mismo documento) no deben prosperar ambas | Bloqueo `pg_advisory_xact_lock` de PostgreSQL por expediente, tomado con `bloquear(expedienteId)` de `CompuertaExpediente` (ADR-027) | `compuerta-expediente.ts`, `postgres-compuerta-expediente.ts` |
| Condición leída por puerto | Consulta → Observaciones | «Observado» no es un estado: se lee de las observaciones sin que el consumidor las importe | Puerto que declara el consumidor y que `aplicacion.ts` cumple con una consulta de solo lectura (ADR-028); hoy lo usa Consulta, y `CondicionObservado` queda sin conectar | `observaciones-publicas.port.ts`, `postgres-observaciones-publicas.ts`, `postgres-condicion-observado.ts` |

## Cómo funciona cada patrón

| Patrón | En pocas palabras |
|---|---|
| Repository | El negocio dice `guardar(derivacion)`; el repositorio escribe el SQL. |
| Adapter | Traduce: el sistema dice `solicitarFirma(documento)`, `obtenerResumen(codigo)` o `leerVerificado(ruta, huella)` y el adaptador lo convierte en la llamada propia de Firma Perú, del servidor de correo, del volumen de documentos o de otro módulo. |
| Facade | Cada módulo ofrece una sola puerta de entrada (`index.ts`); lo que no se exporta ahí no se puede usar desde fuera. |
| Inyección de dependencias + Composition Root | El caso de uso recibe interfaces en su constructor; `x.module.ts` decide qué implementación concreta se entrega. En las pruebas se entregan implementaciones falsas, sin base de datos. |
| Decorator | Busca primero en Redis; si no está, consulta PostgreSQL y lo guarda en Redis para la próxima vez (5 minutos). Cada cambio borra la copia **después de confirmar** la transacción (gancho de la Unit of Work), y si Redis no responde se consulta PostgreSQL directamente. |
| Cola de trabajos | El módulo deja la notificación en la cola y continúa; un proceso aparte (worker) envía el correo y reintenta si falla. |
| Unit of Work | El caso de uso pide `ejecutar(...)`; todos los repositorios, incluido el del Historial, usan la misma transacción, y si algo falla se revierte todo. |
| Sección crítica por expediente | Antes de decidir, el caso de uso toma el bloqueo del expediente; quien llega segundo espera y encuentra el estado ya cambiado. |
| Condición leída por puerto | El módulo que necesita saber si algo está observado pregunta por su propio puerto; no hay un campo «observado» que guardar ni que sincronizar. |

## Beneficio

- Cambiar la base de datos, el servidor de correo o la integración con Firma Perú solo afecta al repositorio o al adaptador.
- Los módulos se pueden modificar por dentro sin afectar a los demás, mientras su `index.ts` no cambie.
- Los casos de uso se prueban con Jest sin base de datos ni servicios externos.
- La caché con Redis se puede activar o retirar sin tocar las reglas de negocio.
- El trámite no se detiene si el correo falla.

## Patrones previstos para siguientes iteraciones

| Patrón | Dónde se aplicaría | Cuándo |
|---|---|---|
| Observer (eventos de dominio) | Módulos → Historial y Notificaciones | Si las llamadas directas a Historial y Notificaciones se vuelven muchas y repetitivas. |
| Strategy | Firma → Firma Perú o firma interna | Solo si se confirma una alternativa de firma distinta a Firma Perú. |