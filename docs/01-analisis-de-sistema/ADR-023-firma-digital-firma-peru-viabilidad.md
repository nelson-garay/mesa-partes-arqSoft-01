# ADR-023 — Firma digital con Firma Perú y DNIe: análisis de viabilidad y alcance

- **Estado:** [DECISIÓN] (2026-12-13, aprobada por el responsable del proyecto): **en esta entrega no se implementa firma digital ni constancia QR + hash; el sistema se mantiene sin firma y lo declara en sus documentos.** El análisis y las alternativas quedan como línea futura, con la decisión del mecanismo diferida (ver 4.1).- **Fecha:** 2026-12-13
- **Alcance de este documento:** análisis de viabilidad. **No hay integración implementada ni verificada.** Ninguna firma se ha ejecutado contra Firma Perú; todo lo que sigue se apoya en documentación oficial, no en pruebas propias.

## 1. Contexto

- [CONFIRMADO] La institución no dispone hoy de un mecanismo propio de firma digital.
- [CONFIRMADO] Decisión del proyecto: investigar Firma Perú; la modalidad prevista es que el responsable firme **desde su propia computadora con su DNI electrónico (DNIe)**, no una firma automática desde el servidor institucional.
- [CONFIRMADO] La derivación interna «puede requerir firma digital del responsable» (prompt maestro, §3.5). Hoy el sistema deriva sin firma digital, y el informe PDF de reportes (007) declara expresamente que **no** es un documento firmado digitalmente.
- [PENDIENTE] Qué documentos exactos deben firmarse (comunicación de derivación, respuesta del área, otros) y quién firma: no está definido en los documentos institucionales analizados.

## 2. Distinciones necesarias

| Concepto | Qué es | Relación con este sistema |
|---|---|---|
| Autenticación | Probar quién entra (usuario y contraseña del sistema) | Ya existe (001). **No es firma.** |
| Firma electrónica simple / avanzada | Modalidades de firma electrónica que la normativa admite | No equivalen automáticamente a firma digital |
| Firma digital (firma electrónica cualificada) | Firma con criptografía asimétrica y certificado emitido por una entidad de certificación acreditada, dentro de la IOFE | Es la que ofrece Firma Perú con DNIe |

[CONFIRMADO] Marco: Ley 27269 (Ley de Firmas y Certificados Digitales), su Reglamento (D.S. 052-2008-PCM) y, para entidades públicas, la Directiva 002-2024-PCM/SGTD y la Guía para el uso e integración de la Plataforma Nacional de Firma Digital (Res. 002-2022-PCM/SGTD). [PENDIENTE] Validación jurídica por el docente o asesor legal: este ADR no es dictamen legal.

## 3. Hallazgos (con fuente)

1. [CONFIRMADO] La Plataforma Firma Perú fue acreditada por INDECOPI (Res. 277-2023/DGI-INDECOPI, nivel de seguridad medio).
2. [CONFIRMADO] Para entidades públicas ofrece tres servicios: **Firmador** (componente que se integra a aplicaciones web y de PC), **Validador** (servicio web para validación desatendida) y **Agente** (firma automatizada vía API REST, desplegado en la infraestructura de la entidad).
3. [CONFIRMADO] Formatos PAdES, XAdES y CAdES, con niveles B, T y LTA.
4. [CONFIRMADO] Las credenciales las genera la Secretaría de Gobierno y Transformación Digital de la PCM. Las solicita el responsable de la oficina de tecnologías de la entidad pública (o quien haga sus veces) por correo institucional, con: RUC, nombre, siglas y dirección de la entidad; datos del contacto técnico; nombre del sistema; y URL(s) de producción y/o pruebas y desarrollo. Se entregan solo al correo institucional del contacto técnico. **La página oficial no indica tiempo de atención ni costo.**
5. [CONFIRMADO] Integración del Firmador Web (documento de integración v3.0.0):
   - El **navegador** carga `firmaperu.min.js` y llama a `startSignature(port, param)`.
   - El **servidor de la entidad** obtiene un token JWT (POST a `token_url` con `client_id` y `client_secret`), expone un endpoint (`param_url`) que devuelve los parámetros de firma, sirve el documento (`documentToSign`) y recibe el firmado (`uploadDocumentSigned`, campo `signed_file`).
   - El **usuario** instala un firmador local que escucha en `http://localhost:<puerto>/firmaperu/sign`.
   - Parámetros relevantes: `signatureFormat`, `signatureLevel`, `visiblePosition`, `signatureReason`, `imageToStamp` (solo PNG), `stampPage`, `positionx`, `positiony`; callbacks obligatorios `signatureInit`, `signatureOk`, `signatureCancel`; requiere jQuery 3.6.0.
6. [CONFIRMADO] Compatibilidad: Windows 10 o superior con .NET Framework 4.8 y plugin ClickOnce (el documento recomienda Microsoft Edge porque Chrome descontinuó la mayoría de las extensiones ClickOnce); Ubuntu 20.04+ solo con DNIe y Firefox; macOS Big Sur+ solo con DNIe.
7. [CONFIRMADO] Requisitos del lado del firmante: DNIe (versión 2.0 o 3.0) con certificados digitales instalados y un lector de tarjetas inteligentes (smartcard). Requiere internet para verificar revocación y TSL; antivirus y firewall no deben bloquear el puerto local.
8. [PENDIENTE] El documento de integración **no define** códigos de error, requisitos explícitos de HTTPS o CORS, ni cómo el servidor valida el token ni el formato de la respuesta de `signatureOk()`. Habría que probarlo con credenciales reales.
9. [PENDIENTE] Vigencia de los certificados del DNIe y comportamiento del PIN tras intentos fallidos: solo aparecen en fuentes no oficiales; confirmar con RENIEC.

## 4. Alternativas evaluadas

| Alt. | Descripción | Ventajas | Desventajas | Estado |
|---|---|---|---|---|
| A | **Firmador Web** integrado: el responsable firma en el navegador con su DNIe | Coincide con la decisión del proyecto; el sistema controla el documento y recibe el firmado; auditoría integrada | Exige credenciales de la PCM (externo, plazo desconocido), firmador local en cada PC, Windows+Edge recomendado, internet; imposible de probar sin credenciales y DNIe reales | [PROPUESTA] como diseño objetivo |
| B | **Firma externa y carga:** el responsable firma con el Firmador de documentos de Firma Perú o ReFirma PDF y sube el PDF firmado | Sin credenciales; usa herramientas gratuitas | El sistema no controla el momento de la firma; hay que verificar el archivo subido | [PROPUESTA] como alternativa mínima |
| C | **Agente automatizado** (firma desatendida en servidor) | Sin intervención del responsable | Contradice la decisión del proyecto (firma desde la PC del responsable) y exige certificado de agente automatizado | Descartada por la decisión vigente |
| D | **No firmar** (estado actual) | Ningún riesgo nuevo | No cumple «puede requerir firma digital» cuando se exija | Estado vigente |
| E | Firma propia con certificado propio | Sin dependencia externa | Un certificado no emitido por una entidad de certificación acreditada no daría firma digital dentro de la IOFE | Descartada |
| F | **Certificado comercial de pago** de un proveedor acreditado ante INDECOPI, preferentemente con firma remota | No depende de credenciales de la PCM; sin lector si es firma remota | Costo por firmante; requiere integración propia del proveedor (no evaluada); no está confirmado que el Firmador Web de Firma Perú acepte certificados de terceros | [PENDIENTE] opción de respaldo |
| G | **Constancia verificable:** QR + SHA-256, sin firma digital acreditada | Sin dependencias externas; da integridad del documento | No da identidad ni no repudio; no es firma digital; añade una superficie pública de verificación | [PROPUESTA] futura, no incluida en esta entrega |

### 4.1 Opción de pago (F), constancia (G) y criterios de decisión diferida

**Costos publicados** (consultados el 2026-12-13; cambian y no incluyen la integración):
- Certificado de persona natural con DNI, Llama.pe: S/79 (1 año), S/119 (2 años), S/149 (3 años), con IGV.
- Certificado para firmar PDF vinculado a una organización, Llama.pe: S/177 (1 año), S/300 (2 años), S/425 (3 años), con IGV.
- certificados.pe, persona natural: S/75, S/145 y S/269 (1, 2 y 3 años), sin IGV.
- Renovación de certificados vencidos del DNIe en RENIEC: S/6.60.
- No se encontró un precio confiable por firma ni por API. [PENDIENTE] cotizar con el proveedor si se opta por F.
- El número de firmantes es desconocido [PENDIENTE]; el costo total es (firmantes × certificado) más la integración.

**Seguridad por tipo de certificado:**

| Tipo | Seguridad | Observación |
|---|---|---|
| DNIe | La clave queda en el chip, con PIN | Requiere lector en cada PC |
| Firma remota comercial | La clave queda en un HSM del proveedor | Depende de la disponibilidad del proveedor; la integración no se ha evaluado |
| Archivo `.pfx` o `.p12` | La clave está en un archivo copiable | No recomendado; guardarlo en el servidor equivale a firma automática y contradice la decisión de firma desde la PC del responsable |

**Constancia verificable (G), diseño para el futuro:** el QR lleva solo un identificador aleatorio inadivinable; se genera el PDF final con ese QR y se calcula el SHA-256 de sus bytes finales; el servidor guarda la huella, la fecha y el usuario, y la incluye en un evento del historial (ya encadenado); una página pública de verificación responde solo si el documento existe y su huella, con límite de intentos y sin datos del expediente. Leyenda obligatoria: «constancia verificable, no es firma digital». [PENDIENTE] Si una constancia así cuenta jurídicamente como alguna modalidad de firma electrónica: lo valida el docente o asesor legal.

**Criterios para cuando se retome (decisión diferida):**

| Si la institución… | Entonces |
|---|---|
| Es entidad pública, tiene responsable de TI y obtiene las credenciales de la PCM | Firma Perú (decisión del proyecto) |
| No es elegible o las credenciales no llegan | Opción de pago con firma remota (F) |
| No puede gastar ni esperar | Solo constancia QR + hash (G) hasta que haya presupuesto |
| Quiere firmar sin integración | Firma externa y carga del PDF (B) |

## 5. Propuesta

1. [PROPUESTA] **Viabilidad técnica: viable en principio con la alternativa A**, condicionada a: (a) credenciales de la PCM, (b) equipos de los firmantes con DNIe vigente y lector, (c) navegador y sistema compatibles, (d) pruebas reales que hoy no se han hecho. **No se declara garantizada.**
2. [DECISIÓN] **No implementar la firma ni la constancia QR + hash en esta entrega.** Razón: depende de credenciales externas y de dispositivos físicos que no podemos obtener ni probar antes del martes 15; implementarla sin poder verificarla violaría la regla del proyecto de no declarar verificado lo no ejecutado.
3. [PROPUESTA] Para la defensa: presentar este análisis como diseño objetivo y como línea de trabajo futuro, y mantener el aviso «no firmado digitalmente» donde corresponda.
4. [PROPUESTA] Diseño objetivo si se aprueba la implementación (sin código ni migración hoy):
   1. El responsable (rol autorizado) pide firmar un documento de su expediente.
   2. El servidor registra el evento de auditoría de la solicitud **antes** de ofrecer el documento (mismo patrón que `CARGO_REIMPRESO` y el informe de 007).
   3. El servidor obtiene el token con `client_id` y `client_secret` guardados solo en el servidor, nunca en el navegador.
   4. El navegador invoca el firmador local; este lee el documento del servidor y devuelve el firmado a `uploadDocumentSigned`.
   5. El servidor autentica la subida con la sesión, la vincula a la solicitud y **verifica** que el PDF recibido corresponde al ofrecido (el contenido original no cambia; solo se agrega la firma).
   6. Se guarda el PDF firmado, su huella SHA-256 y quién firmó; se registra el evento `…FIRMADO` en el historial.
   7. Opcional: validar con el servicio Validador, que requiere sus propias credenciales.
5. [PROPUESTA] Aislamiento: la firma se resolvería como un puerto declarado por el consumidor y un adaptador de infraestructura, según ADR-015, sin importar entre módulos.

## 6. Riesgos

| Riesgo | Efecto | Mitigación |
|---|---|---|
| Credenciales de la PCM sin plazo conocido | Bloquea la integración real | Solicitar pronto vía el responsable de TI de la institución; mientras tanto, alternativa B |
| Elegibilidad de la institución como «entidad pública» y existencia de un responsable de TI | Sin esto no hay solicitud | [PENDIENTE] confirmar con la institución |
| Dependencia de ClickOnce y Windows/Edge | Fallos en equipos no estándar | Documentar requisitos; piloto en equipos reales |
| Falta de documentación de errores | Depuración lenta | Registrar los registros del firmador local (`FirmadorClienteWeb.log`) |
| Confundir firma con autenticación | Falsa expectativa legal | Mantener las leyendas de «no firmado» y esta distinción en la defensa |
| `client_secret` expuesto | Uso indebido de la credencial | Solo en el servidor; fuera del repositorio |

## 7. Preguntas pendientes

1. ¿Qué documentos se firmarían y quién los firma? (derivación, respuestas, otros)
2. ¿La institución es «entidad pública» a efectos de la plataforma y quién es su responsable de TI?
3. ¿Los firmantes ya tienen DNIe con certificados vigentes y lector?
4. ¿Qué sistemas operativos y navegadores usan?
5. Validación jurídica del alcance (docente o asesor).

## 8. Consecuencias de la propuesta

- No hay cambios de código ni de base de datos ahora.
- El sistema sigue declarando que sus informes no están firmados digitalmente.
- La extensión futura queda acotada y alineada con los patrones existentes (auditoría previa, puertos, evidencia).

## 9. Fuentes

- https://www.gob.pe/22271 (Plataforma Nacional de Firma Digital – Firma Perú)
- https://www.gob.pe/22272 (Generar firma digital)
- https://www.gob.pe/22273 (Solicitar acceso al firmador para entidades públicas)
- https://www.gob.pe/22274-solicitar-acceso-al-validador-de-firmas-digitales-firma-peru-para-entidades-publicas
- https://www.gob.pe/22275 (Firmador agente automatizado)
- https://resources.firmaperu.gob.pe/documentos/firmador-componente-web.pdf (documento de integración, v3.0.0)
- https://www.gob.pe/99760-solicitar-certificacion-digital-descargar-certificados-digitales (requisitos DNIe y lector)
- https://www.gob.pe/institucion/pcm/normas-legales/292462-052-2008- (D.S. 052-2008-PCM)
- https://www.congreso.gob.pe/Docs/DGP/DIDP/files/rt_175_firma_digital_legislacion_nacional.pdf (legislación nacional, 2025)
- https://llama.pe/precios (precios de certificados, proveedor acreditado ante INDECOPI)
- https://certificados.pe/persona-natural.html (precios de certificado de persona natural)
- https://www.gob.pe/100089-solicitar-certificacion-digital-renovar-certificados-digitales (renovación de certificados del DNIe)
