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
| `DerivacionController` | Controlador | Presentación | Recibe `POST /api/v1/expedientes/{codigo}/derivaciones` y responde |
| `DerivarExpedienteUseCase` | Caso de uso | Aplicación | Consulta el expediente y el área, crea la derivación, la guarda y la registra en el historial |
| `DerivarExpedienteCommand` | DTO | Aplicación | Datos de entrada del caso de uso |
| `Derivacion` | Entidad | Dominio | Valida RN-01 a RN-04 y controla el estado de la derivación |
| `EstadoDerivacion` | Enumeración | Dominio | PENDIENTE_RECEPCION, RECIBIDA |
| `ResumenExpediente` | DTO | Dominio | Datos del expediente que entrega Recepción (código, estado, archivado) |
| `RepositorioDerivaciones` | Interfaz | Dominio | Contrato para guardar y buscar derivaciones |
| `ConsultaExpedientes` | Interfaz | Dominio | Contrato para obtener el resumen de un expediente |
| `ConsultaAreas` | Interfaz | Dominio | Contrato para verificar si un área existe |
| `RegistroHistorial` | Interfaz | Dominio | Contrato para registrar una actuación |
| `PostgresDerivacionRepository` | Repositorio | Infraestructura | Implementa `RepositorioDerivaciones` con PostgreSQL |
| `RecepcionExpedientesAdapter` | Adaptador | Infraestructura | Implementa `ConsultaExpedientes` con la API pública de Recepción |
| `AdministracionAreasAdapter` | Adaptador | Infraestructura | Implementa `ConsultaAreas` con la API pública de Administración |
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
| 1 | Cliente web → `DerivacionController` | Envía `POST /api/v1/expedientes/{codigo}/derivaciones` con el área de destino y el motivo |
| 2 | `DerivacionController` → `DerivarExpedienteUseCase` | Ejecuta el caso de uso |
| 3 | `DerivarExpedienteUseCase` → `ConsultaExpedientes` | Obtiene el resumen del expediente desde Recepción; si no existe, `404` |
| 4 | `DerivarExpedienteUseCase` → `ConsultaAreas` | Verifica que el área de destino exista |
| 5 | `DerivarExpedienteUseCase` → `Derivacion` | Crea la derivación (RN-01 a RN-04); estado PENDIENTE_RECEPCION |
| 6–7 | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` → PostgreSQL | Guarda la derivación |
| 8 | `DerivarExpedienteUseCase` → `RegistroHistorial` | Registra la actuación EXPEDIENTE_DERIVADO |
| 9 | `DerivacionController` → Cliente web | Responde `201 Created` con el identificador de la derivación |
| 10–11 | Alternativa | Si se incumple una regla, no se guarda nada y se responde `409 Conflict` |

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