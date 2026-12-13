# ADR-021 · El alcance del reporte lo decide el servidor con el rol y el área de la sesión

**Estado**: **Aceptada** (2026-12-12) · **incluido el Administrador** · **Funcionalidad**: 007 · **Atributos**: DA04
Seguridad · **Relacionada con**: ADR-004, ADR-015

## Contexto

Cada rol cuenta expedientes distintos (spec, FR-008 a FR-011): el Operador, todo el sistema (y puede
filtrar por área); Dirección General y Usuario de área, solo los expedientes donde **su** área fue origen
o destino de **alguna** derivación (archivada o no); el Administrador, conteos globales sin ningún dato de
expediente. «Un Usuario de área o Dirección nunca cuenta expedientes ajenos» (SC-003), «aunque manipulen
los filtros» (FR-011). Ocultar un filtro en la pantalla **no es una barrera** (Principio IV, ADR-004).

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **El caso de uso calcula el alcance con una función pura `alcanceDe(usuario, filtros)` a partir del rol y del `areaId` de la sesión; el `areaId` de la petición solo lo acepta el Operador; los demás roles que lo envían reciben 400** | Un solo lugar; imposible reemplazar el área de la sesión; el intento queda a la vista | Un cliente descuidado que siempre envíe `areaId` recibiría 400 (pero el frontend no lo enviará) |
| B | Igual, pero **ignorar** `areaId` en silencio para los otros roles | Más permisivo | Oculta intentos de manipulación y hace más difícil probar FR-011 |
| C | Rol de base de datos o vista por rol | Aislamiento en la base | Complejidad; ver ADR-019 |
| D | Filtrar en la pantalla | — | No es una barrera |

## Decisión propuesta

**Alternativa A.**

| Rol | Alcance | `areaId` en la petición | Informe PDF |
|---|---|---|---|
| Operador de Mesa de Partes | `GLOBAL`; con `areaId`, `AREA(areaId)` | Opcional (uuid; **404** `AREA_NO_ENCONTRADA` si no existe; un área desactivada **sí** se acepta) | Sí |
| Usuario de área | `AREA(areaId de la sesión)` | **400** `FILTRO_NO_PERMITIDO` | **403** |
| Dirección General | `AREA(areaId de la sesión)` (igual que un área, como ya hace el sistema) | **400** `FILTRO_NO_PERMITIDO` | **403** |
| Administrador del sistema | `GLOBAL` (solo conteos) | **400** `FILTRO_NO_PERMITIDO` | **403** |
| Sin sesión | — | — | — (**401**) |

> **[DECISIÓN aprobada por el usuario, 2026-12-13]** El 400 `FILTRO_NO_PERMITIDO` por `areaId` es solo de
> `GET /reportes/expedientes`. El informe (`GET /reportes/expedientes/informe`) es **solo del Operador**: la
> ruta exige el rol antes de validar los filtros, así que un no Operador recibe **403 `ACCESO_DENEGADO`**
> (queda en el historial), con o sin `areaId`; nunca 400. Los filtros inválidos del Operador sí son 400, sin evento.

Reglas:

1. **El `areaId` de la sesión** (`UsuarioEnSesion.areaId`, obligatorio, viene de la asignación vigente) es
   el único origen del alcance de Usuario de área y de Dirección. No hay camino por el que un valor de la
   petición lo sustituya. «`areaId` enviado» se comprueba **antes** de cualquier lectura.
2. **«Expedientes de un área»** = el área fue origen o destino de **alguna** derivación, en cualquier
   estado, `archivada_en` nulo o no. **No** es la regla de la vista Archivados. Un expediente sin
   derivación no es de ningún área: solo lo cuentan el Operador y el Administrador.
3. **La respuesta no contiene ningún dato de expediente** para ningún rol: el esquema OpenAPI lo prohíbe
   (`additionalProperties: false`) y la consulta ni siquiera lee esas columnas. La garantía del
   Administrador es **estructural**, no una máscara.
4. **Los roles se exigen** con `requerirRol(...)`: una denegación responde 403 y queda `ACCESO_DENEGADO`
   (mecanismo de 001). `GET /reportes/expedientes`: los cuatro roles; `GET .../informe`: solo el Operador.
5. **Toda la tabla de arriba vive en `alcance.ts`**, una función con su prueba unitaria por rol: si el
   docente cambia los permisos del Administrador o de Dirección (**[PENDIENTE]**, FR-010 de la spec),
   se edita ese archivo y la tabla de pruebas.

**Pruebas**: unitaria de `alcanceDe` (rol × filtro); integración con expedientes de varias áreas (cuenta
0 ajenos para Usuario de área y Dirección, también al enviar `areaId` de otra; el Operador filtra; el
Administrador recibe globales); contrato (el esquema no admite campos de expediente).

## Consecuencias

- **Positivas**: el alcance no depende de la interfaz; se prueba sin base de datos; cambiar permisos es
  editar un lugar.
- **Negativas**: el 400 por `areaId` es un contrato más que documentar y probar.
- **[SUPUESTO]** Un Operador que filtra por el área «Mesa de Partes» obtiene los expedientes donde esa área
  fue origen o destino de alguna derivación (casi todos los derivados); es la misma regla, no un caso
  especial.
- **[PENDIENTE]** Validar con el docente los permisos del Administrador (global sin acceso a expedientes) y
  la diferencia con la HU21 («Dirección u operador»).

## Aprobación

Aprobada el 2026-12-12, **incluido el Administrador** (sin filtro de área; `areaId` → 400). Siguen **[PENDIENTE]** con el docente los permisos del Administrador y la diferencia con la HU21.
