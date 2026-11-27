# Arquitectura inicial del sistema

## Diagrama de arquitectura

![Arquitectura inicial del Sistema de Gestión Documentaria](../../img/arquitectura-inicial.drawio.svg)

## Descripción

La arquitectura inicial se organiza en tres capas principales:

- **Presentación:** permite la interacción de los usuarios con el sistema mediante una aplicación web y la API REST. La aplicación web tiene dos entradas: el **portal del administrado**, que no requiere cuenta, para presentar trámites y consultar expedientes; y la **bandeja institucional**, que requiere sesión, para el personal de Mesa de Partes, las áreas competentes, Dirección General y el administrador del sistema.
- **Lógica de negocio:** contiene los módulos responsables de las funcionalidades del sistema: recepción, derivación, observaciones, respuestas y consulta, firma, historial, administración, reportes y notificaciones.
- **Datos:** permite almacenar y consultar la información mediante una base de datos y un almacenamiento de archivos para los documentos adjuntos, las respuestas y los documentos firmados.

Además, el módulo de **Firma** se integra con **Firma Perú**, cuyo firmador se ejecuta en la computadora del responsable con su DNIe, y el módulo de **Notificaciones** se integra con el **servicio de correo** para enviar al administrado el cargo, las observaciones y las respuestas.
