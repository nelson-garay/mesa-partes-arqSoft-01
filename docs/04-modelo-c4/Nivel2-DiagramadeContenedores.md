# Nivel 2 · Diagrama de contenedores

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes  
> **Modelo:** C4 · Nivel 2 de 4 · **Versión:** 1.0

---

## 1. Objetivo

Abrir la caja «Sistema de Gestión Documentaria» del nivel 1 y mostrar los **contenedores** que la forman: las aplicaciones y almacenes de datos que se ejecutan por separado, la tecnología de cada uno y cómo se comunican.

| Aspecto | Descripción |
|---|---|
| Pregunta que responde | ¿De qué piezas ejecutables se compone el sistema y con qué tecnología? |
| Audiencia | Arquitectos, desarrolladores, área de TI |
| Qué es un contenedor | Algo que se ejecuta o almacena datos de forma independiente: una aplicación web, una API, una base de datos (no es lo mismo que un contenedor Docker) |
| Nivel anterior | `Nivel1-DiagramadeContextodelSistema.md` |
| Siguiente nivel | `Nivel3-Diagrama-de-Componentes.md` |

---

## 2. Diagrama

![Diagrama de contenedores del Sistema de Gestión Documentaria](../../img/nivel2-contenedores.drawio.svg)

---

## 3. Contenedores

| Contenedor | Tecnología | Responsabilidad | Datos que maneja |
|---|---|---|---|
| **Aplicación web** | SPA · React + Vite + TypeScript | Portal del administrado (sin cuenta) y bandeja institucional (con sesión). Se ejecuta en el navegador | Ninguno persistente; solo el estado de la pantalla |
| **Servidor web** | Caddy | Único punto de entrada desde internet: HTTPS automático, entrega los archivos del frontend y reenvía `/api` al backend | Certificados HTTPS |
| **API Backend** | Node.js + Express + TypeScript | Expone la API REST, aplica las reglas del proceso documentario e integra los sistemas externos. Es un **monolito modular**: un solo proceso con 9 módulos internos y el worker de pg-boss (notificaciones y verificación diaria de integridad del historial) | Ninguno propio; usa la base de datos, la caché y el almacenamiento de archivos |
| **Base de datos** | PostgreSQL | Almacena de forma permanente la información del sistema y las colas de pg-boss (notificaciones y tareas programadas) | Expedientes, derivaciones, observaciones, respuestas, historial, usuarios y cola de correos |
| **Caché** | Redis | Guarda en memoria los catálogos más consultados para responder más rápido | Copia temporal de áreas y tipos de trámite |
| **Almacenamiento de archivos** | Volumen del servidor | Guarda los documentos fuera de la base de datos; nunca se sobrescriben (ADR-012) | Documentos adjuntos, respuestas y documentos firmados, con su hash, en `documentos/` (solo lectura); adjuntos aún no confirmados en `temporal/` (se limpian solos); y el ancla del historial (huella de cada evento). Todo se respalda junto con la base de datos |

---

## 4. Relaciones

| Origen | Destino | Descripción | Protocolo |
|---|---|---|---|
| Personas | Aplicación web | Usan la aplicación desde el navegador | HTTPS |
| Servidor web | Aplicación web | Entrega los archivos del frontend | HTTPS |
| Aplicación web | Servidor web | Llama a la API | HTTPS/JSON |
| Servidor web | API Backend | Reenvía las peticiones `/api` | HTTP (red interna) |
| API Backend | Base de datos | Lee y escribe información | SQL sobre TCP |
| API Backend | Caché | Lee y escribe los catálogos en memoria | TCP |
| API Backend | Almacenamiento de archivos | Guarda y lee documentos | E/S de archivos |
| API Backend | Firma Perú | Envía los parámetros y recibe el documento firmado | HTTPS |
| API Backend (worker) | Servicio de correo | Envía los correos al administrado | SMTP |

---

## 5. Decisiones arquitectónicas reflejadas

| Decisión | Alternativa descartada | Motivo |
|---|---|---|
| Un único contenedor de backend (monolito modular) — ADR-001 | Microservicios | Equipo pequeño y un solo servidor; los módulos permiten separar servicios en el futuro si es necesario |
| Frontend separado del backend (SPA + API REST) — ADR-008 | Páginas generadas en el servidor | El frontend y el backend evolucionan y se prueban de forma independiente |
| PostgreSQL como base de datos — ADR-008 | Base de datos NoSQL | Los expedientes y el historial necesitan transacciones, integridad y reportes |
| Documentos fuera de la base de datos — ADR-003 | Guardar los archivos dentro de PostgreSQL | La base de datos se mantiene liviana y cada archivo se verifica con su hash |
| Redis como caché de catálogos — ADR-006 | Consultar siempre la base de datos | Las áreas y tipos de trámite se consultan en casi todas las pantallas |
| Cola de correos con pg-boss | Enviar el correo dentro de la petición | Si el correo falla, el trámite no se detiene y el envío se reintenta |
| Caddy como único punto de entrada | Exponer Node.js directamente | HTTPS automático y la API queda en la red interna |
| Todo en el servidor del instituto con Docker Compose — ADR-007 | Nube (por ejemplo, Vercel) | RC02: servidor propio del instituto |

---

## 6. Seguridad entre contenedores

| Comunicación | Medida |
|---|---|
| Navegador → Servidor web | Tráfico cifrado con HTTPS (certificado automático de Caddy) |
| Aplicación web → API | Autenticación del personal en cada petición y autorización por rol y área (ADR-004); el administrado consulta con el número de expediente y la clave de consulta. Para presentar sin cuenta, verifica su correo con un código de un solo uso y usa un token de envío, con límites por IP y por correo (ADR-014) |
| Servidor web → API, API → Base de datos y caché | Solo dentro de la red interna de Docker; credenciales en variables de entorno |
| API → Almacenamiento de archivos | Los archivos solo se sirven a través de la API, después de verificar el permiso |
| API → Sistemas externos | Credenciales de Firma Perú y del correo guardadas solo en el servidor |

> **Servidor de correo de pruebas (ADR-013)**: en desarrollo y en la CI, el backend envía el
> correo a Mailpit, que guarda los mensajes sin entregarlos. Mailpit está solo en
> `docker-compose.pruebas.yml` y en las pruebas con Testcontainers; **no** es un contenedor del
> despliegue de producción, que sigue teniendo los cinco contenedores de esta tabla.

> **Funcionalidad 004 (observación y subsanación): sin cambios en este nivel.** No agrega contenedores, tecnologías ni dependencias: el módulo `observaciones` corre dentro del contenedor API Backend, guarda sus tres tablas en PostgreSQL (migración 013) y sus archivos en el mismo volumen de Recepción. Solo cambia la configuración de Caddy: un límite de cuerpo propio para `/api/v1/publico/seguimiento/subsanacion` (`SUBSANACION_MAXIMO_CUERPO`, 32 MiB por defecto).

### Pendientes por definir

| Tema | Detalle |
|---|---|
| Worker de notificaciones | **Resuelto** en el plan de `specs/001-base-administracion`: los consumidores de pg-boss (notificaciones y verificación de integridad del historial) corren dentro del proceso de la API Backend |
| Especificaciones del servidor | CPU, memoria y disco disponibles para los contenedores |