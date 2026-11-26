# Drivers arquitectónicos

Los drivers arquitectónicos identificados para el sistema son los siguientes:

| ID | Driver arquitectónico | Origen | ¿Por qué influye en la arquitectura? |
|---|---|---|---|
| DA01 | El sistema debe registrar cada actuación sobre un expediente en un historial que no pueda alterarse. | AC03 – Trazabilidad e integridad; RC06 – Marco normativo | Influye en el modelo de datos y en la forma de almacenar el historial. |
| DA02 | El sistema debe desplegarse en un único servidor propio del instituto. | RC02 – Servidor propio del instituto | Influye en el estilo arquitectónico y en la estrategia de despliegue. |
| DA03 | El sistema debe recibir trámites en línea las 24 horas. | AC02 – Disponibilidad | Influye en el despliegue, la recuperación ante fallas y el monitoreo. |
| DA04 | El sistema debe proteger los expedientes y los datos personales, y permitir que el ciudadano consulte sin cuenta solo su propio expediente. | AC04 – Seguridad; RC06 – Marco normativo | Influye en la autenticación, la autorización por rol y área y el mecanismo de consulta ciudadana. |
| DA05 | El sistema debe permitir agregar áreas y tipos de trámite sin afectar otras funcionalidades. | AC07 – Mantenibilidad | Influye en la modularidad, la separación de responsabilidades y la configuración del sistema. |
| DA06 | El sistema debe permitir firmar digitalmente con el DNIe desde la computadora del responsable. | RC03 – Firma con Firma Perú y DNIe | Influye en la integración con componentes externos y en el diseño del módulo de firma. |
| DA07 | El sistema debe recibir trámites por el canal virtual y el presencial, generando el mismo tipo de expediente. | RF01, RF05 – Recepción de trámites | Influye en el modelo del expediente y en la organización del backend. |
| DA08 | El sistema debe derivar expedientes entre áreas y registrar la confirmación de recepción de cada área. | RF12–RF16 – Derivación | Influye en el modelo de estados del expediente y en la organización por áreas. |
| DA09 | El sistema debe soportar la temporada alta de trámites y el crecimiento de expedientes durante varios años. | AC06 – Escalabilidad | Influye en el uso de caché y CDN, y en el diseño de la base de datos. |
| DA10 | El sistema debe mantener tiempos de respuesta adecuados al registrar y consultar trámites. | AC01 – Rendimiento | Influye en el procesamiento, las consultas y el almacenamiento. |
| DA11 | El sistema debe enviar notificaciones al correo del administrado mediante un servicio externo. | RC05 – Notificación por correo | Influye en la comunicación con servicios externos y en el procesamiento en segundo plano. |
| DA12 | El sistema debe ser accesible desde el navegador, sin instalar software. | RC01 – Aplicación web | Influye en el tipo de cliente y en la tecnología del frontend. |