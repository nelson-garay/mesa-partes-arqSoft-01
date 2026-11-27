# Estilo arquitectónico

Se utiliza el estilo arquitectónico: **monolito modular con capas internas**.

El sistema se construye como una sola aplicación desplegable, organizada en módulos independientes por funcionalidad del proceso documentario. Cada módulo atraviesa tres capas: presentación, lógica de negocio y datos.

| Elemento | Descripción |
|---|---|
| **Estilo** | Monolito modular con capas internas. |
| **¿Por qué?** | El sistema se despliega en un único servidor propio del instituto (DA02), lo opera el personal del instituto y cada módulo puede modificarse sin afectar a los demás (DA05). |
| **Módulos** | Recepción, Derivación, Observaciones, Respuestas y Consulta, Historial, Administración, Reportes, Firma y Notificaciones. |
| **Capas de cada módulo** | **Presentación:** rutas y controlador. **Lógica de negocio:** servicio. **Datos:** repositorio. |
| **Elementos transversales** | Middlewares de autenticación, autorización por rol y área, validación de entrada, manejo de errores y registro de logs; acceso a datos compartido. |
| **Reglas** | Cada capa solo invoca a la capa inmediatamente inferior; un módulo no accede al repositorio ni a las tablas de otro; los módulos se comunican a través de su servicio; todos registran sus actuaciones en el módulo Historial. |
| **Tecnologías** | Node.js con Express y TypeScript (backend), React (frontend), PostgreSQL, Redis, Caddy y Docker (ver ADR-008). |
| **Alternativas descartadas** | **Monolito en capas:** organiza todo el código por capas técnicas y mezcla las funcionalidades. **Microservicios:** requieren varios servidores y un equipo de operaciones. **Serverless:** depende de un proveedor en la nube. |
| **Decisión** | ADR-001. |

![Estilo arquitectónico: monolito modular con capas internas](../../img/estilo-arquitectonico.drawio.svg)