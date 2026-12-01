# Nivel 1 · Diagrama de contexto del sistema

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes  
> **Modelo:** C4 · Nivel 1 de 4 · **Versión:** 1.0

---

## 1. Objetivo

Mostrar el **Sistema de Gestión Documentaria como una sola caja**: quiénes lo usan y con qué sistemas externos se comunica. Es la vista de mayor nivel y la primera que se presenta a cualquier persona, técnica o no.

| Aspecto | Descripción |
|---|---|
| Pregunta que responde | ¿Qué es el sistema, quién lo usa y con quién se integra? |
| Audiencia | Todos: Dirección, personal del instituto, jurado, equipo de desarrollo |
| Qué **no** muestra | Tecnologías, servidores, bases de datos ni módulos internos |
| Siguiente nivel | `Nivel2-DiagramadeContenedores.md` |

---

## 2. Diagrama

![Diagrama de contexto del Sistema de Gestión Documentaria](../../img/nivel1-contexto.drawio.svg)

---

## 3. Personas (usuarios)

| Persona | Descripción | Qué hace en el sistema |
|---|---|---|
| **Administrado** | Ciudadano o estudiante que presenta un trámite; no necesita cuenta | Presenta trámites por el canal virtual, recibe el cargo, subsana observaciones y consulta el seguimiento de su expediente |
| **Operador de Mesa de Partes** | Personal de Mesa de Partes | Registra y digitaliza los expedientes presenciales, recibe los virtuales, los deriva según el tipo de trámite y archiva los documentos de ingreso |
| **Usuario de área competente** | Personal del área que atiende el trámite | Confirma la recepción en su bandeja, observa, responde, firma y archiva los expedientes que atendió |
| **Dirección General** | Autoridad del instituto | Deriva expedientes a las áreas y firma sus derivaciones |
| **Administrador del sistema** | Personal designado por el área de TI | Gestiona usuarios, roles, áreas y tipos de trámite |

---

## 4. Sistemas

| Sistema | Tipo | Responsabilidad | Quién lo construye |
|---|---|---|---|
| **Sistema de Gestión Documentaria – Mesa de Partes** | Sistema en alcance | Registra, recibe, deriva, observa, responde, firma, notifica y archiva expedientes con trazabilidad completa | El equipo del proyecto |
| **Firma Perú** | Sistema externo | Firma digital de documentos con el DNIe del responsable, mediante el firmador que se ejecuta en su PC | Plataforma del Estado peruano |
| **Servicio de correo** | Sistema externo | Entrega los mensajes al correo consignado por el administrado | Servidor de correo institucional |

---

## 5. Relaciones

| Origen | Destino | Descripción | Protocolo |
|---|---|---|---|
| Administrado | Sistema | Presenta trámites y consulta su expediente | — |
| Operador de Mesa de Partes | Sistema | Registra y digitaliza expedientes presenciales | — |
| Usuario de área competente | Sistema | Atiende, observa, responde y firma | — |
| Dirección General | Sistema | Deriva expedientes y firma | — |
| Administrador del sistema | Sistema | Gestiona usuarios, roles y áreas | — |
| Sistema | Firma Perú | Solicita la firma y recibe el documento firmado | HTTPS |
| Sistema | Servicio de correo | Envía el cargo, las observaciones y las respuestas | SMTP |

> En el nivel 1 no se indica el protocolo entre personas y sistema: eso se detalla en el nivel 2.

---

## 6. Decisiones y supuestos

| # | Decisión o supuesto | Motivo |
|---|---|---|
| 1 | El administrado no crea una cuenta; consulta con el número de expediente y la clave de consulta impresa en el cargo | Requisito del proyecto (consulta sin cuenta, con protección de la información) |
| 2 | El servidor **no firma** documentos; la firma se realiza en la PC del responsable con su DNIe | RC03: Firma Perú con DNIe |
| 3 | No se integra una pasarela de pago; el voucher se adjunta al trámite | RC04 |
| 4 | Los sistemas externos no se modifican; el sistema se adapta a ellos | Son de terceros (patrón Adapter) |

### Pendientes por definir

| Tema | Detalle |
|---|---|
| Credenciales de Firma Perú | Se solicitan a través del área de TI del instituto; se necesita la documentación técnica de integración |
| Cuenta de correo institucional | Confirmar la cuenta y el servidor SMTP que usará el sistema |
| IP pública del servidor | Confirmar si el servidor del instituto es accesible desde internet para el canal virtual |