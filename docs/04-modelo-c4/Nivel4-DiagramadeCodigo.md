# Nivel 4 · Diagrama de código

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes · **Módulo detallado:** Derivación  
> **Modelo:** C4 · Nivel 4 de 4 · **Notación:** UML  
> **Versión:** 1.0 · diseño previo a la implementación; se actualiza al implementar el módulo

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

## 4. Patrones y principios que se ven en este nivel

| Elemento del diagrama | Patrón o principio |
|---|---|
| `RecepcionExpedientesAdapter`, `AdministracionAreasAdapter`, `HistorialAdapter` | Patrón **Adapter** |
| `RepositorioDerivaciones` y `PostgresDerivacionRepository` | Patrón **Repository** |
| El caso de uso recibe interfaces, no clases concretas | Principio de **inversión de dependencias** (SOLID) |
| Una clase por responsabilidad (controlador, caso de uso, entidad, repositorio) | Principio de **responsabilidad única** (SOLID) |
| Derivación usa a Recepción, Administración e Historial solo mediante su `index.ts` | Regla del **monolito modular**: comunicación por la API pública del módulo (patrón **Facade**) |

> Detalle completo en `03-diseño-de-software/diseño-interno-de-modulos.md`, `patrones-de-diseño.md` y `principios-de-diseño.md`.