# Principios de diseño (SOLID)

## Objetivo

Documentar cómo se aplican los principios SOLID en el backend del Sistema de Gestión Documentaria, organizado con Clean Architecture, para que cada módulo se programe de forma uniforme y las reglas del proceso documentario no dependan de la tecnología.

## Contexto

- **Estilo:** monolito modular con capas internas (Node.js + Express + TypeScript).
- **Enfoque interno:** Clean Architecture (presentación, aplicación, dominio, infraestructura).
- **Módulo de referencia:** Derivación, porque usa la base de datos y la API pública de otros módulos (Recepción, Administración e Historial).

## SOLID en el módulo Derivación

![SOLID en el módulo Derivación](../../img/solid-modulo-derivacion.drawio.svg)

| Principio | Dónde se aplica (capa) | Cómo se cumple en el sistema | Archivos |
|---|---|---|---|
| **S** · Responsabilidad única | Todas las capas | Cada clase tiene una sola tarea: el controlador recibe la petición HTTP, el caso de uso coordina la derivación, la entidad aplica las reglas RN-01 a RN-04 y el repositorio guarda en PostgreSQL | `derivacion.controller.ts`, `derivar-expediente.use-case.ts`, `derivacion.ts`, `postgres-derivacion.repository.ts` |
| **O** · Abierto/cerrado | Infraestructura | Para usar la caché de áreas se agrega `CachedAreasRepository` (Decorator, en Administración) sin modificar el repositorio ni los casos de uso. Del mismo modo, si Recepción cambia su API pública, en Derivación solo cambia `RecepcionExpedientesAdapter` | `cached-areas.repository.ts`, `recepcion-expedientes.adapter.ts` |
| **L** · Sustitución de Liskov | Infraestructura | `PostgresDerivacionRepository` y `RepositorioDerivacionesEnMemoria` (pruebas) cumplen el mismo contrato; el caso de uso funciona igual con cualquiera | `postgres-derivacion.repository.ts`, repositorio en memoria de las pruebas |
| **I** · Segregación de interfaces | Dominio | Cada interfaz tiene solo lo que Derivación necesita: `ConsultaExpedientes` solo obtiene el resumen, `ConsultaAreas` solo verifica si un área existe, `RegistroHistorial` solo registra y `RepositorioDerivaciones` solo guarda y busca derivaciones | `consulta-expedientes.port.ts`, `consulta-areas.port.ts`, `registro-historial.port.ts`, `derivacion.repository.ts` |
| **D** · Inversión de dependencias | Aplicación | El caso de uso recibe interfaces por el constructor y no conoce PostgreSQL ni los otros módulos; las implementaciones se conectan en `derivacion.module.ts` | `derivar-expediente.use-case.ts`, `derivacion.module.ts` |

## Qué pasaría sin SOLID en el sistema

| Situación real | Sin SOLID | Con SOLID |
|---|---|---|
| Recepción cambia cómo guarda los expedientes | Hay que modificar el caso de uso de derivación | Solo se ajusta `RecepcionExpedientesAdapter` |
| Se cambia la integración con Firma Perú | Se modifica el código de Derivación y de Respuestas | Solo se reemplaza el adaptador del módulo Firma |
| Se quiere probar la derivación | Se necesita PostgreSQL y los demás módulos funcionando | Se prueba con implementaciones en memoria |
| Cambia una regla de la derivación (p. ej., RN-03) | Hay que buscarla en controladores y servicios | Está solo en la entidad `Derivacion` |

## Relación con Clean Architecture y los patrones

| Principio | Lo cumple en el proyecto |
|---|---|
| Responsabilidad única | La separación en capas de Clean Architecture |
| Abierto/cerrado y Liskov | Los patrones Adapter y Decorator |
| Segregación de interfaces | Los puertos del dominio (`ConsultaExpedientes`, `ConsultaAreas`, `RegistroHistorial`, `RepositorioDerivaciones`) |
| Inversión de dependencias | El patrón Repository, la inyección de dependencias en `derivacion.module.ts` y la regla de dependencia: las capas externas dependen del dominio |