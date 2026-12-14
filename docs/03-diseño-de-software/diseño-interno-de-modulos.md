# Diseño interno de módulos

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes · **Backend:** Node.js + Express + TypeScript · **Módulo de referencia:** Derivación  
> **Enfoque arquitectónico:** Clean Architecture dentro de cada módulo del monolito modular  
> **Nivel C4:** 4 – Código · **Versión:** 1.2 (añade la funcionalidad 005: respuestas, consulta y archivo)

---

## 1. Propósito

Este documento describe **cómo se organiza el código dentro de un módulo** del backend. Tiene tres objetivos:

- que todos los módulos se construyan con la misma estructura;
- que las reglas del proceso documentario queden aisladas de la tecnología;
- que cualquier integrante del equipo sepa dónde va cada archivo y de qué puede depender.

Se usa **Derivación** como módulo de referencia; los demás módulos siguen la misma estructura. Las carpetas y los sufijos técnicos van en inglés (`domain/`, `.use-case.ts`) y los conceptos del negocio en español (`Derivacion`, `DerivarExpedienteUseCase`).

> **Estado de la implementación (2026-12-09)**: están implementadas las historias 1 a 4 (derivar el ingreso, bandeja y recepción, derivar desde un área con enviados y recorrido, y devolver). La **derivación múltiple (historia 5, T147 a T153; RN-10, FR-023 y FR-024) aún no está implementada**: el diseño la describe porque está aprobada, pero el código solo admite un destino por operación.

> **Cambios de la versión 1.2** (spec 005, `research.md` D1 a D13, ADR-016 y ADR-017): módulos nuevos `respuestas` y `consulta`, archivo del expediente dentro de `derivacion` y contadores de intentos en PostgreSQL; ver la sección 7. La **conformidad del voucher (historia 2, migración 013) no está implementada**: es la fase recortable y sigue pendiente.

> **Cambios de la versión 1.1** (spec 003, `research.md` D1 a D15): finalidad de cada derivación, devolución, estado DERIVADA, derivación múltiple, vista de enviados, acceso por expediente (ADR-015) y rutas `/api/v1/derivacion/*`. Los diagramas `img/*derivacion*.drawio.svg` se regeneran en una tarea de la 003 para que coincidan con este texto.

## 2. Estructura de carpetas

```text
src/
├── aplicacion.ts                              Junta los módulos (composición) y arma la app Express
├── shared/                                    Conexión a BD, unidad de trabajo, configuración, errores, middlewares
└── modules/
    └── derivacion/
        ├── domain/
        │   ├── derivacion.ts                  Entidad Derivacion, sus transiciones y reglas
        │   ├── estado-derivacion.ts           PENDIENTE_RECEPCION · RECIBIDA · DEVUELTA · DERIVADA
        │   ├── finalidad.ts                   ATENCION · CONOCIMIENTO
        │   ├── politica-derivacion.ts         Quién deriva, a cuántos destinos y con qué finalidad (reglas configurables)
        │   ├── situacion-expediente.ts        Derivaciones vigentes del expediente, para aplicar la política
        │   ├── acceso.ts                      ConsultaAcceso y Acceso: regla de acceso por expediente (ADR-015)
        │   ├── resumen-expediente.ts          DTO con los datos del expediente que entrega Recepción
        │   ├── derivacion.repository.ts       Puerto de persistencia (incluye bloquearExpediente)
        │   ├── consulta-expedientes.port.ts   Puerto hacia Recepción (resumen, revisión, marca de derivado)
        │   ├── consulta-areas.port.ts         Puerto hacia Administración (áreas activas y bloqueo de áreas)
        │   ├── consulta-personal.port.ts      Puerto hacia Administración (nombres de usuario y personal activo por área)
        │   ├── archivos.port.ts               Puerto hacia Recepción para el documento de derivación
        │   ├── registro-historial.port.ts     Puerto hacia Historial
        │   └── solicitud-firma.port.ts        Reservado para la firma (spec 006); sin implementación
        ├── application/
        │   ├── acceso-area.ts                         Auditoría de denegaciones (ACCESO_DENEGADO) y datos del usuario en sesión
        │   ├── vista-derivacion.ts                    Convierte derivaciones en la vista que entrega la API (con nombres)
        │   ├── preparar-derivacion.use-case.ts        Área sugerida, áreas activas y política vigente
        │   ├── derivar-expediente.use-case.ts         Ingreso, entre áreas y re-derivación de una devolución (la derivación múltiple, historia 5, aún no está implementada)
        │   ├── confirmar-recepcion.use-case.ts        Confirmar la recepción en la bandeja del área
        │   ├── devolver-derivacion.use-case.ts        Cerrar la original y crear la inversa en una transacción
        │   ├── consultar-bandeja.use-case.ts          Bandeja del área
        │   ├── consultar-enviados.use-case.ts         Derivaciones que salieron del área
        │   ├── consultar-derivacion.use-case.ts       Detalle de una derivación
        │   ├── consultar-expediente-area.use-case.ts  Datos del expediente para un área con derivación vigente
        │   ├── consultar-recorrido.use-case.ts        Recorrido del expediente entre áreas
        │   ├── descargar-documento-area.use-case.ts   Documentos del expediente para el área
        │   ├── subir-documento-derivacion.use-case.ts · descargar-documento-derivacion.use-case.ts
        │   └── *.command.ts                           Datos de entrada de cada caso de uso
        ├── infrastructure/
        │   ├── postgres-derivacion.repository.ts  PostgreSQL: bloqueo por expediente y UPDATE condicional
        │   ├── postgres-consulta-acceso.ts        crearConsultaAcceso(pool), solo lectura (ADR-015)
        │   ├── postgres-consulta-documentos.ts    crearConsultaDocumentos(pool): ruta y huella de los documentos de derivación para la verificación de Recepción (FR-033)
        │   ├── recepcion-expedientes.adapter.ts   Usa la API pública del módulo Recepción
        │   ├── recepcion-archivos.adapter.ts      Usa la API pública de Recepción para los archivos (ADR-012)
        │   ├── administracion-areas.adapter.ts    Usa la API pública del módulo Administración
        │   └── historial.adapter.ts               Usa la API pública del módulo Historial
        ├── presentation/
        │   ├── derivacion.controller.ts       Traduce HTTP ⇄ caso de uso
        │   ├── derivacion.routes.ts           Rutas /api/v1/derivacion/*
        │   └── derivacion.schema.ts           Validación de los datos de entrada
        ├── derivacion.module.ts               Raíz de composición del módulo
        └── index.ts                           API pública del módulo
```

La firma digital de la derivación (`firmar-derivacion.use-case.ts`, `firma.adapter.ts`) se agrega con la spec 006. En la 003 solo existe el puerto reservado `solicitud-firma.port.ts`, sin columnas ni rutas (FR-025).

| Archivo | Capa | Responsabilidad | Importa de |
|---|---|---|---|
| `derivacion.ts` | Dominio | Crear derivaciones válidas y cambiar su estado solo por las transiciones permitidas | Solo dominio |
| `estado-derivacion.ts` · `finalidad.ts` | Dominio | Definir los estados y las finalidades | Nada |
| `politica-derivacion.ts` · `situacion-expediente.ts` | Dominio | Decidir si un área puede derivar, a cuántos destinos y si ya hay una atención vigente | Solo dominio |
| `acceso.ts` | Dominio | Declarar la regla de acceso por expediente (`calcularAcceso`, `ConsultaAcceso`) que usan Derivación y, por un puerto, Recepción y Administración | Nada |
| `resumen-expediente.ts` | Dominio | Estructura de los datos del expediente que necesita el módulo | Nada |
| `derivacion.repository.ts` | Dominio | Declarar **qué** operaciones de persistencia necesita el módulo | `derivacion.ts` |
| `consulta-expedientes.port.ts` · `consulta-areas.port.ts` · `consulta-personal.port.ts` · `archivos.port.ts` · `registro-historial.port.ts` · `solicitud-firma.port.ts` | Dominio | Declarar **qué** necesita de otros módulos | Dominio |
| `*.use-case.ts` · `acceso-area.ts` · `vista-derivacion.ts` | Aplicación | Coordinar los pasos de cada acción dentro de la unidad de trabajo; registrar las denegaciones y armar la vista | Dominio |
| `*.command.ts` | Aplicación | Datos de entrada validados del caso de uso | Nada |
| `postgres-derivacion.repository.ts` · `postgres-consulta-acceso.ts` · `postgres-consulta-documentos.ts` | Infraestructura | Guardar y leer derivaciones en PostgreSQL; la consulta de acceso y la de documentos son de solo lectura | Dominio + driver de BD |
| `recepcion-*.adapter.ts` · `administracion-areas.adapter.ts` · `historial.adapter.ts` | Infraestructura | Traducir cada puerto a la API pública del módulo correspondiente | Dominio + `index.ts` del otro módulo |
| `derivacion.controller.ts` | Presentación | Leer la petición HTTP, invocar el caso de uso y responder | Aplicación |
| `derivacion.routes.ts` · `derivacion.schema.ts` | Presentación | Registrar las rutas en Express, exigir el rol y validar la entrada | Presentación |
| `derivacion.module.ts` | Composición | Crear las instancias concretas e inyectarlas | Todas las capas |
| `index.ts` | Composición | Exponer solo lo que otros módulos y `aplicacion.ts` pueden usar: `crearModuloDerivacion`, `crearConsultaAcceso` y `crearConsultaDocumentos` | `derivacion.module.ts`, `postgres-consulta-acceso.ts`, `postgres-consulta-documentos.ts` |

---

## 3. Capas del módulo y regla de dependencia

![Diagrama de paquetes del módulo Derivación](../../img/paquetes-modulo-derivacion.drawio.svg)

**Regla de dependencia:** el código solo puede importar hacia el centro (dominio). El dominio no conoce Express, PostgreSQL ni otros módulos.

| Capa | Contiene | Responsabilidad | Puede depender de | **No** puede depender de |
|---|---|---|---|---|
| **Dominio** | Entidades, enumeraciones, DTO, interfaces (puertos) | Reglas del proceso documentario que serían ciertas con cualquier tecnología | Nada externo | Aplicación, infraestructura, presentación, Express, `pg`, otros módulos |
| **Aplicación** | Casos de uso, comandos | Orquestar el flujo: qué paso va primero y qué hacer si falla | Dominio | Infraestructura, presentación, Express, `pg` |
| **Infraestructura** | Repositorios concretos, adaptadores hacia otros módulos | Implementar las interfaces del dominio con una tecnología o con la API pública de otro módulo | Dominio, librerías externas, `index.ts` de otros módulos | Aplicación, presentación, carpetas internas de otros módulos |
| **Presentación** | Controladores, rutas, esquemas de validación | Traducir HTTP a llamadas del caso de uso y viceversa | Aplicación | Infraestructura, base de datos |
| **Composición** | `derivacion.module.ts`, `index.ts` | Elegir implementaciones concretas, conectarlas y exponer la API pública | Todas | — |

> **Cómo comprobarlo en el código:** basta revisar los `import` de `domain/`. Si aparece `express`, `pg`, otro módulo o cualquier archivo de `infrastructure/`, la regla se rompió. En la CI, dependency-cruiser lo verifica de forma automática.

**Dependencias con otros módulos y sin ciclos (ADR-015).** Derivación importa los `index.ts` de Recepción, Administración e Historial. Recepción y Administración **no importan** Derivación: declaran su propio puerto (`AccesoDocumentos` en Recepción, `DerivacionesPendientesDeArea` en Administración, que cuenta solo las derivaciones que requieren acción: pendientes de recepción, o de atención recibidas; research D16, alcance **[PENDIENTE]** de validación) y `aplicacion.ts` les inyecta la `ConsultaAcceso` que crea `crearConsultaAcceso(pool)`. Lo mismo ocurre con la verificación periódica de documentos (FR-033 de 003): Recepción declara el puerto `DocumentosExternos` (ruta y huella de cada documento ajeno, solo lectura), Derivación lo entrega con `crearConsultaDocumentos(pool)` y `aplicacion.ts` lo inyecta; así los documentos de derivación se verifican y no se informan como huérfanos, sin que Recepción importe Derivación. Así la regla `sin-ciclos` sigue en verde.

---

## 4. Diagrama de clases

![Diagrama de clases del módulo Derivación](../../img/clases-modulo-derivacion.drawio.svg)

### 4.1 Notación UML utilizada

| Símbolo | Significado | Ejemplo en el diagrama |
|---|---|---|
| Línea continua con flecha abierta | Asociación: la clase guarda una referencia a la otra | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` |
| Línea discontinua con flecha abierta | Dependencia: la usa, la crea o la retorna, pero no la guarda | `DerivacionController` «crea» `DerivarExpedienteCommand` |
| Línea discontinua con triángulo hueco | Realización: implementa una interfaz | `PostgresDerivacionRepository` ▷ `RepositorioDerivaciones` |
| Nombre en cursiva + «interface» | Interfaz (contrato sin implementación) | `ConsultaExpedientes`, `RegistroHistorial`, `ConsultaAcceso` |
| `-` / `+` | Privado / público | `- estado`, `+ crear()` |

### 4.2 Reglas de negocio de la derivación

| ID | Regla | Estado |
|---|---|---|
| RN-01 | La derivación registra el expediente, el área de origen y de destino, el responsable, la fecha y hora, el documento o comunicación de derivación (opcional), las indicaciones, la **finalidad** y el estado. Ningún dato es modificable: solo cambia el estado (FR-004, FR-006). | [CONFIRMADO] Spec 003, decisión 3 |
| RN-02 | La derivación queda pendiente hasta que el área de destino confirma su recepción en su bandeja. | [CONFIRMADO] D-02, opción B |
| RN-03 | No se deriva un expediente al área de origen. | [CONFIRMADO] Spec 003, FR-007 |
| RN-04 | No se deriva un expediente archivado. | [POSPUESTA a la 005] En la 003 ningún expediente está archivado: no hay regla ni campo que lo represente |
| RN-05 | Toda derivación, recepción y devolución queda registrada en el historial del expediente, con su actor. | [CONFIRMADO] Constitución, principio I |
| RN-06 | **Finalidad**: cada derivación es para **atención** o para **conocimiento**, por destino. Solo las de atención pasan a atender y responder (spec 005) y a la verificación del voucher. El voucher y la constancia "recibido sin voucher" solo se muestran y se descargan con una derivación vigente de **atención**; con solo conocimiento, `403 VOUCHER_SOLO_ATENCION`. | [CONFIRMADO] Spec 003, decisión 4 y clarificación 4 |
| RN-07 | **Quién deriva**: Mesa de Partes al ingreso (con el área sugerida por el tipo de trámite, que puede cambiar), el área que tiene una derivación de atención RECIBIDA y Dirección como cualquier área. El área con una derivación de conocimiento deriva solo si FR-016 lo habilita. El Administrador del sistema no deriva. | [CONFIRMADO] Spec 003, decisiones 1 y 2 y clarificación 1A. FR-016 configurable **[PENDIENTE]** |
| RN-08 | **Estado DERIVADA**: cuando un área deriva para atención, su derivación de atención pasa a DERIVADA en la misma operación y el área deja de tener el expediente vigente. | [CONFIRMADO] Spec 003, FR-018 |
| RN-09 | **Devolución**: se cierra la derivación original como DEVUELTA y se crea otra en sentido contrario, marcada como devolución, con la misma finalidad y un **motivo obligatorio**. Se puede devolver antes o después de confirmar, sin límite. Cada destino se devuelve por separado. Mesa de Partes **no devuelve**: vuelve a derivar. | [CONFIRMADO] Spec 003, decisión 6, FR-019 a FR-022. "Mesa de Partes no devuelve": decisión del plan por el Principio V (research D10) |
| RN-10 | **Derivación múltiple**: solo para documentos de comunicación (clases configurables, FR-024), en una sola operación, con una finalidad por destino. Cada destino es independiente. Como máximo una atención vigente por expediente, salvo que FR-017 lo permita. | [CONFIRMADO] Spec 003, decisión 7. FR-017 y FR-024 configurables **[PENDIENTE]** |
| RN-11 | **Acceso**: un área ve los datos del administrado y los documentos solo mientras tiene una derivación vigente (PENDIENTE_RECEPCION o RECIBIDA) sobre el expediente. Mesa de Partes ve siempre los datos y el recorrido, pero descarga documentos solo si el expediente no está derivado o si tiene una devolución vigente. | [CONFIRMADO] Spec 003, FR-026 y clarificación B. ADR-015 |
| RN-12 | **Enviados**: el área de origen ve el estado de las derivaciones que envió (pendiente, recibida con quién y cuándo, devuelta, derivada), sin datos del administrado. | [CONFIRMADO] Spec 003, FR-031 |
| RN-13 | Derivar un ingreso virtual aún no revisado lo marca como revisado en la misma operación. | [CONFIRMADO] Spec 003, FR-032 |

**Reglas configurables** (variables `DERIVACION_*`, research D8). Sus valores iniciales están **[PENDIENTE]** de validación por el instituto:

| Requisito | Pregunta | Valor inicial |
|---|---|---|
| FR-015 | ¿El área que recibe para conocimiento debe confirmar la recepción? | Sí |
| FR-016 | ¿Puede derivar a su vez el área que recibió para conocimiento? | No |
| FR-017 | ¿Puede haber más de un área de atención vigente a la vez? | No |
| FR-024 | ¿Qué clases de documento admiten derivación múltiple? | Oficio, documento externo |
| FR-030 | ¿Debe el expediente tener todos sus documentos para derivar? | No (con "sí" el sistema no arranca hasta definir la regla) |

### 4.3 Estados de la derivación

Los valores técnicos son fijos; los nombres visibles están en `frontend/src/etiquetas-derivacion.ts` y son **[PENDIENTE]** de validación por el instituto (research D11).

| Desde | Hacia | Acción | Quién |
|---|---|---|---|
| — | PENDIENTE_RECEPCION | Derivar o devolver (crea la derivación) | Ver RN-07 y RN-09 |
| PENDIENTE_RECEPCION | RECIBIDA | Confirmar la recepción | Personal del área destino |
| PENDIENTE_RECEPCION o RECIBIDA | DEVUELTA | Devolver | Personal del área destino, salvo Mesa de Partes |
| RECIBIDA | DERIVADA | Derivar para atención desde el área | Personal del área destino |

DEVUELTA y DERIVADA son estados de cierre. Ninguna otra transición es posible: lo comprueban la entidad y, como defensa en profundidad, el disparador `derivacion.proteger_derivacion` (research D4). Los plazos de atención no forman parte de la 003 **[PENDIENTE]**, igual que si los docentes reciben derivaciones directamente **[PENDIENTE]**.

## 5. Flujo de ejecución: derivar expediente

![Diagrama de secuencia de derivar expediente](../../img/secuencia-derivar-expediente.drawio.svg)

| Paso | Origen → destino | Acción | Capa |
|---|---|---|---|
| 1 | Cliente web → `DerivacionController` | `POST /api/v1/derivacion/expedientes/{expedienteId}/derivaciones` con `Idempotency-Key` y uno o más destinos (hoy se admite uno solo: la derivación múltiple es la historia 5, pendiente) (`areaDestinoId`, `finalidad`, `indicaciones`) y un documento opcional. El usuario, su rol y su área los agrega el middleware de sesión | Presentación |
| 2 | `DerivacionController` → `DerivarExpedienteUseCase` | `ejecutar(cmd)` dentro de `uow.ejecutar(...)` (ADR-011) | Presentación → Aplicación |
| 3 | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` | `bloquearExpediente(expedienteId)`: `pg_advisory_xact_lock`, se libera al confirmar o revertir (research D2). Si la clave de idempotencia ya existe, devuelve el resultado registrado | Aplicación → Infraestructura |
| 4 | `DerivarExpedienteUseCase` → `ConsultaExpedientes` | `obtenerResumenPorId(id)` mediante la API pública de Recepción; si no existe: `404` | Aplicación → Dominio (interfaz) |
| 5 | `DerivarExpedienteUseCase` → `ConsultaAreas` | Áreas destino activas, mediante la API pública de Administración | Aplicación → Dominio (interfaz) |
| 6 | `DerivarExpedienteUseCase` → `PoliticaDerivacion` | Con la `SituacionExpediente` (derivaciones vigentes), decide si el usuario puede derivar (RN-07), cuántos destinos admite (RN-10) y qué derivación del área se cierra (RN-08). Si no tiene permiso: `403` + `ACCESO_DENEGADO`; si una regla lo impide: `409` | Aplicación → Dominio |
| 7 | `DerivarExpedienteUseCase` → `Derivacion` | `crear(...)` por cada destino, en estado `PENDIENTE_RECEPCION` (RN-01, RN-02) | Aplicación → Dominio |
| 8 | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` → PostgreSQL | `INSERT` de la operación y de cada derivación; si corresponde, `UPDATE … SET estado = 'DERIVADA' WHERE id = $1 AND estado = 'RECIBIDA'` de la derivación del área (si no afecta filas: `409 DERIVACION_CAMBIO_ESTADO`) | Aplicación → Infraestructura → BD |
| 9 | `DerivarExpedienteUseCase` → `ConsultaExpedientes` | Solo al ingreso: `marcarRevisadoSiFalta(id)` (RN-13) y `marcarDerivado(id)`; si ya estaba derivado: `409 EXPEDIENTE_YA_DERIVADO` | Aplicación → Recepción |
| 10 | `DerivarExpedienteUseCase` → `Archivos` | Si hay documento, `confirmar(temporalId)`: `link` del temporal al definitivo (ADR-012) | Aplicación → Recepción |
| 11 | `DerivarExpedienteUseCase` → `RegistroHistorial` | Un `EXPEDIENTE_DERIVADO` por destino (RN-05) y, si se adjuntó, `DOCUMENTO_DERIVACION_INCORPORADO` | Aplicación → Dominio (interfaz) |
| 12 | `DerivacionController` → Cliente web | `201 Created` con la operación y sus derivaciones | Presentación |

Los pasos 3 a 11 se ejecutan en **una misma transacción** de base de datos (ADR-011): si cualquiera falla, no queda nada guardado, ni la revisión del ingreso, ni el cierre de la derivación anterior, ni el evento.

### 5.1 Flujo de devolver una derivación

`POST /api/v1/derivacion/derivaciones/{derivacionId}/devolucion`, con `Idempotency-Key` y `motivo`, dentro de una sola transacción (research D3):

1. Se bloquea el expediente de la derivación.
2. La entidad valida que el usuario pertenece al área destino, que la derivación está vigente, que hay motivo y que el usuario no actúa como Mesa de Partes (RN-09).
3. Se registra la operación con su clave de idempotencia.
4. `UPDATE … SET estado = 'DEVUELTA' WHERE id = $1 AND estado IN ('PENDIENTE_RECEPCION','RECIBIDA')`. Si no afecta filas (otra persona confirmó o devolvió antes): `409 DERIVACION_CAMBIO_ESTADO` con el estado actual.
5. Se inserta la derivación inversa: origen y destino intercambiados, misma finalidad, `es_devolucion = true`, `devuelve_id` = la original.
6. Se registra `DERIVACION_DEVUELTA` con el motivo.

La confirmación de la recepción sigue el mismo patrón: bloqueo, `UPDATE` condicional de PENDIENTE_RECEPCION a RECIBIDA y evento `DERIVACION_RECIBIDA`. Si dos personas confirman a la vez, una gana y la otra recibe `409` con quién y cuándo confirmó.

### 5.2 Rutas del módulo

Todas bajo `/api/v1/derivacion/*`, con sesión, CSRF y los roles Operador de Mesa de Partes, Usuario de área y Dirección General. Detalle en `specs/003-derivacion-expedientes/contracts/openapi.yaml`.

| Ruta | Uso |
|---|---|
| `GET /expedientes/{id}/preparacion` · `POST /expedientes/{id}/derivaciones` · `POST /adjuntos` | Derivar (ingreso, entre áreas, múltiple) |
| `GET /derivaciones/{id}` · `POST /derivaciones/{id}/recepcion` · `POST /derivaciones/{id}/devolucion` | Detalle, confirmar y devolver una derivación |
| `GET /bandeja` · `GET /enviados` | Bandeja del área y enviados |
| `GET /expedientes/{id}` · `GET /expedientes/{id}/recorrido` · `GET /expedientes/{id}/documentos/{documentoId}` · `GET /operaciones/{id}/documento` | Datos, recorrido y documentos, sujetos a RN-11 |

> La ruta del diseño original, `/api/v1/expedientes/{codigo}/derivaciones`, se reemplaza: con varias derivaciones por expediente, confirmar y devolver actúan sobre **una derivación**, por su id (research D10).

## 6. Código de referencia

Los fragmentos son **extractos abreviados del código real** (contrastados el 2026-12-09 con
`backend/src/modules/derivacion/`). Se quitaron los comentarios, las importaciones y las
comprobaciones secundarias; la fuente de verdad es el código.

### 6.1 Dominio · entidad e interfaces

```ts
// domain/estado-derivacion.ts — nombres visibles [PENDIENTE] (frontend/src/etiquetas-derivacion.ts)
export type EstadoDerivacion = 'PENDIENTE_RECEPCION' | 'RECIBIDA' | 'DEVUELTA' | 'DERIVADA';

// domain/finalidad.ts   (RN-06)
export type Finalidad = 'ATENCION' | 'CONOCIMIENTO';
```

```ts
// domain/derivacion.ts — entidad inmutable: cada transición DEVUELVE una instancia nueva
export class Derivacion {
  readonly id!: string;
  readonly operacionId!: string;
  readonly expedienteId!: string;
  readonly areaOrigenId!: string;
  readonly areaDestinoId!: string;
  readonly areaSugeridaId!: string | null;
  readonly responsableId!: string;
  readonly indicaciones!: string;
  readonly finalidad!: Finalidad;
  readonly esDevolucion!: boolean;
  readonly devuelveId!: string | null;
  readonly derivaDesdeId!: string | null;
  readonly estado!: EstadoDerivacion;
  readonly recibidaEn!: Date | null;
  readonly cerradaEn!: Date | null;
  // … expedienteCodigo, responsableRol, creadaEn, recibidaPor, cerradaPor, cerradaPorDerivacionId …

  static desde(datos: DatosDerivacion): Derivacion;   // rehidratar desde la base
  static crear(n: { /* expediente, responsable, destino, finalidad, indicaciones, ahora … */ }): Derivacion;
  // crear: indicaciones de 1 a 2000 caracteres, finalidad válida y destino distinto del origen (RN-03)

  confirmarRecepcion(n: { areaId: string; usuarioId: string; en: Date }): Derivacion {   // RN-02
    if (n.areaId !== this.areaDestinoId) {
      throw new AccesoDenegadoError('Solo el personal del área de destino confirma la recepción.', 'NO_ES_AREA_DESTINO');
    }
    if (this.estado !== 'PENDIENTE_RECEPCION') throw new DerivacionCambioEstadoError(this.estado);   // 409
    return new Derivacion({ ...this, estado: 'RECIBIDA', recibidaEn: n.en, recibidaPor: n.usuarioId });
  }

  cerrarPorDerivacion(n: { /* área, usuario, derivación nueva, en */ }): Derivacion;   // RN-08: RECIBIDA → DERIVADA
  devolver(n: { usuario; motivo; derivacionNuevaId; operacionId; en }):                // RN-09
    { cerrada: Derivacion; devolucion: Derivacion };
  // devolver: Mesa de Partes lanza MesaPartesNoDevuelveError; sin motivo, DatosInvalidosError;
  // una derivación ya cerrada, DerivacionCambioEstadoError
}
```

```ts
// domain/derivacion.repository.ts — puerto de persistencia (abreviado)
export interface RepositorioDerivaciones {
  bloquearExpediente(expedienteId: string): Promise<void>;                   // candado por expediente (research D2)
  buscarOperacion(usuarioId: string, clave: string): Promise<OperacionRegistrada | null>;   // idempotencia
  deExpediente(expedienteId: string): Promise<DerivacionDelExpediente[]>;
  crearOperacion(operacion: Operacion): Promise<void>;
  insertar(derivacion: Derivacion): Promise<void>;
  insertarDocumento(documento: DocumentoDerivacion): Promise<void>;
  buscar(id: string): Promise<Derivacion | null>;
  /** UPDATE condicional: false si el estado ya no era `desde` (409). */
  cambiarEstado(derivacion: Derivacion, desde: EstadoDerivacion): Promise<boolean>;
  bandeja(filtros: FiltrosBandejaArea): Promise<{ elementos: Derivacion[]; total: number }>;
  enviados(filtros: FiltrosEnviados): Promise<{ elementos: EnviadoRegistrado[]; total: number }>;
  recorridoDe(expedienteId: string): Promise<Derivacion[]>;
  vigentesDeArea(expedienteId: string, areaId: string): Promise<Derivacion[]>;
  deOperacion(operacionId: string): Promise<Derivacion[]>;
  documentoDeOperacion(operacionId: string): Promise<DocumentoDerivacion | null>;
}
```

```ts
// domain/acceso.ts — ADR-015: única fuente de la regla de acceso por expediente
export interface Acceso {
  datos: boolean;
  documentos: boolean;
  voucher: boolean;                       // solo con una derivación vigente de ATENCION (RN-06)
  motivo: 'DERIVACION_VIGENTE' | 'SIN_DERIVACION_VIGENTE';
}

export function calcularAcceso(finalidades: readonly Finalidad[]): Acceso;

export interface ConsultaAcceso {
  tieneDerivacionVigente(expedienteId: string, areaId: string): Promise<boolean>;
  accesoDeArea(expedienteId: string, areaId: string): Promise<Acceso>;
  /** Para Administración (D16): PENDIENTE_RECEPCION de cualquier finalidad y RECIBIDA de atención. */
  contarPendientesDeAccion(areaId: string): Promise<number>;
}
```

### 6.2 Aplicación · caso de uso

```ts
// application/devolver-derivacion.use-case.ts (abreviado)
export class DevolverDerivacionUseCase {
  constructor(
    private readonly deps: {
      repositorio: RepositorioDerivaciones;                       // interfaz, no PostgreSQL
      areas: Pick<ConsultaAreas, 'obtener' | 'bloquearActivas'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;                                       // ADR-011
      reloj: Reloj;
    },
  ) {}

  async ejecutar(c: DevolverComando): Promise<ResultadoDevolver> {
    // las denegaciones (403) se registran en su propia transacción: quedan aunque se responda con error
    return this.deps.uow.ejecutar(async () => {
      const leida = await repositorio.buscar(c.derivacionId);
      if (!leida) throw derivacionNoEncontrada();
      await repositorio.bloquearExpediente(leida.expedienteId);
      const previa = await repositorio.buscarOperacion(c.usuario.id, c.claveIdempotencia);
      if (previa) return this.repetida(previa, c);                  // misma Idempotency-Key: 200, sin repetir

      const actual = (await repositorio.buscar(c.derivacionId)) ?? leida;
      const { cerrada, devolucion } = actual.devolver({ usuario: c.usuario, motivo: c.motivo, /* ids, en */ });
      const [origen] = await areas.bloquearActivas([devolucion.areaDestinoId]);
      if (!origen?.activa) throw new AreaInactivaError();            // D16, regla 4: 409 AREA_INACTIVA

      await repositorio.crearOperacion({ /* tipo: 'DEVOLUCION', usuario, clave */ });
      await repositorio.insertar(devolucion);
      if (!(await repositorio.cambiarEstado(cerrada, actual.estado))) {
        throw new DerivacionCambioEstadoError((await repositorio.buscar(c.derivacionId))?.estado ?? actual.estado);   // 409
      }
      await historial.registrar({ accion: 'DERIVACION_DEVUELTA', entidad: entidadDe(cerrada),
        detalle: { derivacionId: cerrada.id, devolucionId: devolucion.id, motivo: devolucion.indicaciones /* … */ } });
      return /* resultado con las vistas */;
    });                                                              // si algo falla, no queda nada
  }
}
```

### 6.3 Infraestructura · adaptador hacia otro módulo

```ts
// infrastructure/recepcion-expedientes.adapter.ts (abreviado)
import type { ModuloRecepcion } from '../../recepcion/index.js';   // solo el index.ts de Recepción

export class RecepcionExpedientesAdapter implements ConsultaExpedientes {
  constructor(
    private readonly expedientes: ModuloRecepcion['expedientes'],
    private readonly documentos: ModuloRecepcion['documentos'],
  ) {}

  async obtener(expedienteId: string): Promise<ResumenExpediente | null> {
    // Traduce el lenguaje de Recepción al lenguaje de Derivación.
    const r = await this.expedientes.obtenerResumenPorId(expedienteId);
    return r
      ? { id: r.id, codigo: r.codigo, canal: r.canal, areaDestinoId: r.areaDestinoId,
          claseDocumento: r.claseDocumento, revisadoEn: r.revisadoEn, derivadoEn: r.derivadoEn }
      : null;
  }
  // … además: detalleParaArea, resumenParaBandeja, descargar, revisión y marca de derivado …
}
```

### 6.4 Presentación · controlador

```ts
// presentation/derivacion.controller.ts (abreviado)
export class DerivacionController {
  constructor(private readonly d: { derivar: DerivarExpedienteUseCase; devolver: DevolverDerivacionUseCase; /* … */ }) {}

  derivar = async (req: Request, res: Response): Promise<void> => {
    const cuerpo = req.body as DerivarEntrada;
    const r = await this.d.derivar.ejecutar({
      expedienteId: expedienteDe(res),
      usuario: usuarioDe(req),                                       // id, rol y área: los agrega la sesión, no el body
      claveIdempotencia: res.locals.claveIdempotencia as string,     // obligatoria: 428 si falta
      destinos: cuerpo.destinos,                                     // hoy un solo destino (historia 5 pendiente)
      ...(cuerpo.desdeDerivacionId ? { desdeDerivacionId: cuerpo.desdeDerivacionId } : {}),
      ...(cuerpo.documentoTemporalId ? { documentoTemporalId: cuerpo.documentoTemporalId } : {}),
    });
    res.status(r.repetida ? 200 : 201).json({
      operacionId: r.operacionId,
      derivaciones: r.derivaciones.map(aJson),
      cerrada: r.cerrada ? aJson(r.cerrada) : null,
    });
  };
}
```

### 6.5 Raíz de composición y API pública

```ts
// derivacion.module.ts (abreviado)
export interface DependenciasDerivacion {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  recepcion: Pick<ModuloRecepcion, 'expedientes' | 'documentos' | 'archivos'>;
  areas: Pick<ConsultaAreas, 'obtener' | 'listarActivas' | 'bloquearActivas'>;
  usuarios: Pick<ConsultaUsuarios, 'nombresDeUsuario' | 'activosPorArea'>;
  politica: ConfigDerivacion;
  requerirRol?: RequerirRol;          // sin él no hay rutas
  subida: RequestHandler;             // multer de Recepción, para POST /derivacion/adjuntos
  reloj?: Reloj;
}

export function crearModuloDerivacion(deps: DependenciasDerivacion) {
  const repositorio = new PostgresDerivacionRepository(deps.pool);
  const expedientes = new RecepcionExpedientesAdapter(deps.recepcion.expedientes, deps.recepcion.documentos);
  const archivos = new RecepcionArchivosAdapter(deps.recepcion.archivos);
  const areas = new AdministracionAreasAdapter(deps.areas);
  const personal = new AdministracionPersonalAdapter(deps.usuarios);
  const historial = new HistorialAdapter(deps.historial);
  const politica = new PoliticaDerivacion({ /* variables DERIVACION_* (research D8) */ });
  // … PrepararDerivacion, DerivarExpediente, ConfirmarRecepcion, DevolverDerivacion, bandeja, enviados,
  //   recorrido, consultas y descargas, cada uno con sus puertos …
  return { rutas: deps.requerirRol ? crearRutasDerivacion({ controlador, requerirRol: deps.requerirRol, subida: deps.subida }) : Router() };
}
export type ModuloDerivacion = ReturnType<typeof crearModuloDerivacion>;
```

```ts
// index.ts — lo único que otros módulos y src/aplicacion.ts pueden importar
export { crearModuloDerivacion } from './derivacion.module.js';
export type { DependenciasDerivacion, ModuloDerivacion } from './derivacion.module.js';
export { crearConsultaAcceso } from './infrastructure/postgres-consulta-acceso.js';         // ADR-015
export { crearConsultaDocumentos } from './infrastructure/postgres-consulta-documentos.js'; // FR-033
export type { Acceso, ConsultaAcceso } from './domain/acceso.js';
```

---

## 7. Funcionalidad 005: respuestas, consulta y archivo

Dos módulos nuevos con la misma estructura (`domain`, `application`, `infrastructure`, `presentation`, `*.module.ts`, `index.ts`) y una ampliación de Derivación. Ningún módulo importa a otro salvo por su `index.ts`; donde habría un ciclo, `aplicacion.ts` inyecta el puerto (ADR-015). No hay contenedores ni dependencias nuevas.

### 7.1 Módulo `respuestas`

| Elemento | Capa | Responsabilidad |
|---|---|---|
| `Respuesta`, `DocumentoRespuesta` | Dominio | Respuesta inmutable (texto de 1 a 5000 caracteres; una corrección es otra respuesta que referencia a la anterior con `corrigeId`) y sus documentos |
| `PoliticaRespuesta` | Dominio | Quién responde: rol Usuario de área o Dirección General con una derivación de **atención** recibida; un área sin competencia recibe `403` aunque el expediente esté archivado; archivado da `409 EXPEDIENTE_ARCHIVADO` |
| `RegistrarRespuestaUseCase` · `PrepararRespuestaUseCase` · `SubirDocumentoRespuestaUseCase` · `ListarRespuestasUseCase` · `DescargarDocumentoRespuestaUseCase` | Aplicación | Responder (bajo el bloqueo del expediente, con evento de historial y aviso encolado en la misma transacción), preparar el diálogo, subir adjuntos temporales, listar y descargar |
| Puertos: `CompuertaExpediente`, `ConsultaExpedientes`, `ArchivosRespuesta`, `Notificador`, `RegistroHistorial`, `AccesoDeArea`, `RespuestaRepository` | Dominio | Contratos que el módulo necesita; los implementan adaptadores |
| `PostgresRespuestaRepository`, `PostgresDocumentosRespuesta`, `PostgresRespuestasDelArea`, `PostgresRespuestasPublicas` | Infraestructura | Esquema `respuestas` (migración 010, solo inserción con disparadores). `crearRespuestasPublicas` entrega a `consulta` hechos neutros; `crearDocumentosRespuesta` aporta a Recepción la ruta y la huella para la verificación periódica |
| `RecepcionExpedientesAdapter` · `RecepcionArchivosAdapter` · `NotificacionesAdapter` · `HistorialAdapter` | Infraestructura | Usan la API pública de Recepción, Notificaciones e Historial; los documentos de respuesta se guardan por el almacén de Recepción (enlace, 0440, SHA-256; ADR-012) |
| `RespuestasController`, `respuestas.routes`, `respuestas.schema` | Presentación | Rutas `/api/v1/respuestas/*` |

Rutas: `GET /respuestas/expedientes/{id}/preparacion`, `POST /respuestas/adjuntos`, `POST` y `GET /respuestas/expedientes/{id}/respuestas` y `GET /respuestas/expedientes/{id}/respuestas/{respuestaId}/documentos/{documentoId}`.

### 7.2 Módulo `consulta` (público, sin cuenta)

Es una hoja: ningún módulo lo importa; solo `aplicacion.ts` lo compone.

| Elemento | Capa | Responsabilidad |
|---|---|---|
| `calcularEstado`, `areaActualId` | Dominio | El estado **no se guarda**: se calcula al consultar con la precedencia Archivado > Respondido > En trámite > Recibido, a partir de hechos neutros de Recepción, Derivación y Respuestas (D6) |
| `TextosPublicos` | Dominio | Único lugar con el lenguaje del administrado (nombres de estados y recorrido, y los dos mensajes de error fijos); los nombres siguen **[PENDIENTE]** de validación |
| `PoliticaIntentos`, `Origen`, `Credenciales` | Dominio | Regla «reservar antes de verificar», normalización del origen (IPv6 agrupado por /64) y forma del código y la clave |
| `ConsultarSeguimientoUseCase` · `DescargarDocumentoRespuestaUseCase` · `LimpiarContadoresUseCase` | Aplicación | Consultar con respuestas indistinguibles (ADR-016), descargar solo documentos de respuesta del propio expediente y limpiar contadores vencidos |
| Puertos: `ContadoresDeIntentos`, `VerificadorClave`, `ExpedientesPublicos`, `SeguimientoPublico`, `RespuestasPublicas`, `NombresDeAreas`, `LecturaVerificada`, `RegistroHistorial` | Dominio | Contratos del consumidor |
| `PostgresContadoresIntentos` | Infraestructura | Contadores por código y por origen en el esquema `consulta` (migración 011). Cada llamada es una sentencia atómica **fuera de la unidad de trabajo** (reservar, verificar, devolver); solo se guarda un HMAC del código y del origen (`huella-hmac`) (ADR-017) |
| `Argon2VerificadorClave`, `AutenticadorConsulta` (aplicación: reserva, verifica y devuelve) | Infraestructura | Verificación Argon2id; con un código inexistente se verifica contra un hash simulado para igualar el trabajo. Es la duplicación deliberada de un adaptador pequeño a cambio de no importar Recepción desde el dominio |
| `PgbossTareasConsulta` | Infraestructura | Tarea periódica de limpieza (`CONSULTA_LIMPIEZA_CRON`) |
| Adaptadores a Recepción, Derivación, Respuestas, Administración e Historial | Infraestructura | Usan solo los `index.ts` de esos módulos |
| `ConsultaController`, `consulta.routes`, `consulta.schema`, `origen.middleware` | Presentación | `POST /api/v1/publico/seguimiento` y `POST /api/v1/publico/seguimiento/documentos/{documentoId}` (la clave va en el cuerpo, nunca en la URL), con `Cache-Control: no-store`; `req.ip` con `trust proxy` = 1 detrás de Caddy |

### 7.3 Archivo dentro de `derivacion`

| Elemento | Capa | Responsabilidad |
|---|---|---|
| `ArchivoExpediente` | Dominio | Acto inmutable de archivar (motivo, quién, área, título, fecha); se inserta una sola vez en `derivacion.archivo_expediente` (migración 012); no hay reapertura |
| `PoliticaArchivo` | Dominio | Un área archiva con una atención recibida y sin derivaciones suyas pendientes de recepción (opcionalmente exige haber respondido: `ARCHIVO_EXIGE_RESPUESTA`, valor inicial no); Mesa de Partes solo archiva un expediente por derivar o una devolución recibida; el motivo es obligatorio (hasta 2000 caracteres) |
| `SituacionExpediente` | Dominio | Gana `archivado`, que se lee bajo el bloqueo del expediente |
| `CompuertaExpediente` | Dominio | Puerto que `respuestas` consume: dice si el área tiene la atención vigente, si es solo conocimiento y si está archivado (`crearCompuertaExpediente`) |
| `SeguimientoPublico` | Dominio | Hechos neutros de derivación y de archivo que consume `consulta` (`crearSeguimientoPublico`) |
| `ArchivarExpedienteUseCase` · `PrepararArchivoUseCase` · `ConsultarArchivadosUseCase` | Aplicación | Archivar con `Idempotency-Key`, preparar el diálogo y listar archivados (Mesa de Partes ve todos; un área, donde participó) |
| `PostgresCompuertaExpediente`, `PostgresSeguimiento` | Infraestructura | Implementan los puertos anteriores sobre las tablas de Derivación |
| Rutas | Presentación | `GET /derivacion/expedientes/{id}/archivo/preparacion`, `POST /derivacion/expedientes/{id}/archivo` y `GET /derivacion/archivados` |

**Solo lectura**: una marca de una sola escritura (`archivada_en` en la derivación; `archivado_en` y `archivado_por` en el expediente) es la única excepción a la inmutabilidad de 003. Derivar, confirmar la recepción y devolver se niegan con `409 EXPEDIENTE_ARCHIVADO` dentro del bloqueo existente; la bandeja y los enviados agregan el predicado `archivada_en IS NULL` (con el índice parcial recreado por la migración 012); `ConsultaAcceso` gana `archivado` sin cambiar el significado de los demás campos.

### 7.4 Flujos

**Responder**: `POST /respuestas/expedientes/{id}/respuestas` → `RegistrarRespuestaUseCase` bloquea el expediente → lee `CompuertaExpediente` → `PoliticaRespuesta` (`403`/`409`) → inserta la respuesta y sus documentos → registra el evento en `Historial` → encola el aviso `AVISO_RESPUESTA` (si el expediente tiene correo), todo en una transacción; si falla el evento, no se aplica. Un fallo posterior del correo no afecta a la respuesta.

**Consultar**: `POST /publico/seguimiento` → `origen.middleware` obtiene el origen → `ContadoresDeIntentos.reservar` por código y por origen (sentencia autónoma) → si está bloqueado, `429` con el mensaje fijo y un solo evento por bloqueo → verificación Argon2id (real o contra un hash simulado) → si no coincide, el mismo `401` con el mensaje fijo → si coincide, `devolver` la reserva, leer hechos de Recepción, Derivación y Respuestas, calcular estado y área actual, armar el recorrido y registrar el evento de consulta. La forma de la respuesta es la misma para código inexistente y clave incorrecta.

**Archivar**: `POST /derivacion/expedientes/{id}/archivo` con `Idempotency-Key` → bloqueo del expediente → `PoliticaArchivo` (`403`/`409`) → inserta `archivo_expediente`, fija la marca una vez en las derivaciones y en el expediente y registra el evento, en una transacción. Si archivar y derivar compiten, el bloqueo decide: una gana y la otra recibe `409`.

### 7.5 Configuración y límites

Variables validadas con `zod` en `shared/config.ts`: `CONSULTA_CODIGO_INTENTOS` (5), `CONSULTA_CODIGO_VENTANA_MINUTOS` (15), `CONSULTA_CODIGO_BLOQUEO_MINUTOS` (15), `CONSULTA_ORIGEN_INTENTOS` (20), `CONSULTA_ORIGEN_VENTANA_MINUTOS` (60), `CONSULTA_ORIGEN_BLOQUEO_MINUTOS` (60), `CONSULTA_LIMPIEZA_CRON`, `RESPUESTA_COMPETENCIA`, `RESPUESTA_EXIGE_CONFORMIDAD` (solo `false` mientras no exista la conformidad), `ARCHIVO_EXIGE_RESPUESTA` (`false`) y `RESPUESTA_AVISO_URL`. Los valores entre paréntesis son los iniciales; las reglas marcadas **[PENDIENTE]** en la especificación siguen siendo configurables.

---

## 8. Funcionalidad 007: reportes de expedientes

Un módulo nuevo, `reportes`, con la misma estructura (`domain`, `application`, `infrastructure`, `presentation`, `reportes.module.ts`, `index.ts`). Es una **hoja**: ningún módulo lo importa y él no importa de ningún otro, ni siquiera su `index.ts` (regla `reportes-sin-modulos` de dependency-cruiser). Lo ajeno le llega por puertos que `aplicacion.ts` inyecta. No tiene tablas ni migraciones. Su único acoplamiento a esquemas ajenos es el SQL de solo lectura de `infrastructure/postgres-lectura-de-conteos.ts` (excepción a la regla 3 del C4 nivel 3, ADR-018).

### 8.1 Capas

| Elemento | Capa | Responsabilidad |
|---|---|---|
| `Periodo` (`crearPeriodo`, `instantesEnLima`) | Dominio | Día, mes o año con su valor validado (año de 2000 a 2100) y el rango de instantes de la hora de Lima que le corresponde |
| `Alcance` (`alcance-tipos.ts`) y `alcanceDe` (`alcance.ts`) | Dominio | `alcanceDe(usuario, filtros)` es una función pura y **la única tabla de permisos** del reporte: Operador = todo el sistema o un área por filtro; Usuario de área y Dirección General = su área de sesión (un `areaId` enviado se rechaza con 400 `FILTRO_NO_PERMITIDO`, no se ignora); Administrador = todo el sistema (sin `areaId`) (ADR-021) |
| `estado-reporte` (`estadoDesdeHechos`, `esPendiente`, `ConteoPorHechos`) | Dominio | Convierte las 8 combinaciones de hechos en los 4 estados con la precedencia Archivado > Respondido > En trámite > Recibido; «Pendientes» agrupa Recibido y En trámite |
| `Reporte` (`conteosDesdeFilas`, `AVISO_ESTADO_ACTUAL`) | Dominio | Total, conteo por estado, pendientes, alcance, periodo, fecha de generación y el aviso de que los estados son los actuales |
| `informe-lineas` (`DatosDelInforme`, `lineasDelInforme`) | Dominio | Las líneas de texto del informe PDF, sin tecnología de PDF |
| Puertos `LecturaDeConteos`, `NombresDeAreas`, `RegistroHistorial`, `GeneradorInformeReporte` | Dominio | Contratos que el módulo necesita (`domain/puertos.ts`) |
| `ConsultarReporteUseCase` | Aplicación | Resuelve el nombre del área antes de leer (un área inexistente pedida por el Operador es 404), pide los conteos y arma el `Reporte`; el filtro de estado es solo de presentación |
| `GenerarInformeUseCase` | Aplicación | Genera el informe: solo el Operador; reutiliza `ConsultarReporteUseCase`; registra el evento y, solo si se registró, genera el PDF |
| `PostgresLecturaDeConteos` | Infraestructura | Una sola sentencia `SELECT` en `BEGIN READ ONLY` con el rol de la aplicación (ADR-019); filtra por rango sobre `recibido_en` (ADR-020); el alcance por área es una semiunión sobre `derivacion.derivacion` para contar una vez cada expediente |
| `InformePdf` | Infraestructura | Adaptador del puerto `GeneradorInformeReporte` con `@cantoo/pdf-lib` (ADR-022) |
| `ReportesController`, `InformeController`, `reportes.routes`, `reportes.informe.routes`, `reportes.schemas`, `reportes.mapper` | Presentación | `GET /api/v1/reportes/expedientes` y `GET /api/v1/reportes/expedientes/informe`; el informe responde con `attachment` y `no-store` |
| `crearModuloReportes` (`reportes.module.ts`) | Composición | Arma lectura, casos de uso y rutas; el informe se monta solo si `aplicacion.ts` inyecta `historial` e `institucion` (enganche reversible) |

### 8.2 Flujo de consulta

`GET /reportes/expedientes` → autenticación y cambio de contraseña obligatorio → `requerirRol` (los cuatro roles; otro rol recibe 403 y queda `ACCESO_DENEGADO`) → esquema de filtros (periodo, valor, estado, `areaId`) → `alcanceDe` decide el alcance con el rol y el área **de la sesión** → `ConsultarReporteUseCase` resuelve el nombre del área, llama a `LecturaDeConteos.contarPorHechos` (una sola instantánea) → `estadoDesdeHechos` agrupa por estado → respuesta 200 con los cuatro estados, el total, «Pendientes» y el aviso de estado actual. Ver el reporte **no** genera evento de historial (FR-016).

### 8.3 Flujo del informe PDF

`GET /reportes/expedientes/informe` → `requerirRol('OPERADOR_MESA_PARTES')` (otro rol: 403 `ACCESO_DENEGADO`, antes de validar los filtros) → esquema de filtros (inválidos: 400) → `GenerarInformeUseCase`: **1.** conteos (misma consulta que la pantalla) → **2.** evento `REPORTE_EXPEDIENTES_GENERADO` por `RegistroHistorial`, con una espera máxima de 5 s (configurable); si el historial rechaza o no responde, `AuditoriaNoDisponibleError` → 503 `AUDITORIA_NO_DISPONIBLE` y **no hay PDF** → **3.** `GeneradorInformeReporte.generar` produce el PDF → respuesta con `Content-Disposition: attachment` y `Cache-Control: no-store`. El evento va antes del PDF (ADR-022): si el historial solo estaba lento, el evento puede entrar después y quedar sin PDF (auditoría de más, no de menos).

### 8.4 Qué sigue pendiente

El significado de «atendidos» (RF35) y los permisos del Administrador frente a la HU21 son **[PENDIENTE] con el docente**; los permisos viven en una sola función (`alcanceDe`) para que cambiarlos sea editar ese archivo y su prueba.

---

## 9. Funcionalidad 004: observación y subsanación

Un módulo nuevo, `observaciones`, con la misma estructura (`domain`, `application`, `infrastructure`, `presentation`, `observaciones.module.ts`, `index.ts`), más cambios **aditivos** en Recepción y Consulta. No es una hoja (Consulta y Recepción leen sus hechos por puertos que `aplicacion.ts` inyecta), pero ningún módulo la importa y ella no importa a Derivación, Respuestas, Consulta ni Reportes (cinco reglas de dependency-cruiser). Las clases están en `04-modelo-c4/Nivel4-DiagramadeCodigo.md`, sección 3.2.

### 9.1 Capas

| Capa | Contiene |
|---|---|
| Dominio | `Observacion` (motivo de 1 a 2000 caracteres), `PoliticaObservacion` (copia de `PoliticaRespuesta`), `documento-version.ts` (versiones vigentes y reemplazos) y los puertos del módulo |
| Aplicación | `PrepararObservacionUseCase`, `RegistrarObservacionUseCase`, `ListarObservacionesUseCase`, `SubsanarExpedienteUseCase` y `DescargarDocumentoSubsanacionUseCase` |
| Infraestructura | Repositorio del esquema `observaciones` (migración 013, tres tablas de solo anexado), lecturas de solo lectura (`crearObservacionesPublicas`, `crearDocumentosSubsanacion`, `crearCondicionObservado`) y adaptadores a Recepción, Notificaciones e Historial |
| Presentación | Rutas `/api/v1/observaciones/*` del personal; la subsanación pública vive en Consulta (`POST /api/v1/publico/seguimiento/subsanacion`) |

### 9.2 Patrón: sección crítica por expediente

Observar y subsanar toman primero el bloqueo del expediente con `bloquear(expedienteId)`, que **se añadió** a `CompuertaExpediente` de Derivación (`pg_advisory_xact_lock` sobre `derivacion:<id>`, la misma clave que usan derivar, devolver, responder y archivar). Dentro del bloqueo se lee el estado, se aplica la regla y se escribe; así dos observaciones, o dos reemplazos del mismo documento, no pasan a la vez (exactamente una prospera). El bloqueo es la primera defensa; los disparadores y los `UNIQUE` de la migración 013 son la segunda (ADR-027).

### 9.3 Patrón: condición leída por puerto

«Observado» no se guarda en el expediente ni cambia el estado público: se **lee** de las observaciones. Cada consumidor declara su propio puerto y `aplicacion.ts` lo cumple con una consulta de solo lectura de `observaciones` (ADR-028). En la entrega, Consulta lee la observación vigente por `ObservacionesPublicas`. El puerto `CondicionObservado` y `crearCondicionObservado(pool)` existen, pero **ninguna bandeja ni pantalla de Mesa de Partes lo usa todavía** (fases E1 y E3 no implementadas).

### 9.4 Flujos

**Observar**: `POST /observaciones/expedientes/{id}/observaciones` con `Idempotency-Key` → bloqueo del expediente → `PoliticaObservacion` (`403` con `ROL_SIN_PERMISO`, `SOLO_CONOCIMIENTO` o `SIN_ATENCION_VIGENTE`; `409 EXPEDIENTE_ARCHIVADO` u `OBSERVACION_YA_VIGENTE`) → inserta la observación → programa el aviso `AVISO_OBSERVACION` (sin motivo ni clave) y registra `OBSERVACION_REGISTRADA`, en una transacción. Sin correo: `SIN_CORREO`. Si el envío falla después, la observación sigue vigente y el aviso queda `FALLIDO`.

**Subsanar**: ver la secuencia de `Nivel4-DiagramadeCodigo.md`. La autenticación con código y clave ocurre **antes del primer archivo** (ADR-025); los archivos usan el volumen y el validador de Recepción con un dueño efímero (ADR-026); todo o nada.

**Descargar una versión**: el evento se registra **antes** de entregar el archivo; con el historial caído, `503 AUDITORIA_NO_DISPONIBLE` y ningún archivo (ADR-030).

### 9.5 Configuración y límites

`SUBSANACION_MAX_ARCHIVOS` (10; rango de 1 a 20) es un límite técnico, no una regla institucional. El aviso usa la misma dirección que el de respuestas (`RESPUESTA_AVISO_URL`). En Caddy, `SUBSANACION_MAXIMO_CUERPO` (32 MiB) limita el cuerpo de la ruta de subsanación.

### 9.6 Qué sigue pendiente

La competencia por tipo de trámite (D-03) y los siete pendientes de la spec 004 son **[PENDIENTE] con el docente**. No hay reenvío manual del aviso, historial de observaciones anteriores en pantalla ni marca «observado» en las bandejas (ver `specs/004-observacion-subsanacion/validacion.md`).
