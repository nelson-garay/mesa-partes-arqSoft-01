# Enfoque arquitectónico

Se utiliza el enfoque **Clean Architecture** para separar las reglas del proceso documentario de los detalles tecnológicos, dentro de cada módulo del monolito.

| Elemento | Descripción aplicada al Sistema de Gestión Documentaria |
|---|---|
| **Patrón / enfoque arquitectónico** | Clean Architecture (Arquitectura Limpia). |
| **Objetivo** | Separar responsabilidades y controlar las dependencias hacia el dominio. |
| **¿Qué problema resuelve?** | Evita que las reglas del expediente (registro, derivación, observación, subsanación y respuesta) dependan de Express, PostgreSQL, Firma Perú o del servicio de correo. |
| **Capas definidas** | Presentación, Aplicación, Dominio e Infraestructura. |
| **Beneficios** | • Las reglas del negocio se prueban con pruebas unitarias, sin base de datos.<br>• Firma Perú, el correo o la base de datos se pueden reemplazar sin modificar las reglas del negocio.<br>• Mejora la organización y la mantenibilidad del código (DA05). |
| **Decisión** | ADR-002 (y ADR-005 para las integraciones mediante contratos y adaptadores). |

## Estructura de carpetas de un módulo

```
src/
├── main.ts                    junta los módulos y arranca el servidor
└── modules/derivacion/
    ├── domain/                entidades, reglas y contratos (interfaces)
    ├── application/           casos de uso
    ├── infrastructure/        adaptadores (PostgreSQL y API pública de otros módulos)
    ├── presentation/          rutas, controladores y esquemas de validación
    ├── derivacion.module.ts   raíz de composición: crea los adaptadores y los inyecta
    └── index.ts               API pública: lo único que otros módulos pueden importar
```

Todos los módulos siguen la misma estructura. El diagrama usa el módulo **Derivación** como ejemplo. El frontend en React no forma parte de estas capas: es un cliente aparte que consume la API REST.

![Enfoque arquitectónico: Clean Architecture del módulo Derivación](../../img/enfoque-arquitectonico.drawio.svg)