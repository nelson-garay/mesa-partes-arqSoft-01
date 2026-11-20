# 00 – Visión y objetivos

**Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes
**Institución:** IES Público "Manuel Antonio Hierro Pozo" (Ayacucho, Perú)
**Versión:** 0.1 (borrador para validación) · **Fecha:** 2026-11-20

> Convención de etiquetas: **[CONFIRMADO]** respaldado por documento o entrevista · **[DECISIÓN]** aprobado expresamente · **[PROPUESTA]** pendiente de aprobación · **[SUPUESTO]** hipótesis provisional · **[PENDIENTE]** por investigar o confirmar.
>
> Fuentes abreviadas: **PEI** (Proyecto Educativo Institucional 2025–2031), **MPA** (Manual de Procesos Académicos), **MPP** (Manual de Perfil de Puestos), **E1/E2/E3** (entrevistas a Mesa de Partes, Secretaría Académica y Director), **R-19-11** (respuestas del responsable del proyecto del 19-11-2026), **DIAG** (`docs/diagnostico.md`).

---

## 1. Contexto

La Mesa de Partes recibe y distribuye la documentación externa que ingresa al instituto para la atención de trámites académicos y administrativos. Es el puesto 3.1.11 del Área de Administración, con dependencia jerárquica lineal de Dirección General (MPP 3.1.11, pág. 26). **[CONFIRMADO]**

Por ella pasan unos 30 procedimientos académicos definidos en el MPA, como constancias, certificados, matrícula, convalidaciones, grados y títulos, además de documentos externos (por ejemplo, de la DREA) e internos. **[CONFIRMADO]** (MPA, apartado IV; E1)

## 2. Problema

| # | Problema | Evidencia | Estado |
|---|---|---|---|
| P-01 | El registro se hace a mano, en cuadernos por año; los de años anteriores se guardan en almacén. | E1; E2 | [CONFIRMADO] |
| P-02 | Una vez entregado el documento a Dirección o a un área, se pierde la trazabilidad: no se sabe en qué área está ni en qué estado. | E1; MPP 3.1.11, función 6 (informar la etapa, que hoy no se puede cumplir) | [CONFIRMADO] |
| P-03 | Hay documentos que no llegan, llegan tarde o se traspapelan. Se detecta cuando el usuario reclama. | E1 (1–2 casos); E2 (frecuente) | [CONFIRMADO] |
| P-04 | El administrado tiene que ir de área en área para averiguar el estado de su trámite. | E1; E2 | [CONFIRMADO] |
| P-05 | Solo se atiende de forma presencial, de 8:00 a 16:00. Los estudiantes que viven lejos o hacen prácticas (por ejemplo, en minas) deben viajar horas para dejar un documento. | E3 | [CONFIRMADO] |
| P-06 | El mismo documento se registra varias veces, en los cuadernos de Mesa de Partes, de Secretaría Académica y de Dirección. | E2; MPP 3.1.7 | [CONFIRMADO] |
| P-07 | El sistema anterior, SISGEDO, se abandonó: era lento (1–2 min por registro, hasta 5), dependía de internet y no permitía derivar internamente. | E1; R-19-11 (dado de baja) | [CONFIRMADO] |

## 3. Visión

> Que todo expediente presentado al instituto, en forma presencial o virtual, tenga **un único registro digital desde su ingreso hasta su archivo**, de modo que el administrado y el personal sepan en todo momento **dónde está, en qué estado se encuentra y quién actuó sobre él**, sin que registrar un documento tome más tiempo que hoy.

## 4. Objetivos de negocio

| ID | Objetivo | Problema que atiende | Indicador propuesto | Estado |
|---|---|---|---|---|
| OB-01 | Dar trazabilidad completa a cada expediente, desde el ingreso hasta el archivo. | P-02, P-03 | 100 % de los expedientes con historial completo de actuaciones | Objetivo [CONFIRMADO]; indicador [PROPUESTA] |
| OB-02 | Permitir la presentación de trámites a distancia, a cualquier hora, además de la presencial. | P-05 | Porcentaje de trámites presentados en forma virtual | Objetivo [DECISIÓN] (canal oficial, R-19-11); indicador [PROPUESTA] |
| OB-03 | Eliminar la pérdida de documentos entre áreas. | P-03, P-06 | 0 documentos derivados sin constancia de recepción del área | Objetivo [CONFIRMADO]; indicador [PROPUESTA] |
| OB-04 | Que el administrado conozca el estado de su trámite sin acudir en persona. | P-04 | Reducción de las consultas presenciales de estado (sin línea base todavía) | Objetivo [CONFIRMADO]; indicador [PENDIENTE] de línea base |
| OB-05 | Cumplir el marco legal y dar valor probatorio a la recepción. | P-01 | 100 % de los ingresos con cargo de recepción con fecha y hora del servidor | [CONFIRMADO] (constitución, principio V) |
| OB-06 | Que el sistema sea adoptado: no ser más lento ni más complicado que el cuaderno. | P-07 | Tiempo de registro presencial (meta en `04-atributos-de-calidad.md`) | Objetivo [CONFIRMADO]; meta [PROPUESTA] |

## 5. Alcance

**[DECISIÓN]** (aprobado por el Director, R-19-11): el sistema gestiona **expedientes y su recorrido**, como una mesa de partes. Es el **canal oficial** de recepción del instituto.

| Incluido | Excluido |
|---|---|
| Recepción virtual y presencial, con digitalización | Generación de constancias, certificados, grados y títulos (los emite Secretaría Académica con sistemas del Minedu) |
| Registro, código único y cargo de recepción | Matrícula, registro de notas, admisión, convalidación (las **solicitudes** sobre estos temas sí ingresan como expedientes) |
| Derivación por tipo de trámite y constancia de recepción por el área | Pagos en línea (el pago se acredita con un voucher digital adjunto) |
| Observación por el área competente y subsanación | Digitalización del registro académico anterior a 2019 |
| Respuesta de las áreas y consulta protegida del administrado | Integración con SISGEDO (dado de baja), REGISTRA o TITULA |
| Firma digital con Firma Perú y DNIe (sujeta a viabilidad) | Integración con la mesa virtual de la DREA o Mesa Digital Perú [PENDIENTE: revisar la norma] |
| Historial, auditoría, reportes por día, mes y año, archivo | |

## 6. Decisiones abiertas que afectan la visión

| ID | Decisión | Quién decide | Referencia |
|---|---|---|---|
| D-01 | Regla de fecha de presentación: opción (c) propuesta según la Ley 27444 y criterios de Indecopi | Director | DIAG 11.3 |
| D-03 | Lista de áreas competentes por tipo de trámite | Director y áreas | DIAG 11.1 |
| D-04 | Si la norma de Mesa Digital Perú (DS 098-2025-PCM) obliga al instituto | Investigación | DIAG 8 (RG-02) |

## 7. Decisiones tomadas

| ID | Decisión | Fecha | Referencia |
|---|---|---|---|
| D-02 | **Opción B:** cada área tiene su bandeja en el sistema y confirma ahí la recepción de los expedientes derivados; deja de usar su cuaderno para los documentos que llegan por Mesa de Partes. **[DECISIÓN]** del responsable del proyecto. | 2026-11-20 | DIAG 11.2; HU08, HU10 |