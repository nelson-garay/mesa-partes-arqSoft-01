# 01 – Actores, roles e interesados

**Versión:** 0.1 (borrador para validación) · **Fecha:** 2026-11-20
Etiquetas y fuentes: ver `00-vision-y-objetivos.md`.

---

## 1. Actores 

| Actor | Tipo | Qué hace en el sistema |
|---|---|---|---|---|---|
| **Administrado** | Externo, **sin cuenta** | Presenta trámites (virtual), recibe el cargo, consulta el estado de su expediente, subsana observaciones, recibe respuestas |
| **Operador de Mesa de Partes** | Interno | Registra los ingresos presenciales y los digitaliza, revisa los ingresos virtuales, deriva según el tipo de trámite, entrega el cargo, orienta al administrado |
| **Usuario de área competente** | Interno | Recibe los expedientes derivados, observa, responde al administrado cuando le compete, deriva a otra área |
| **Dirección General** | Interno | Recibe y deriva los expedientes cuyo tipo lo exige; firma |
| **Administrador del sistema** | Interno (TI) | Gestiona usuarios y roles, áreas y parámetros; supervisa respaldos y auditoría |

## 2. Sistemas externos

| Sistema | Relación con el sistema | Estado |
|---|---|---|---|
| **Firma Perú** (PCM): firmador con DNIe y validador | Firma digital de derivaciones y respuestas desde la PC del firmante |
| **Servicio de correo** | Notificaciones al administrado (cargo, observaciones, respuestas) |
| **Servidor del IES** | Aloja el sistema; lo administra el encargado de TI |

### Subtipos del administrado

No cambian sus permisos, pero sí los datos que se piden y los tipos de trámite disponibles: **estudiante, egresado, postulante, docente o personal, público en general y entidad externa** (por ejemplo, la DREA). Fuente: E1; MPA. **[CONFIRMADO]**

### Rol transversal: firmante

La **firma** no es un actor aparte, sino una capacidad que se asigna a ciertos usuarios de ACT-03 y ACT-04 que firman con su DNIe (por ejemplo, el Director o los jefes de área). Fuente: prompt maestro 3.7; R-19-11 (DNIe de RENIEC, Windows). Quiénes firman y qué documentos: **[PENDIENTE]**.

## 3. Preguntas abiertas sobre actores

1. ¿Qué áreas reciben derivaciones y cuáles pueden responder directamente al administrado? (D-03)
2. ¿Los **docentes** reciben derivaciones como usuarios del sistema o a través de su coordinación? (E2 menciona derivaciones a docentes)
3. ¿Quién verifica el voucher de pago: Caja o el área competente?
4. ¿La Secretaria de Dirección actúa como usuario de ACT-04?
5. ¿Quién asume el rol de administrador del sistema (ACT-05)?
6. ¿Quiénes son los firmantes y qué documentos firman?