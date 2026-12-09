# TDD en la funcionalidad 003: segundo cierre (T190 a T198)

**Fecha**: 2026-12-09 · **Alcance**: historia 5 diferida, motivo de la devolución, pruebas de
seguridad nuevas, `clasesComunicacion` y `npm audit`. No se ejecutó Docker ni k6, y **no se modificó
código de producción del backend**; el único cambio en código de producción es el aviso del diálogo
de devolución del frontend.

## Pruebas nuevas: cuáles nacieron rojas y cuáles verdes

| Prueba | Estado al escribirla | Qué se hizo |
|---|---|---|
| Frontend `devolver.test.tsx`: aviso visible "No escriba datos personales: este texto queda en el historial." | **Roja** (1 fallo) | Se agregó el aviso en `DialogoDevolver.tsx`, asociado al campo con `aria-describedby`; pasó a verde |
| Frontend `devolver.test.tsx`: el motivo admite hasta 2000 caracteres (`maxlength`) | **Nació verde**: el límite ya existía | Se deja como protección contra regresión |
| Backend unitaria `csrf-rutas.test.ts` (23 casos): las 4 rutas de escritura de derivación con 5 combinaciones de cabeceras incorrectas → 403 `CSRF_RECHAZADO` sin llegar al controlador | **Nació verde**: la protección es global y ya existía | Se comprobó que **falla** quitando el middleware: 20 de 23 en rojo; restaurado, 23 en verde |
| Backend unitaria `eventos-sin-datos-personales.test.ts` (6 casos): lista cerrada de claves por acción, sin texto libre salvo el motivo, sin datos del administrado | **Nació verde**: los eventos ya eran limpios | Incluye una prueba de que el chequeo **detecta** un evento que filtra datos. No se mutó el código de producción para comprobarlo |
| Backend integración `seguridad.test.ts`: FR-008 (foto del expediente, del administrado y de los documentos antes y después de las cuatro historias), CSRF contra la aplicación real y eventos reales sin datos personales | **Sin ejecutar** (necesita Docker): ni roja ni verde | Escrita completa; pasa el `typecheck` y el `lint` |

Ninguna prueba nació roja salvo la del aviso. En las que nacen verdes lo que se comprobó es que
**protegen**, no que haya un defecto.

## Motivo de la devolución

- **Límite**: ya existía. Backend: esquema `esquemaDevolver` (`.max(2000)`), entidad `Derivacion.devolver`
  (de 1 a 2000, con prueba unitaria) y contrato (`maxLength: 2000`). Frontend: `maxLength={2000}` en
  el campo. No se agregó ninguno; se agregó la prueba del frontend, que faltaba.
- **Aviso**: agregado en el diálogo.
- **Riesgo aceptado**: registrado en `checklists/seguridad.md` (el texto queda en un historial
  inmutable; el aviso no lo impide; se mitiga con la capacitación y el README).

## `clasesComunicacion`: para qué se lee y por qué nada la usa

Se **lee** de `DERIVACION_CLASES_COMUNICACION` en `backend/src/shared/config.ts` (se valida y queda en
`ConfigDerivacion.clasesComunicacion`) porque la spec la define como regla configurable de FR-024:
"qué clases de documento fuera del catálogo se consideran comunicación y admiten varios destinos".

**Nada la usa para decidir** porque la única regla que la necesita es la derivación a varias áreas
(historia 5, FR-023 y FR-024), que está **diferida**: `PoliticaDerivacion` solo recibe
`conocimientoDeriva` y `atencionSimultanea`, y hoy todo intento con más de un destino se rechaza con
409 `DERIVACION_MULTIPLE_NO_PERMITIDA` sin mirar la clase. Sí tiene un efecto indirecto: el objeto de
configuración completo se registra en el campo `politica` del evento `EXPEDIENTE_DERIVADO`, de modo
que cada derivación deja constancia de las reglas con que se hizo. **No se eliminó**, como pediste:
al retomar la historia 5 (T151) se conecta a la política sin cambiar la variable ni el contrato.

## `npm audit`: no son solo de desarrollo (corrección)

Mi informe anterior decía "2 moderadas" en el backend: **era un error**; leí el final de una salida
más larga. Resultado real, el 2026-12-09:

| Alcance | Resultado |
|---|---|
| `npm audit` completo | **24 moderadas**, 0 altas, 0 críticas |
| `npm audit --omit=dev` | **2 moderadas** (`glob` y `minimatch`), 0 altas |

- Las **22 restantes** son solo de desarrollo (`jest`, `testcontainers`, `archiver`, `babel-plugin-istanbul`, `test-exclude`).
- Las **2 de `minimatch` y `glob` no son solo de desarrollo**: vienen de `node-pg-migrate@9.0.0`, que
  está en `dependencies` y se instala en la imagen (`npm ci --omit=dev`). El servidor HTTP no la
  importa; solo la usa `scripts/migrar.ts` (`npm run migrar`).
- 0 altas, así que el umbral de la CI (`--audit-level=high`) pasa. Corregidos `validacion.md`,
  `checklists/seguridad.md`, `003-analyze-pasada-3.md` (B9) y `003-tdd-pulido.md`.
- No se aplicó ningún arreglo (el automático degrada `testcontainers` con ruptura).

## Documentación

- Historia 5 **DIFERIDA** en `spec.md`, `plan.md`, `tasks.md` y `quickstart.md`, con el motivo y sin
  borrar su texto. T147 a T153 siguen sin marcar.
- `contracts/api-publica-modulos.md`: reemplazada la nota "Estado tras la historia 1" y corregida la
  interfaz `DependenciasDerivacion` (sin `acceso`, `logger` ni `existeActiva`).
- `README.md`: sección "Derivación interna de expedientes" (T158) con las variables `DERIVACION_*`,
  las bandejas, la restricción de descarga de Mesa de Partes y el aviso del motivo.

## Verificación local

| Comprobación | Resultado |
|---|---|
| Backend: `lint`, `prettier --check`, `typecheck`, `depcruise` | Sin errores (264 módulos) |
| Backend: unitarias | 643/643 (49 archivos) |
| Frontend: `lint`, `prettier --check`, `typecheck` | Sin errores |
| Frontend: componentes | 155/155 (13 archivos) |

Dos errores de `lint` (aserciones innecesarias en los tests nuevos) se corrigieron antes de cerrar.

## Pendiente

- Ejecutar `seguridad.test.ts` y el resto de la integración, contrato y E2E (T165).
- Decidir sobre las 2 moderadas de producción (`node-pg-migrate`).
- Quedan en `003-analyze-pasada-3.md` los hallazgos B2 (cerrado con la explicación de arriba, sin
  cambios), B6 a B9 y los pendientes de la historia 5 diferida.
