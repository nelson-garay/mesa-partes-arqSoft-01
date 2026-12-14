# Nivel 4 · Diagrama de código

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes · **Módulo detallado:** Derivación  
> **Modelo:** C4 · Nivel 4 de 4 · **Notación:** UML  
> **Versión:** 1.2 · incluye las clases de la funcionalidad 005 (respuestas, consulta y archivo) y el módulo `observaciones` de la 004

---

## 1. Objetivo

Mostrar **cómo está organizado el código** de un componente del nivel 3: sus clases, interfaces y la forma en que colaboran. Se detalla el flujo **Derivar expediente**, que involucra al módulo **Derivación** y su comunicación con Recepción, Administración e Historial.

| Aspecto | Descripción |
|---|---|
| Pregunta que responde | ¿Qué clases existen dentro de un módulo y cómo se relacionan? |
| Audiencia | Desarrolladores |
| Notación | UML (diagrama de clases y diagrama de secuencia). El modelo C4 recomienda UML para este nivel |
| Por qué solo un módulo | El nivel 4 es opcional en C4 y se dibuja solo para los componentes más representativos. Derivación es el núcleo del recorrido del expediente y usa la API pública de otros módulos |
| Nivel anterior | `Nivel3-Diagrama-de-Componentes.md` |

---

## 2. Diagrama de clases

![Diagrama de clases del módulo Derivación](../../img/clases-modulo-derivacion.drawio.svg)

### 2.1 Capas de Clean Architecture

| Capa | Contiene | Regla |
|---|---|---|
| **Presentación** | Controladores, rutas, esquemas de validación | Traduce HTTP a llamadas del caso de uso y viceversa |
| **Aplicación** | Casos de uso | Coordina los pasos del proceso; no conoce la tecnología |
| **Dominio** | Entidades, enumeraciones, DTO, interfaces | Contiene las reglas del proceso; no importa nada de las otras capas |
| **Infraestructura** | Repositorios y adaptadores | Implementa las interfaces del dominio con PostgreSQL o con la API pública de otros módulos |

> **Regla de dependencia:** las flechas del código apuntan hacia el dominio. Las clases de infraestructura implementan interfaces del dominio (triángulo hueco); el dominio nunca conoce a la infraestructura.

### 2.2 Clases del módulo Derivación

| Clase | Tipo | Capa | Responsabilidad |
|---|---|---|---|
| `DerivacionController` | Controlador | Presentación | Recibe `POST /api/v1/derivacion/expedientes/{expedienteId}/derivaciones` (y las demás rutas `/derivacion/*`) y responde |
| `DerivarExpedienteUseCase` | Caso de uso | Aplicación | Bloquea el expediente, consulta el expediente y las áreas, aplica la política, crea una derivación por destino (hoy un solo destino: la derivación múltiple es la historia 5, pendiente), cierra la del área si corresponde y registra en el historial, todo en una transacción |
| `DevolverDerivacionUseCase` · `ConfirmarRecepcionUseCase` | Caso de uso | Aplicación | Devolver (cerrar la original y crear la inversa) y confirmar la recepción, con `UPDATE` condicional |
| `DerivarExpedienteCommand` | DTO | Aplicación | Datos de entrada del caso de uso |
| `Derivacion` | Entidad | Dominio | Valida RN-01 a RN-13 que le corresponden y controla las transiciones de estado |
| `EstadoDerivacion` | Enumeración | Dominio | PENDIENTE_RECEPCION, RECIBIDA, DEVUELTA, DERIVADA (nombres visibles **[PENDIENTE]**) |
| `Finalidad` | Enumeración | Dominio | ATENCION, CONOCIMIENTO |
| `PoliticaDerivacion` | Servicio de dominio | Dominio | Quién deriva, cuántos destinos y si ya hay una atención vigente, con las reglas configurables FR-015 a FR-017 y FR-024 |
| `ResumenExpediente` | DTO | Dominio | Datos del expediente que entrega Recepción (id, código, canal, área destino del tipo —la sugerida—, clase del documento, fecha de revisión y de derivación) |
| `RepositorioDerivaciones` | Interfaz | Dominio | Contrato para bloquear el expediente, guardar, cambiar el estado de forma condicional y buscar derivaciones |
| `ConsultaAcceso` | Interfaz | Dominio | Regla de acceso por expediente (ADR-015): `accesoDeArea` (datos, documentos y voucher), `tieneDerivacionVigente` y `contarPendientesDeAccion`; la usan también Recepción y Administración mediante puertos inyectados |
| `ConsultaExpedientes` | Interfaz | Dominio | Contrato para obtener el resumen y el detalle de un expediente, descargar sus documentos y marcarlo como revisado y derivado |
| `ConsultaAreas` | Interfaz | Dominio | Contrato para obtener y listar las áreas activas y bloquearlas mientras se deriva o devuelve |
| `ConsultaPersonal` | Interfaz | Dominio | Contrato para obtener nombres de usuario y el personal activo de un área |
| `ArchivosDerivacion` | Interfaz | Dominio | Contrato para el documento de derivación: subir temporal, confirmar, descartar y leer verificando la huella (ADR-012) |
| `RegistroHistorial` | Interfaz | Dominio | Contrato para registrar una actuación |
| `PostgresDerivacionRepository` | Repositorio | Infraestructura | Implementa `RepositorioDerivaciones` con PostgreSQL |
| `RecepcionExpedientesAdapter` | Adaptador | Infraestructura | Implementa `ConsultaExpedientes` con la API pública de Recepción |
| `AdministracionAreasAdapter` · `AdministracionPersonalAdapter` | Adaptador | Infraestructura | Implementan `ConsultaAreas` y `ConsultaPersonal` con la API pública de Administración |
| `RecepcionArchivosAdapter` | Adaptador | Infraestructura | Implementa `ArchivosDerivacion` con la API pública de Recepción |
| `PostgresConsultaAcceso` (`crearConsultaAcceso`) | Consulta de solo lectura | Infraestructura | Implementa `ConsultaAcceso` sobre el índice de derivaciones vigentes |
| `PostgresConsultaDocumentos` (`crearConsultaDocumentos`) | Consulta de solo lectura | Infraestructura | Entrega a Recepción la ruta y la huella de los documentos de derivación para su verificación periódica (FR-033) |
| `HistorialAdapter` | Adaptador | Infraestructura | Implementa `RegistroHistorial` con la API pública de Historial |

### 2.3 Notación UML utilizada

| Símbolo | Significado | Ejemplo |
|---|---|---|
| Línea continua con flecha abierta | Asociación: la clase tiene una referencia a la otra | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` |
| Línea discontinua con flecha abierta | Dependencia: la usa, la crea o la retorna | `DerivarExpedienteUseCase` «crea» `Derivacion` |
| Línea discontinua con triángulo hueco | Realización: implementa una interfaz | `PostgresDerivacionRepository` ▷ `RepositorioDerivaciones` |
| Nombre en cursiva con «interface» | Interfaz | `ConsultaExpedientes` |
| `-` y `+` | Atributo o método privado y público | `- estado`, `+ crear()` |

---

## 3. Diagrama de secuencia: derivar expediente

![Diagrama de secuencia de derivar expediente](../../img/secuencia-derivar-expediente.drawio.svg)

| Paso | Origen → destino | Acción |
|---|---|---|
| 1 | Cliente web → `DerivacionController` | Envía `POST /api/v1/derivacion/expedientes/{expedienteId}/derivaciones` con `Idempotency-Key`, los destinos (área, finalidad, indicaciones) y un documento opcional |
| 2 | `DerivacionController` → `DerivarExpedienteUseCase` | Ejecuta el caso de uso dentro de la unidad de trabajo (ADR-011) |
| 3 | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` | Bloquea el expediente hasta el fin de la transacción |
| 4 | `DerivarExpedienteUseCase` → `ConsultaExpedientes` | Obtiene el resumen del expediente desde Recepción; si no existe, `404` |
| 5 | `DerivarExpedienteUseCase` → `ConsultaAreas` | Verifica que las áreas de destino estén activas |
| 6 | `DerivarExpedienteUseCase` → `PoliticaDerivacion` | Decide si el usuario puede derivar (`403`) y cuántos destinos y atenciones admite (`409`) |
| 7 | `DerivarExpedienteUseCase` → `Derivacion` | Crea una derivación por destino en PENDIENTE_RECEPCION y, si el área deriva para atención, cierra la suya como DERIVADA |
| 8 | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` → PostgreSQL | Guarda las derivaciones y el cierre con un `UPDATE` condicional |
| 9 | `DerivarExpedienteUseCase` → `ConsultaExpedientes` | Solo al ingreso: marca el ingreso como revisado si faltaba y como derivado |
| 10 | `DerivarExpedienteUseCase` → `RegistroHistorial` | Registra un EXPEDIENTE_DERIVADO por destino |
| 11 | `DerivacionController` → Cliente web | Responde `201 Created` con la operación y sus derivaciones |
| Alt. | Alternativa | Si se incumple una regla u otra persona cambió el estado antes, no se guarda nada y se responde `403` o `409` |

La devolución sigue el mismo esquema en una sola transacción: la original pasa a DEVUELTA y se crea la derivación inversa con el motivo (detalle en `diseño-interno-de-modulos.md`, sección 5.1).

---

## 3.1 Clases de la funcionalidad 005

Se describen en tablas; los diagramas SVG de estas clases son opcionales (T117) y no se han regenerado. El detalle por capa está en `03-diseño-de-software/diseño-interno-de-modulos.md`, sección 7. Todas siguen la misma regla de dependencia: el dominio no conoce la infraestructura.

| Clase | Módulo · capa | Tipo | Responsabilidad |
|---|---|---|---|
| `Respuesta` | `respuestas` · Dominio | Entidad inmutable | Respuesta del área al administrado: texto de 1 a 5000 caracteres; una corrección es otra respuesta que referencia a la anterior (`corrigeId`) |
| `DocumentoRespuesta` | `respuestas` · Dominio | Entidad inmutable | Documento adjunto a una respuesta, guardado con su huella SHA-256 |
| `PoliticaRespuesta` | `respuestas` · Dominio | Servicio de dominio | Decide quién responde: rol permitido y atención vigente; distingue solo conocimiento, sin atención y expediente archivado |
| `RegistrarRespuestaUseCase` | `respuestas` · Aplicación | Caso de uso | Registra la respuesta, el historial y el aviso en una transacción, bajo el bloqueo del expediente |
| `CompuertaExpediente` | `respuestas` · Dominio | Interfaz (puerto) | Estado para actuar: atención vigente, solo conocimiento, archivado; la implementa `PostgresCompuertaExpediente` de Derivación |
| `PostgresRespuestaRepository` | `respuestas` · Infraestructura | Repositorio | Guarda respuestas y documentos en el esquema `respuestas` |
| `PoliticaIntentos` | `consulta` · Dominio | Servicio de dominio | Regla «reservar antes de verificar»: máximo de intentos por ventana y bloqueo; modelo en memoria de la sentencia atómica de PostgreSQL |
| `ContadoresDeIntentos` | `consulta` · Dominio | Interfaz (puerto) | `reservar`, `devolver` y `limpiar` los contadores por código y por origen |
| `PostgresContadoresIntentos` | `consulta` · Infraestructura | Repositorio | Implementa el puerto con una sentencia atómica fuera de la unidad de trabajo; guarda solo un HMAC (ADR-017) |
| `VerificadorClave` · `Argon2VerificadorClave` | `consulta` · Dominio / Infraestructura | Interfaz y adaptador | Verificación Argon2id; con un código inexistente verifica contra un hash simulado |
| `AutenticadorConsulta` | `consulta` · Aplicación | Servicio de aplicación | Reserva, verifica y devuelve la reserva; da respuestas indistinguibles (ADR-016) |
| `ConsultarSeguimientoUseCase` | `consulta` · Aplicación | Caso de uso | Calcula estado, área actual y recorrido con hechos neutros de otros módulos |
| `EstadoPublico` · `calcularEstado` · `TextosPublicos` | `consulta` · Dominio | Enumeración, función y constantes | Estados Recibido, En trámite, Respondido y Archivado (nombres **[PENDIENTE]**); el texto del administrado vive solo aquí |
| `ConsultaController` · `origen.middleware` | `consulta` · Presentación | Controlador y middleware | `POST /api/v1/publico/seguimiento` y descarga de documentos; `401` y `429` con mensaje fijo y `Cache-Control: no-store` |
| `ArchivoExpediente` | `derivacion` · Dominio | Objeto de valor inmutable | Acto de archivar: motivo, quién, área, título y fecha; no hay reapertura |
| `PoliticaArchivo` | `derivacion` · Dominio | Servicio de dominio | Quién archiva (área con atención recibida o Mesa de Partes en lo que ingresó) y qué lo impide |
| `SituacionExpediente` | `derivacion` · Dominio | Objeto de valor | Gana el hecho `archivado`, leído bajo el bloqueo del expediente |
| `ArchivarExpedienteUseCase` · `PrepararArchivoUseCase` · `ConsultarArchivadosUseCase` | `derivacion` · Aplicación | Casos de uso | Archivar con `Idempotency-Key`, preparar el diálogo y listar archivados |

No hay clases de conformidad del voucher: esa fase (migración 013) no está implementada.

## 3.2 Módulo `observaciones` y subida múltiple (funcionalidad 004)

Se describe en tablas; no hay diagrama SVG nuevo. Mismas capas y regla de dependencia que los demás módulos: el dominio no conoce la infraestructura, y Derivación, Consulta y Recepción llegan **por puertos inyectados** en `aplicacion.ts`, sin `import` (ADR-015). Diseño interno: `03-diseño-de-software/diseño-interno-de-modulos.md`, sección 9.

| Clase o archivo | Capa | Tipo | Responsabilidad |
|---|---|---|---|
| `Observacion` (`observacion.ts`) | Dominio | Entidad inmutable | Motivo de 1 a 2000 caracteres (recortado), número dentro del expediente, responsable y rol; error `OBSERVACION_YA_VIGENTE` |
| `PoliticaObservacion` | Dominio | Servicio de dominio | Quién observa: rol permitido y atención vigente; copia de `PoliticaRespuesta` (la competencia por tipo de trámite, D-03, sigue **[PENDIENTE]**) |
| `documento-version.ts` (`resolverDeclaraciones`) | Dominio | Funciones puras | Versiones vigentes y reemplazos: AGREGA sin documento, REEMPLAZA con una versión vigente del mismo expediente; nunca se sobrescribe |
| `CompuertaExpediente` · `AccesoDeArea` · `ConsultaExpedientes` · `ArchivosSubsanacion` · `Notificador` · `RegistroHistorial` · `RepositorioObservaciones` | Dominio | Interfaces (puertos) | Lo que el módulo necesita de otros; la compuerta y el acceso los cumplen `crearCompuertaExpediente(pool)` y `crearConsultaAcceso(pool)` de Derivación |
| `PrepararObservacionUseCase` · `RegistrarObservacionUseCase` · `ListarObservacionesUseCase` · `estado-aviso` | Aplicación | Casos de uso | Preparar el diálogo (`puedeObservar` y su motivo), registrar (bloqueo, política, observación, aviso y evento en una transacción, con `Idempotency-Key`) y listar con el estado del aviso |
| `SubsanarExpedienteUseCase` | Aplicación | Caso de uso | `bloquear` → validar forma y declaraciones → confirmar archivos → insertar subsanación y documentos → eventos, todo o nada; idempotente; actor `ADMINISTRADO` |
| `DescargarDocumentoSubsanacionUseCase` | Aplicación | Caso de uso | Evento **antes** de entregar la versión, huella verificada; con el historial caído, `503 AUDITORIA_NO_DISPONIBLE` sin archivo |
| `PostgresObservacionRepository` | Infraestructura | Repositorio | Esquema `observaciones` (3 tablas de solo anexado, migración 013); traduce el disparador a `OBSERVACION_YA_VIGENTE` |
| `PostgresObservacionesPublicas` (`crearObservacionesPublicas`) | Infraestructura | Consulta de solo lectura | Observación vigente y documentos vigentes para el seguimiento público (puerto de Consulta) |
| `PostgresDocumentosSubsanacion` (`crearDocumentosSubsanacion`) | Infraestructura | Consulta de solo lectura | Ruta y huella de los documentos de subsanación para `verificar-documentos` (puerto `DocumentosExternos` de Recepción) |
| `PostgresCondicionObservado` (`crearCondicionObservado`) | Infraestructura | Consulta de solo lectura | **Existe pero no se inyecta en ningún módulo** (E1 y E3 no implementadas) |
| `RecepcionArchivosAdapter` · `RecepcionExpedientesAdapter` | Infraestructura | Adaptadores | Subida temporal con dueño efímero, confirmar, descartar y leer verificado; expediente y datos para el aviso, sobre `index.ts` de Recepción |
| `NotificacionesAdapter` · `plantilla-aviso-observacion` · `HistorialAdapter` | Infraestructura | Adaptadores | Aviso `AVISO_OBSERVACION` (`envioId` generado antes de guardar; PENDIENTE, ENVIADO, FALLIDO o SIN_CORREO) y registro del historial |
| `ObservacionesController` · `observaciones.routes` · `observaciones.schema` | Presentación | Controlador, rutas, esquemas | `GET …/preparacion`, `GET` y `POST …/observaciones` y la descarga de una versión de subsanación |

**Subida múltiple (en `recepcion`, aditiva).** `crearSubidaMultiple` en `presentation/subida.middleware.ts` acepta de 0 a `maximoArchivos` archivos en el campo `archivos`, llama a `antesDelPrimerArchivo` (autenticación con código y clave **antes de escribir un byte**) y rechaza `ORDEN_DE_CAMPOS_INVALIDO` si un archivo llega antes de `codigo` o `clave`. `subirTemporalDeEnvio` y `confirmarDeEnvio` (casos de uso de Recepción) usan un dueño efímero `token_envio_hash` (ADR-026). En Consulta: `SubsanarUseCase` y `POST /api/v1/publico/seguimiento/subsanacion`.

### Secuencia: subsanar (resumen)

| Paso | Origen → destino | Acción |
|---|---|---|
| 1 | Cliente público → `ConsultaController` | `POST /api/v1/publico/seguimiento/subsanacion`, multipart: `codigo`, `clave`, `declaraciones`, `archivos`, con `Idempotency-Key` |
| 2 | Subida múltiple → `AutenticadorConsulta` | Autentica antes del primer archivo; `401` y `429` idénticos a la consulta; las reservas se devuelven al acertar |
| 3 | `SubsanarUseCase` → `SubsanarExpedienteUseCase` | Delega con el expediente ya autenticado |
| 4 | `SubsanarExpedienteUseCase` → `CompuertaExpediente` | `bloquear(expedienteId)`: sección crítica por expediente |
| 5 | `SubsanarExpedienteUseCase` → dominio | Valida forma, declaraciones y reemplazos; `409` si no hay observación vigente, el expediente está archivado o el reemplazo no es vigente |
| 6 | `SubsanarExpedienteUseCase` → `ArchivosSubsanacion` → repositorio → `RegistroHistorial` | Confirma los archivos, inserta subsanación y documentos y registra los eventos en una transacción; si algo falla, no queda nada |
| 7 | `ConsultaController` → cliente | `201` (o `200` si repite la `Idempotency-Key`) |

### Secuencia: consultar seguimiento (resumen)

| Paso | Origen → destino | Acción |
|---|---|---|
| 1 | Cliente público → `ConsultaController` | `POST /api/v1/publico/seguimiento` con código y clave en el cuerpo |
| 2 | `ConsultaController` → `AutenticadorConsulta` | Reserva un intento por código y por origen (`ContadoresDeIntentos`); si está bloqueado, `429` |
| 3 | `AutenticadorConsulta` → `VerificadorClave` | Verifica la clave (o un hash simulado si el código no existe); si falla, `401` con el mismo mensaje |
| 4 | `AutenticadorConsulta` → `ContadoresDeIntentos` | En un acierto, devuelve la reserva |
| 5 | `ConsultarSeguimientoUseCase` → puertos | Lee hechos de Recepción, Derivación y Respuestas y calcula estado, área y recorrido |
| 6 | `ConsultarSeguimientoUseCase` → `RegistroHistorial` | Registra el evento de la consulta |
| 7 | `ConsultaController` → cliente | Responde `200` con `no-store` |

---

## 4. Patrones y principios que se ven en este nivel

| Elemento del diagrama | Patrón o principio |
|---|---|
| `RecepcionExpedientesAdapter`, `AdministracionAreasAdapter`, `HistorialAdapter` | Patrón **Adapter** |
| `RepositorioDerivaciones` y `PostgresDerivacionRepository` | Patrón **Repository** |
| El caso de uso recibe interfaces, no clases concretas | Principio de **inversión de dependencias** (SOLID) |
| Una clase por responsabilidad (controlador, caso de uso, entidad, repositorio) | Principio de **responsabilidad única** (SOLID) |
| Derivación usa a Recepción, Administración e Historial solo mediante su `index.ts` | Regla del **monolito modular**: comunicación por la API pública del módulo (patrón **Facade**) |

> Detalle completo en `03-diseño-de-software/diseño-interno-de-modulos.md`, `patrones-de-diseño.md` y `principios-de-diseño.md`.

---

## 3.2 Clases de la funcionalidad 007 (módulo `reportes`)

Se describen en tablas; no hay diagrama SVG de estas clases. El detalle por capa y los flujos están en `03-diseño-de-software/diseño-interno-de-modulos.md`, sección 8. `reportes` es una hoja: no importa de ningún otro módulo.

| Clase | Módulo · capa | Tipo | Responsabilidad |
|---|---|---|---|
| `Periodo` | `reportes` · Dominio | Objeto de valor | Día, mes o año con su valor validado (año de 2000 a 2100) y el rango de instantes de la hora de Lima que cubre |
| `Alcance` · `alcanceDe` | `reportes` · Dominio | Tipo y función pura | Qué expedientes cuenta el reporte (todo el sistema o un área); `alcanceDe` lo decide con el rol y el área de la sesión (ADR-021) |
| `Reporte` | `reportes` · Dominio | Objeto de valor | Total, conteo por estado, pendientes, periodo, alcance, fecha de generación y aviso de estado actual |
| `estadoDesdeHechos` · `ConteoPorHechos` | `reportes` · Dominio | Función y tipo | Convierte las combinaciones de hechos (archivado, con respuesta, con derivación) en el estado del reporte; segunda copia deliberada de `calcularEstado` de Consulta (ADR-018) |
| `LecturaDeConteos` | `reportes` · Dominio | Interfaz (puerto) | Cuántos expedientes hay por combinación de hechos para un periodo y un alcance |
| `NombresDeAreas` · `RegistroHistorial` · `GeneradorInformeReporte` | `reportes` · Dominio | Interfaces (puertos) | Nombre de un área, anexar el evento del informe y producir el PDF; los dos primeros los implementa `aplicacion.ts` |
| `ConsultarReporteUseCase` | `reportes` · Aplicación | Caso de uso | Arma el `Reporte` a partir de los conteos |
| `GenerarInformeUseCase` | `reportes` · Aplicación | Caso de uso | Conteos, evento de auditoría y PDF, en ese orden; sin evento no hay PDF (ADR-022) |
| `PostgresLecturaDeConteos` | `reportes` · Infraestructura | Repositorio | Implementa `LecturaDeConteos` con un `SELECT` de solo lectura (excepción a la regla 3, ADR-018) |
| `InformePdf` | `reportes` · Infraestructura | Adaptador | Implementa `GeneradorInformeReporte` con `@cantoo/pdf-lib` |
| `ReportesController` · `InformeController` | `reportes` · Presentación | Controladores | `GET /api/v1/reportes/expedientes` y `GET /api/v1/reportes/expedientes/informe` |
