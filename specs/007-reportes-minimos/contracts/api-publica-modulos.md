# API pública de los módulos: Reportes mínimos de expedientes (007)

**Plan**: [../plan.md](../plan.md) · **Decisiones**: [../research.md](../research.md) (D1, D2, D5) ·
[ADR-018](../adr/ADR-018-estados-del-reporte-sin-importar-modulos.md)

Qué expone el `index.ts` de `reportes` y qué puertos declara. **`reportes` no importa de ningún otro
módulo, ni siquiera por su `index.ts`** (FR-022, ADR-015): todo lo que es de otro módulo le llega por un
puerto que `aplicacion.ts` inyecta. Las firmas son contratos de diseño, no código final. Marcas:
**[PROPUESTA]**, **[SUPUESTO]**.

## Dependencias entre módulos en esta funcionalidad

```text
                     ┌────────────── inyección en aplicacion.ts (sin import dentro de reportes) ─────────────┐
                     │                                                                                       │
reportes ◄·· RegistroHistorial ·· historial.registrarEvento (estructural)                                      │
reportes ◄·· NombresDeAreas ····· administracion.areas.obtener (adaptador de 3 líneas)                          │
reportes ◄·· institucion (texto) · INSTITUCION exportada por recepcion/index.ts [PROPUESTA H]                   │
reportes ·· pool ····· LecturaDeConteos (SQL propio de solo lectura, ver ADR-018) ──────────────────────────────┘

reportes  ──[ningún import]──►  recepcion · derivacion · respuestas · consulta · administracion · historial
cualquier módulo ──[ningún import]──► reportes        (solo `aplicacion.ts` lo importa)
```

- `reportes` es una **hoja**: nadie depende de él y él no depende de nadie.
- Orden de creación en `aplicacion.ts`: **al final**, después de `consulta`. Ninguna fábrica anterior
  depende de él.
- Rutas: se montan **después** de `autenticacion` y de `cambioContrasenaObligatorio`, junto a las de los
  demás módulos con sesión (`app.use('/api/v1', reportes.rutas)`). No hay rutas públicas.

---

## Módulo Reportes — `src/modules/reportes/index.ts` _(nuevo)_

```ts
export { crearModuloReportes } from './reportes.module.js';
export type { DependenciasReportes, ModuloReportes } from './reportes.module.js';
```

Solo esto. Los puertos y los tipos de dominio **no** se exportan: son de uso interno; `aplicacion.ts`
construye los adaptadores con tipos estructurales (como hace con `RegistroHistorial` de Recepción).

### `crearModuloReportes(deps): ModuloReportes`

```ts
interface DependenciasReportes {
  pool: pg.Pool;                          // lectura propia de solo lectura (ADR-018, ADR-019)
  reloj: Reloj;                           // shared/reloj.ts
  requerirRol: RequerirRol;               // shared/http/autorizacion.middleware.ts
  historial?: RegistroHistorial;          // OPCIONAL (solo el informe, fase del PDF); lo implementa aplicacion.ts
  areas: NombresDeAreas;                  // puerto de reportes; lo implementa aplicacion.ts
  institucion?: string;                   // OPCIONAL (solo el informe); [PROPUESTA H] constante de Recepción, pasada por aplicacion.ts
}

interface ModuloReportes {
  rutas: Router;                          // GET /reportes/expedientes y GET /reportes/expedientes/informe
}
```

`historial` e `institucion` son **opcionales**: sin ellos el módulo no monta la ruta del informe. Cuando se
recorta la prioridad 2 no se pasan y la ruta del informe no existe; **el resto de la interfaz no cambia**
(FR-021). La ruta del informe vive en `presentation/reportes.informe.routes.ts` (`crearRutasInforme`) y se
monta desde `reportes.module.ts` solo si ambos llegan (tareas T063 y T064).

---

## Puertos que declara `reportes` (en `domain/`)

### `LecturaDeConteos` _(lo implementa `reportes/infrastructure`, con el `pool`)_

```ts
interface LecturaDeConteos {
  /** Cuántos expedientes hay por combinación de hechos, para un rango de fechas de Lima y un alcance. */
  contarPorHechos(consulta: {
    desde: string;                 // 'AAAA-MM-DD' (incluido), fecha de calendario de Lima
    hasta: string;                 // 'AAAA-MM-DD' (excluido)
    areaId: string | null;         // null = todo el sistema
  }): Promise<ConteoPorHechos[]>;  // como máximo 8 filas; vacío = cero expedientes
}

interface ConteoPorHechos {
  archivado: boolean;
  conRespuesta: boolean;
  conDerivacion: boolean;
  cantidad: number;                // >= 1
}
```

- **Solo lectura**: se ejecuta dentro de `BEGIN READ ONLY` (ADR-019). Lee `recepcion.expediente`,
  `derivacion.derivacion`, `derivacion.archivo_expediente` y `respuestas.respuesta`; **nada más** y
  **solo** las columnas de `data-model.md`, sección 1.
- **No devuelve estados**: devuelve hechos. La precedencia es del dominio (`estado-reporte.ts`).
- **No devuelve ningún dato de un expediente concreto**: ni id ni código.
- Contrato de cada llamada: **una sola sentencia**, es decir, una sola instantánea (la suma de los hechos
  es el total, aun con escrituras en paralelo).

### `NombresDeAreas` _(lo implementa `aplicacion.ts`; para el nombre del área filtrada o de la sesión)_

```ts
interface NombresDeAreas {
  /** null si el área no existe. Una desactivada SÍ devuelve su nombre. */
  nombreDe(areaId: string): Promise<string | null>;
}
```

En `aplicacion.ts`:

```ts
// [PROPUESTA] adaptador estructural; administracion.areas.obtener ya existe (administracion.module.ts:95)
areas: { nombreDe: async (id) => (await administracion.areas.obtener(id))?.nombre ?? null }
```

### `RegistroHistorial` _(fase 3; lo implementa `aplicacion.ts`)_

```ts
interface RegistroHistorial {
  registrar(evento: {
    actor: { tipo: 'USUARIO'; id: string; nombreUsuario: string; rol: string; areaId: string; areaNombre: string };
    accion: 'REPORTE_EXPEDIENTES_GENERADO';
    entidad: { tipo: 'REPORTE'; etiqueta: string };
    detalle: Record<string, unknown>;
  }): Promise<unknown>;
}
```

- El **actor** lo arma la capa de presentación de `reportes` con el `UsuarioEnSesion` (`req.usuario`), y el
  caso de uso lo pasa: así `reportes` no necesita saber cómo se arma un actor en el historial.
- En `aplicacion.ts` se inyecta `{ registrar: (e) => historial.registrarEvento(e) }`: es **estructural**
  (el literal `'REPORTE_EXPEDIENTES_GENERADO'` y `'REPORTE'` deben existir en `ACCIONES` y
  `TIPOS_ENTIDAD`; si no, `tsc` lo rechaza en esa línea y no hay evento sin catálogo).
- **Contrato**: si `registrar` rechaza la promesa, el caso de uso **no** llama al generador y propaga el
  fallo; la capa de presentación lo traduce en 503 `AUDITORIA_NO_DISPONIBLE` [PROPUESTA E].

### `GeneradorInformeReporte` _(fase 3; lo implementa `reportes/infrastructure/informe-pdf.ts`)_

```ts
interface GeneradorInformeReporte {
  generar(datos: DatosDelInforme): Promise<Buffer>;   // PDF A4; nunca consulta la base
}
```

---

## Cambios en otros módulos y en `shared` (todos aditivos)

| Dónde | Cambio | Quién lo pide |
|---|---|---|
| `historial/domain/evento.ts` | `ACCIONES` + `'REPORTE_EXPEDIENTES_GENERADO'`; `TIPOS_ENTIDAD` + `'REPORTE'` | Fase 3 (D5); sin migración |
| `recepcion/index.ts` | Exportar `INSTITUCION` | [PROPUESTA H] |
| `shared/pdf/win-ansi.ts` (nuevo) y `recepcion/infrastructure/win-ansi.ts` (reexporta) | Mover el helper puro | [PROPUESTA E] |
| `shared/errores.ts` y `shared/http/errores.middleware.ts` | Error 503 `AUDITORIA_NO_DISPONIBLE` | [PROPUESTA E] |
| `src/aplicacion.ts` | Crear `reportes` y montar rutas | Fase 0 |

`shared` no importa nada de `src/modules` (regla `shared-no-conoce-modulos`): el helper y el error nuevo
cumplen esa regla.

## Reglas de dependency-cruiser **[PROPUESTA]** (no se escribieron)

```text
reportes-sin-modulos      error  desde ^src/modules/reportes/  hacia ^src/modules/  salvo ^src/modules/reportes/
nadie-importa-reportes    error  desde ^src/modules/(?!reportes/)  hacia ^src/modules/reportes/
```

- Más estricta que `modulos-por-index`: aquí **ni** el `index.ts` de otro módulo está permitido.
- Se mantienen `dominio-puro` (el dominio de `reportes` no ve `pg`, `express` ni `@cantoo/pdf-lib`),
  `aplicacion-solo-dominio`, `presentacion-sin-infraestructura` y `sin-ciclos`.
- Las **pruebas** pueden importar de los módulos (`depcruise` solo recorre `src` y `scripts`): la matriz de
  equivalencia importa `calcularEstado` de `consulta` sin romper la regla.

## Lo que `reportes` NO hace

- No escribe en ninguna tabla (ni su transacción puede hacerlo).
- No guarda estados ni instantáneas.
- No expone ningún dato de un expediente, ni siquiera al Operador.
- No llama a ningún caso de uso de otro módulo.
