# TDD en la funcionalidad 003: correcciones de cierre (T183 a T185)

**Fecha**: 2026-12-09 · **Alcance**: T183, T184 y T185 de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md).
**T186 no se hizo** (ver más abajo).

## T183: colisión en `verificacion_token_unico` (002)

- **Causa**: `limpiar-temporales.test.ts` generaba `token_hash` con
  `Buffer.alloc(32, <entero al azar de 1 a 250>)`: solo 250 valores posibles para una columna
  `UNIQUE`. Por la paradoja del cumpleaños, con 10 filas la colisión ronda el 16 % y con 20, el 50 %.
  No se reprodujo con Docker (no se ejecuta); se razonó con ese cálculo.
- **Corrección**: ayudante `tests/integration/soporte/token-hash.ts` (`tokenHashUnico()`: SHA-256 de
  un `randomUUID()`, 32 bytes) usado en la prueba de la 002.
- **Rojo**: `tests/unit/soporte/token-hash-unico.test.ts` (5000 hashes, todos distintos y de 32
  bytes) no cargaba antes del ayudante. La prueba de integración corregida **no se ejecutó**.

## T184 y T185: ficha de usuario (001), `usuarios/Formulario.tsx`

- **Defecto**: `mostrar()` reescribía nombre, rol y área tras cada acción, así que guardar el nombre
  descartaba un rol o área ya cambiado sin guardar (y al revés, y también al desactivar).
- **Corrección**: la ficha recuerda qué grupo editó la persona (`datos`, `asignacion`); `mostrar`
  solo reemplaza el grupo guardado. La lectura inicial y "Recargar" tras un 412 reemplazan todo.
- **Rojo**: 3 pruebas nuevas en `frontend/tests/usuarios.test.tsx` fallaron contra el código
  anterior (guardar nombre, cambiar asignación y desactivar). Se vieron fallar con la corrección
  retirada temporalmente.
- **Nacieron en verde** (protegen contra una regresión): "lo guardado sí se refleja" y "Recargar tras
  un 412 reemplaza todo".
- **Defecto de la propia prueba**: la primera versión de "desactivar" buscaba el botón de
  confirmación con un nombre equivocado y fallaba por eso, no por el defecto; se corrigió (el botón
  es «Confirmar») y se volvió a comprobar que falla por la causa correcta.
- Nota breve agregada en FR-012 de la spec 001, sin otros cambios.

### Pendiente (fuera del alcance aprobado)

Las fichas de **áreas** (`areas/Formulario.tsx`) y de **tipos de trámite**
(`tipos-tramite/Formulario.tsx`) tienen el mismo patrón en `mostrar()` y **no se corrigieron**. En el
formulario de áreas hay un solo campo editable, así que el riesgo es menor; el de tipos de trámite
sí mezcla nombre y condiciones.

## T186: no hecho, necesita una decisión

`perf/derivacion.k6.js` **no existe**: lo crea T156, que sigue abierta junto con T154 (usuarios de
área sembrados) y T155 (precarga). T186 solo agrega la descarga del voucher a ese script; no se
creó el script entero para no adelantar T154 a T157.
