# Restricciones

Identificar las restricciones que condicionan las decisiones de diseño y arquitectura del sistema.

| ID | Restricción | Descripción | Fuente |
|---|---|---|---|
| RC01 | **Aplicación web** | El sistema debe usarse desde el navegador, sin instalar software, salvo el firmador de Firma Perú en las computadoras de los firmantes. |
| RC02 | **Servidor propio del instituto** | El sistema, su base de datos y los documentos se despliegan en el servidor propio del instituto, administrado por su encargado de TI. |
| RC03 | **Firma con Firma Perú y DNIe** | La firma digital la realiza el responsable desde su computadora con Windows, con su DNIe y el firmador de Firma Perú. El servidor no firma documentos. | Prompt maestro §3.7; respuestas del 19-11 |
| RC04 | **Sin pasarela de pago** | El sistema no procesa pagos ni se integra con pasarelas de pago. Los derechos de trámite se pagan en Caja o en el banco, y el administrado adjunta el voucher digital como un requisito más; su verificación la realiza el personal. |
| RC05 | **Notificación por correo** | El sistema debe integrarse con un servicio externo de correo electrónico para enviar al administrado el cargo, las observaciones y las respuestas al correo que consigna al presentar su trámite. |
| RC06 | **Marco normativo** | El sistema debe cumplir el TUO de la Ley 27444 (no rechazar documentos, entregar un cargo de recepción y computar los plazos en días hábiles), la Ley 29733 (proteger los datos personales) y la Ley 27269 (validez de la firma digital con certificado oficial). |