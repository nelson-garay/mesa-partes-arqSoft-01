# API pública de los módulos: Observación y subsanación (004)

**Plan**: [../plan.md](../plan.md) · **Decisiones**: [ADR-025](../adr/ADR-025-autorizacion-de-la-subida-de-subsanacion.md),
[ADR-026](../adr/ADR-026-almacenamiento-y-validacion-de-archivos-de-subsanacion.md),
[ADR-027](../adr/ADR-027-compuerta-y-politica-de-observar.md),
[ADR-028](../adr/ADR-028-condicion-observado-como-hecho-leido-por-puertos.md)

Qué expone el `index.ts` de cada módulo tocado y qué puertos declara cada consumidor. **Los módulos no se
importan entre sí por dentro ni forman ciclos** (ADR-015): lo que es de otro módulo llega por un puerto que
`aplicacion.ts` inyecta, salvo lo que ya se usa por el `index.ts` del otro (Recepción, Notificaciones,
Historial, Administración), como hacen 003 y 005. Las firmas son contratos de diseño, no código final.

## 1. Quién depende de quién

```text
                      ┌─────────────── inyección en aplicacion.ts (sin import entre pares) ───────────────┐
                      │                                                                                   │
observaciones ◄·· CompuertaExpediente ·· derivacion.crearCompuertaExpediente(pool)  (+ bloquear)         │
observaciones ◄·· AccesoDeArea ········· derivacion.crearConsultaAcceso(pool)       (estructural)        │
consulta      ◄·· ObservacionesPublicas · observaciones.crearObservacionesPublicas(pool)                  │
consulta      ◄·· Subsanaciones ········· observaciones.crearSubsanaciones(deps)                          │
derivacion    ◄·· CondicionObservado ···· observaciones.crearCondicionObservado(pool)                     │
recepcion     ◄·· CondicionObservado ···· observaciones.crearCondicionObservado(pool)     (fase D)        │
recepcion     ◄·· documentosExternos ···· observaciones.crearDocumentosSubsanacion(pool)  (verificación)  │
                      └───────────────────────────────────────────────────────────────────────────────────┘

observaciones ──[import por index]──► recepcion · notificaciones · historial · administracion
observaciones ──[ningún import]─────► derivacion · respuestas · consulta · reportes
consulta · derivacion · recepcion · respuestas · reportes ──[ningún import]──► observaciones
```

- `observaciones` **no** es una hoja: lo consumen otros por puertos; pero ninguno lo **importa**.
- Orden de creación en `aplicacion.ts`: el **módulo** `observaciones` se crea después de `respuestas` y
  **antes** de `consulta` (que recibe `observaciones.subsanaciones` y `crearObservacionesPublicas(pool)`).
  `recepcion` y `derivacion` se crean antes y no pueden esperar al módulo: reciben
  `crearCondicionObservado(pool)` y `crearDocumentosSubsanacion(pool)`, que solo necesitan el pool, así que se
  construyen **al principio** (como `crearConsultaAcceso` y `crearDocumentosRespuesta`) y no crean ciclo de
  construcción.
- Rutas: `observaciones.rutas` (con sesión) se monta después de `cambioContrasenaObligatorio`, junto a
  `respuestas.rutas`. La ruta pública de la subsanación la monta **`consulta.rutasPublicas`**.

## 2. Módulo Observaciones — `src/modules/observaciones/index.ts` _(nuevo)_

```ts
export { crearModuloObservaciones } from './observaciones.module.js';
export type { DependenciasObservaciones, ModuloObservaciones } from './observaciones.module.js';
// Fábricas que solo necesitan el pool; las usa aplicacion.ts para inyectar a otros módulos.
export { crearObservacionesPublicas } from './infrastructure/postgres-observaciones-publicas.js';
export { crearCondicionObservado } from './infrastructure/postgres-condicion-observado.js';
export { crearDocumentosSubsanacion } from './infrastructure/postgres-documentos-subsanacion.js';
export type { ObservacionPublica, DocumentoVigentePublico } from './domain/observaciones-publicas.js';
```

```ts
interface DependenciasObservaciones {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  recepcion: Pick<ModuloRecepcion, 'expedientes' | 'archivos'>;     // ver §5
  notificaciones: Pick<ModuloNotificaciones, 'programar' | 'enviosDe'>;   // + 'reenviar' si se hace el reenvío opcional
  usuarios: Pick<ConsultaUsuarios, 'nombresDeUsuario'>;
  compuerta: CompuertaExpediente;   // INYECTADA: crearCompuertaExpediente(pool) de Derivación
  acceso: AccesoDeArea;             // INYECTADA: crearConsultaAcceso(pool) de Derivación
  politica: ConfigObservaciones;    // avisoUrl (la de RESPUESTA_AVISO_URL), maxArchivos
  requerirRol?: RequerirRol;        // sin él no hay rutas
  reloj?: Reloj;
}

interface ModuloObservaciones {
  /** Rutas del personal (con sesión). */
  rutas: Router;
  /** Cumple por estructura el puerto `Subsanaciones` que declara Consulta. */
  subsanaciones: SubsanacionesParaConsulta;
}
```

Puertos que declara `observaciones/domain/` (el consumidor es ella):

| Puerto | Operaciones | La cumple |
|---|---|---|
| `CompuertaExpediente` | `adquirir(expedienteId, areaId): EstadoParaActuar` (observar), `bloquear(expedienteId): { archivado }` (subsanar) | `crearCompuertaExpediente(pool)` de Derivación (**gana `bloquear`**) |
| `AccesoDeArea` | `accesoDeArea(expedienteId, areaId)` → `{ datos, documentos, archivado? }` | `crearConsultaAcceso(pool)` de Derivación, por estructura |
| `ConsultaExpedientes` | `obtener(id)`, `datosParaAviso(id)` (código, si hay correo), `documentosPresentados(id)`, `identidadParaHistorial(id)` | Adaptador sobre `recepcion.expedientes` (§5) |
| `ArchivosSubsanacion` | `subirTemporal`, `confirmar`, `descartar`, `leerVerificado` (dueño efímero) | Adaptador sobre `recepcion.archivos` (§5) |
| `Notificador` | `programarAviso`, `estadosDe(expedienteId)` (`reenviarAviso` solo si se hace el recorte opcional) | Adaptador sobre `notificaciones` (ADR-029) |
| `RegistroHistorial` | `registrar(evento, actor?)` | `HistorialAdapter` (ADR-030) |
| `RepositorioObservaciones` | `insertarObservacion`, `insertarSubsanacion`, `insertarDocumento`, `vigenteDe`, `deExpediente`, `buscarPorClave…` | `PostgresObservacionRepository` |

## 3. Puertos que declaran los consumidores

**Consulta** (`consulta/domain/`):

```ts
// observaciones-publicas.port.ts
interface ObservacionPublica { id: string; motivo: string; registradaEn: Date }
interface DocumentoVigentePublico { id: string; nombre: string; clase: string; presentadoEn: Date }
interface ObservacionesPublicas {
  vigenteDe(expedienteId: string): Promise<ObservacionPublica | null>;          // solo la vigente
  documentosVigentes(expedienteId: string): Promise<DocumentoVigentePublico[]>; // solo si hay vigente
}

// subsanaciones.port.ts
interface DeclaracionDeDocumento { accion: 'AGREGA' | 'REEMPLAZA'; reemplazaDocumentoId?: string }
interface ArchivoRecibido { id: string; nombreOriginal: string; sha256: string }   // ya en temporal/
type ResultadoSubsanacion =
  | { tipo: 'RECIBIDA'; repetida: boolean; subsanacionId: string; recibidaEn: Date; documentos: Array<{ nombre: string; accion: string }> }
interface Subsanaciones {
  /** Con las credenciales YA verificadas. Lanza errores de regla (409/422/413/400). */
  presentar(e: {
    expediente: { id: string; codigo: string };
    claveIdempotencia: string;
    declaraciones: DeclaracionDeDocumento[];
    archivos: ArchivoRecibido[];
    duenoEfimero: Buffer;
  }): Promise<ResultadoSubsanacion>;
}
```

**Derivación** (`derivacion/domain/`) y **Recepción** (`recepcion/domain/`, fase D):

```ts
interface CondicionObservado {
  /** Cuáles de estos expedientes (máx. 50) tienen una observación vigente. Una sola consulta. */
  observadosEntre(expedienteIds: string[]): Promise<Set<string>>;
}
```

## 4. Cambios en módulos entregados (todos **aditivos**)

| Módulo | Cambio | Quién lo usa | Fase |
|---|---|---|---|
| **Derivación** | `crearCompuertaExpediente` gana `bloquear(expedienteId)`; `ConsultarBandeja` y `ConsultarEnviados` marcan `observado` por el puerto `CondicionObservado` | observaciones; bandeja | A y D |
| **Recepción** | `archivos.crearSubidaMultiple`, `archivos.subirTemporalDeEnvio`, `archivos.confirmarDeEnvio`; `expedientes.documentosPresentados`, `expedientes.identidadParaHistorial`; bandeja y detalle marcan `observado` por `CondicionObservado` | observaciones, consulta | B y D |
| **Consulta** | Ruta `POST /publico/seguimiento/subsanacion`, caso de uso `SubsanarUseCase` (autentica y delega), puerto `Subsanaciones` y `ObservacionesPublicas`; `SeguimientoPublico.observacion`; textos del aviso destacado (el recorrido **no** cambia) | — | B |
| **Notificaciones** | Tipo `PlantillaCorreo` gana `'AVISO_OBSERVACION'` | observaciones | A |
| **Historial** | `ACCIONES` gana cinco acciones (ADR-030) | observaciones | A y B |
| **Respuestas, Reportes, Administración** | **Ninguno** | — | — |

`estado-publico.ts`, `reportes/` y `PoliticaRespuesta` **no se tocan** (ADR-028, ADR-031).

## 5. Lo que `observaciones` usa de Recepción por su `index.ts`

Hoy `ModuloRecepcion` expone (verificado en `recepcion.module.ts`): `expedientes.datosParaRespuesta`,
`archivos.subirTemporal`, `archivos.confirmar`, `archivos.descartar`, `archivos.leerVerificado`. Se **añaden**
(ADR-026):

```ts
expedientes.documentosPresentados(expedienteId): Promise<Array<{
  id: string; clase: 'SOLICITUD'|'DOCUMENTO'|'VOUCHER'|'DIGITALIZADO';
  nombreOriginal: string; tipoMime: string; tamanoBytes: number; incorporadoEn: Date; sha256: Buffer }>>;
expedientes.identidadParaHistorial(expedienteId): Promise<string | null>;      // «DNI 12345678»
archivos.crearSubidaMultiple(o: { maximoArchivos: number; envioMaximoMb: number;
                                  antesDelPrimerArchivo: (req, res) => Promise<void> }): RequestHandler;
archivos.subirTemporalDeEnvio(a: { id: string; nombreOriginal: string }, duenoEfimero: Buffer): Promise<AdjuntoTemporal>;
archivos.confirmarDeEnvio(temporalId: string, duenoEfimero: Buffer): Promise<ArchivoConfirmado>;
```

`consulta` usa `recepcion.archivos.crearSubidaMultiple` y `recepcion.expedientes` por su `index.ts` (ya los
tiene en `Pick<ModuloRecepcion, 'expedientes' | 'archivos'>`).

## 6. Reglas nuevas de dependency-cruiser (`backend/.dependency-cruiser.cjs`)

| Regla | De → A | Qué impide |
|---|---|---|
| `observaciones-sin-pares` | `src/modules/observaciones/` → `src/modules/(derivacion\|respuestas\|consulta\|reportes)/` | Que `observaciones` importe a un par: usa los puertos inyectados |
| `consulta-sin-observaciones` | `consulta` → `observaciones` | Que `consulta` deje de ser hoja o forme ciclo |
| `derivacion-sin-observaciones` | `derivacion` → `observaciones` | Idem |
| `recepcion-sin-observaciones` | `recepcion` → `observaciones` | Idem (la marca de solo lectura entra por puerto) |
| `respuestas-sin-observaciones` | `respuestas` → `observaciones` | Idem |
| (existente) `reportes-sin-modulos` y `nadie-importa-reportes` | — | Sin cambios; cubren a `observaciones` |

Las reglas existentes `dominio-puro`, `aplicacion-solo-dominio`, `presentacion-sin-infraestructura` y
`modulos-por-index` aplican al módulo nuevo sin cambios. Prueba: `npm run depcruise` (o el script del
proyecto) debe dar 0 violaciones.

## 7. Orden de montaje de rutas

```text
… recepcion.rutasPublicas → consulta.rutasPublicas (incluye /publico/seguimiento/subsanacion)
→ autenticacion → cambioContrasenaObligatorio
→ administracion, historial, recepcion, derivacion, respuestas, observaciones.rutas, reportes
```

La ruta pública de subsanación está **antes** de `autenticacion` y **no** lee la sesión.
