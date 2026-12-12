# ADR-019 · El reporte lee con el rol de la aplicación, en transacción de solo lectura y sin GRANT nuevo

**Estado**: **Propuesta** (2026-12-12; espera aprobación) · **Funcionalidad**: 007 · **Atributos**: DA04
Seguridad; DA05 Mantenibilidad · **Relacionada con**: ADR-018, ADR-015

## Contexto

La consulta del reporte lee cuatro tablas de tres esquemas (`recepcion`, `derivacion`, `respuestas`). Hay
que decidir con qué rol de base de datos y con qué privilegios, aplicando el mínimo privilegio.

**Lo que hicieron 002, 003 y 005.** Hay dos roles: `migrador` (dueño de los esquemas; solo migra) y
`app_mesa_partes` (el único con el que se conecta la API; un solo `pg.Pool`). Cada migración da a
`app_mesa_partes` el USAGE de su esquema y los GRANT tabla por tabla. Las lecturas entre módulos
(`crearConsultaAcceso`, `crearSeguimientoPublico`, `crearRespuestasPublicas`, `crearConsultaDocumentos`)
usan **el mismo pool y el mismo rol**, sin GRANT adicionales.

**Privilegios que ya existen** (verificado en las migraciones): USAGE sobre `recepcion` (006:9),
`derivacion` (009:8) y `respuestas` (010:8); SELECT sobre `recepcion.expediente` (006:252), `derivacion.derivacion`
(009:172), `derivacion.archivo_expediente` (012:103) y `respuestas.respuesta` (010:103).

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **`app_mesa_partes` + transacción `READ ONLY` en cada consulta del reporte** | Sin GRANT, sin rol, sin migración; la base rechaza cualquier escritura en esa conexión | El rol puede, en otras conexiones, lo que ya podía (no cambia) |
| B | Rol nuevo `lector_reportes` con SELECT por columnas y un segundo pool | Máximo aislamiento; el reporte no podría leer más que lo necesario aunque se corrompa | `postgres/initdb/01-roles.sh` **solo corre con el volumen vacío**: en un despliegue existente el rol hay que crearlo a mano; segundo pool y segunda contraseña que gestionar; ningún otro módulo lo hace |
| C | Vista en un esquema `reportes` propiedad de `migrador`, y que la API lea solo la vista | La API no tocaría las tablas base | Migración nueva (número en conflicto con 013), y la precedencia queda en SQL (ADR-018, alternativa D) |
| D | `SECURITY DEFINER` en una función de conteo | La función corre con el privilegio de su dueño | Más superficie de ataque; fija un `search_path`; difícil de probar; nadie lo usa en el proyecto |

## Decisión propuesta

**Alternativa A.**

- Las consultas del reporte usan el mismo `pg.Pool` y el rol `app_mesa_partes`.
- **No se escribe ninguna migración de permisos**: no hace falta ningún `GRANT` ni `REVOKE`.
- Cada consulta del reporte se ejecuta dentro de `BEGIN READ ONLY` (una conexión del pool, `COMMIT` al
  final): aunque se añadiera por error un `INSERT` o `UPDATE`, PostgreSQL lo rechaza con *cannot execute
  … in a read-only transaction*.
- **Pruebas de integración**: (1) la lectura funciona con el rol de la aplicación; (2) una escritura dentro
  de la transacción del reporte falla; (3) los privilegios de `app_mesa_partes` son idénticos antes y
  después (se comparan `information_schema.table_privileges` o `has_table_privilege`).
- El mínimo privilegio **a nivel de código** lo fija dependency-cruiser (`reportes` no importa ni llama a
  ningún caso de uso de otro módulo) y la lista cerrada de columnas del [modelo de datos](../data-model.md).

## Consecuencias

- **Positivas**: nada que desplegar ni coordinar; coherente con 002, 003 y 005; el aislamiento por
  transacción es verificable.
- **Negativas**: no hay frontera de privilegios **de base de datos** entre `reportes` y el resto: un
  defecto en otro módulo no se contiene por rol. Es la misma situación que ya tienen todos los módulos.
- **Se revisa** si el instituto exige separación de funciones en la base (ver [PENDIENTE] de permisos del
  Administrador en la spec): entonces B o C, con migración y cambio en `initdb`.

## Pendiente

Aprobación del responsable.
