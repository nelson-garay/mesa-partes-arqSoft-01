# Diseño interno de módulos

> **Proyecto:** Sistema de Gestión Documentaria – Mesa de Partes · **Backend:** Node.js + Express + TypeScript · **Módulo de referencia:** Derivación  
> **Enfoque arquitectónico:** Clean Architecture dentro de cada módulo del monolito modular  
> **Nivel C4:** 4 – Código · **Versión:** 1.0

---

## 1. Propósito

Este documento describe **cómo se organiza el código dentro de un módulo** del backend. Tiene tres objetivos:

- que todos los módulos se construyan con la misma estructura;
- que las reglas del proceso documentario queden aisladas de la tecnología;
- que cualquier integrante del equipo sepa dónde va cada archivo y de qué puede depender.

Se usa **Derivación** como módulo de referencia; los demás módulos siguen la misma estructura. Las carpetas y los sufijos técnicos van en inglés (`domain/`, `.use-case.ts`) y los conceptos del negocio en español (`Derivacion`, `DerivarExpedienteUseCase`).

## 2. Estructura de carpetas

```text
src/
├── main.ts                                    Junta los módulos y arranca el servidor
├── shared/                                    Conexión a BD, errores comunes, middlewares
└── modules/
    └── derivacion/
        ├── domain/
        │   ├── derivacion.ts                  Entidad Derivacion y sus reglas
        │   ├── estado-derivacion.ts           Enumeración EstadoDerivacion
        │   ├── resumen-expediente.ts          DTO con los datos del expediente que entrega Recepción
        │   ├── derivacion.repository.ts       Interfaz (puerto) de persistencia
        │   ├── consulta-expedientes.port.ts   Interfaz para consultar expedientes
        │   ├── consulta-areas.port.ts         Interfaz para consultar áreas
        │   ├── registro-historial.port.ts     Interfaz para registrar actuaciones
        │   └── solicitud-firma.port.ts        Interfaz para solicitar la firma
        ├── application/
        │   ├── derivar-expediente.use-case.ts     Caso de uso DerivarExpediente
        │   ├── derivar-expediente.command.ts      Datos de entrada del caso de uso
        │   ├── confirmar-recepcion.use-case.ts    Caso de uso ConfirmarRecepcion
        │   └── firmar-derivacion.use-case.ts      Caso de uso FirmarDerivacion
        ├── infrastructure/
        │   ├── postgres-derivacion.repository.ts  Implementación con PostgreSQL
        │   ├── recepcion-expedientes.adapter.ts   Usa la API pública del módulo Recepción
        │   ├── administracion-areas.adapter.ts    Usa la API pública del módulo Administración
        │   ├── historial.adapter.ts               Usa la API pública del módulo Historial
        │   └── firma.adapter.ts                   Usa la API pública del módulo Firma
        ├── presentation/
        │   ├── derivacion.controller.ts       Traduce HTTP ⇄ caso de uso
        │   ├── derivacion.routes.ts           Rutas /api/v1/expedientes/{codigo}/derivaciones
        │   └── derivacion.schema.ts           Validación de los datos de entrada
        ├── derivacion.module.ts               Raíz de composición del módulo
        └── index.ts                           API pública del módulo
```

| Archivo | Capa | Responsabilidad | Importa de |
|---|---|---|---|
| `derivacion.ts` | Dominio | Crear derivaciones válidas y cambiar su estado | Solo dominio |
| `estado-derivacion.ts` | Dominio | Definir los estados posibles de la derivación | Nada |
| `resumen-expediente.ts` | Dominio | Estructura de los datos del expediente que necesita el módulo | Nada |
| `derivacion.repository.ts` | Dominio | Declarar **qué** operaciones de persistencia necesita el módulo | `derivacion.ts` |
| `consulta-expedientes.port.ts` | Dominio | Declarar **qué** necesita saber del expediente | `resumen-expediente.ts` |
| `consulta-areas.port.ts` · `registro-historial.port.ts` · `solicitud-firma.port.ts` | Dominio | Declarar **qué** necesita de otros módulos | Nada |
| `derivar-expediente.use-case.ts` | Aplicación | Coordinar los pasos de la derivación | Dominio |
| `derivar-expediente.command.ts` | Aplicación | Datos de entrada validados del caso de uso | Nada |
| `postgres-derivacion.repository.ts` | Infraestructura | Guardar y leer derivaciones en PostgreSQL | Dominio + driver de BD |
| `recepcion-expedientes.adapter.ts` | Infraestructura | Traducir `obtenerResumen()` a la API pública de Recepción | Dominio + `modules/recepcion/index.ts` |
| `administracion-areas.adapter.ts` · `historial.adapter.ts` · `firma.adapter.ts` | Infraestructura | Traducir cada interfaz a la API pública del módulo correspondiente | Dominio + `index.ts` del otro módulo |
| `derivacion.controller.ts` | Presentación | Leer la petición HTTP, invocar el caso de uso y responder | Aplicación |
| `derivacion.routes.ts` · `derivacion.schema.ts` | Presentación | Registrar las rutas en Express y validar la entrada | Presentación |
| `derivacion.module.ts` | Composición | Crear las instancias concretas e inyectarlas | Todas las capas |
| `index.ts` | Composición | Exponer solo lo que otros módulos y `main.ts` pueden usar | `derivacion.module.ts` |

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

---

## 4. Diagrama de clases

![Diagrama de clases del módulo Derivación](../../img/clases-modulo-derivacion.drawio.svg)

### 4.1 Notación UML utilizada

| Símbolo | Significado | Ejemplo en el diagrama |
|---|---|---|
| Línea continua con flecha abierta | Asociación: la clase guarda una referencia a la otra | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` |
| Línea discontinua con flecha abierta | Dependencia: la usa, la crea o la retorna, pero no la guarda | `DerivacionController` «crea» `DerivarExpedienteCommand` |
| Línea discontinua con triángulo hueco | Realización: implementa una interfaz | `PostgresDerivacionRepository` ▷ `RepositorioDerivaciones` |
| Nombre en cursiva + «interface» | Interfaz (contrato sin implementación) | `ConsultaExpedientes`, `RegistroHistorial` |
| `-` / `+` | Privado / público | `- estado`, `+ crear()` |

### 4.2 Reglas de negocio de la derivación

| ID | Regla | Estado |
|---|---|---|
| RN-01 | La derivación registra el expediente, el área de origen y de destino, el responsable, la fecha y hora, el motivo o las indicaciones y el estado. | [CONFIRMADO] Prompt maestro 3.5 |
| RN-02 | La derivación queda pendiente hasta que el área de destino confirma su recepción en su bandeja. | [CONFIRMADO] D-02, opción B |
| RN-03 | No se deriva un expediente al área de origen. | [PROPUESTA] Se valida con `/speckit.clarify` |
| RN-04 | No se deriva un expediente archivado. | [PROPUESTA] Se valida con `/speckit.clarify` |
| RN-05 | Toda derivación queda registrada en el historial del expediente. | [CONFIRMADO] Constitución, principio I |

## 5. Flujo de ejecución: derivar expediente

![Diagrama de secuencia de derivar expediente](../../img/secuencia-derivar-expediente.drawio.svg)

| Paso | Origen → destino | Acción | Capa |
|---|---|---|---|
| 1 | Cliente web → `DerivacionController` | `POST /api/v1/expedientes/{codigo}/derivaciones` con `areaDestinoId` y `motivo`; el usuario y su área los agrega el middleware de sesión | Presentación |
| 2 | `DerivacionController` → `DerivarExpedienteUseCase` | `ejecutar(cmd)` | Presentación → Aplicación |
| 3 | `DerivarExpedienteUseCase` → `ConsultaExpedientes` | `obtenerResumen(codigo)` mediante la API pública de Recepción; si no existe: `404` | Aplicación → Dominio (interfaz) |
| 4 | `DerivarExpedienteUseCase` → `ConsultaAreas` | `existe(areaDestinoId)` mediante la API pública de Administración | Aplicación → Dominio (interfaz) |
| 5 | `DerivarExpedienteUseCase` → `Derivacion` | `crear(resumen, datos)`; se validan RN-01 a RN-04; estado `PENDIENTE_RECEPCION` | Aplicación → Dominio |
| 6–7 | `DerivarExpedienteUseCase` → `RepositorioDerivaciones` → PostgreSQL | `guardar(derivacion)`: `INSERT` de la derivación | Aplicación → Infraestructura → BD |
| 8 | `DerivarExpedienteUseCase` → `RegistroHistorial` | `registrar(codigo, EXPEDIENTE_DERIVADO, detalle)` (RN-05) | Aplicación → Dominio (interfaz) |
| 9 | `DerivacionController` → Cliente web | `201 Created` con `derivacionId` | Presentación |
| 10–11 | Alternativa | Si se incumple una regla: no se guarda nada y se responde `409 Conflict` | Aplicación → Presentación |

Los pasos 6 a 8 se ejecutan en **una misma transacción** de base de datos: si el registro en el historial falla, la derivación tampoco se guarda. La forma concreta de compartir la transacción se define en el plan de la spec.

## 6. Código de referencia

Los fragmentos son **ilustrativos**: muestran la estructura acordada. El código definitivo se genera a partir de la spec aprobada.

### 6.1 Dominio · entidad e interfaces

```ts
// domain/derivacion.ts
import { EstadoDerivacion } from './estado-derivacion';
import { ResumenExpediente } from './resumen-expediente';
import { ReglaNegocioError } from '../../../shared/errores';

export class Derivacion {
  private constructor(
    readonly id: string,
    readonly codigoExpediente: string,
    readonly areaOrigenId: string,
    readonly areaDestinoId: string,
    readonly responsableId: string,
    readonly motivo: string,
    readonly fechaHora: Date,
    private estado: EstadoDerivacion,
  ) {}

  static crear(expediente: ResumenExpediente, datos: {
    areaOrigenId: string; areaDestinoId: string; responsableId: string; motivo: string;
  }): Derivacion {
    if (!datos.motivo?.trim()) throw new ReglaNegocioError('RN-01: la derivación debe indicar el motivo');
    if (datos.areaDestinoId === datos.areaOrigenId) {
      throw new ReglaNegocioError('RN-03: no se deriva al área de origen');
    }
    if (expediente.archivado) throw new ReglaNegocioError('RN-04: el expediente está archivado');
    return new Derivacion(crypto.randomUUID(), expediente.codigo, datos.areaOrigenId, datos.areaDestinoId,
      datos.responsableId, datos.motivo, new Date(), EstadoDerivacion.PENDIENTE_RECEPCION);   // RN-02
  }

  confirmarRecepcion(usuarioAreaId: string): void {                                        // RN-02
    if (usuarioAreaId !== this.areaDestinoId) {
      throw new ReglaNegocioError('RN-02: solo el área de destino confirma la recepción');
    }
    if (this.estado !== EstadoDerivacion.PENDIENTE_RECEPCION) {
      throw new ReglaNegocioError('RN-02: la recepción ya fue confirmada');
    }
    this.estado = EstadoDerivacion.RECIBIDA;
  }
}
```

```ts
// domain/derivacion.repository.ts
import { Derivacion } from './derivacion';

export interface RepositorioDerivaciones {
  guardar(derivacion: Derivacion): Promise<void>;
  buscarPorId(id: string): Promise<Derivacion | null>;
}
```

```ts
// domain/consulta-expedientes.port.ts
import { ResumenExpediente } from './resumen-expediente';

export interface ConsultaExpedientes {
  obtenerResumen(codigo: string): Promise<ResumenExpediente | null>;
}
```

### 6.2 Aplicación · caso de uso

```ts
// application/derivar-expediente.use-case.ts
import { Derivacion } from '../domain/derivacion';
import { RepositorioDerivaciones } from '../domain/derivacion.repository';
import { ConsultaExpedientes } from '../domain/consulta-expedientes.port';
import { ConsultaAreas } from '../domain/consulta-areas.port';
import { RegistroHistorial } from '../domain/registro-historial.port';
import { DerivarExpedienteCommand } from './derivar-expediente.command';
import { NoEncontradoError, ReglaNegocioError } from '../../../shared/errores';

export class DerivarExpedienteUseCase {
  constructor(
    private readonly repositorio: RepositorioDerivaciones,   // interfaz, no PostgreSQL
    private readonly expedientes: ConsultaExpedientes,       // interfaz, no el módulo Recepción
    private readonly areas: ConsultaAreas,
    private readonly historial: RegistroHistorial,
  ) {}

  async ejecutar(cmd: DerivarExpedienteCommand): Promise<string> {
    const expediente = await this.expedientes.obtenerResumen(cmd.codigoExpediente);
    if (!expediente) throw new NoEncontradoError('El expediente no existe');
    if (!(await this.areas.existe(cmd.areaDestinoId))) throw new ReglaNegocioError('El área de destino no existe');

    const derivacion = Derivacion.crear(expediente, cmd);

    await this.repositorio.guardar(derivacion);
    await this.historial.registrar(cmd.codigoExpediente, 'EXPEDIENTE_DERIVADO', {     // RN-05
      derivacionId: derivacion.id, areaDestinoId: cmd.areaDestinoId, motivo: cmd.motivo,
    });
    return derivacion.id;
  }
}
```

### 6.3 Infraestructura · adaptador hacia otro módulo

```ts
// infrastructure/recepcion-expedientes.adapter.ts
import { recepcion } from '../../recepcion';            // solo el index.ts de Recepción
import { ConsultaExpedientes } from '../domain/consulta-expedientes.port';
import { ResumenExpediente } from '../domain/resumen-expediente';

export class RecepcionExpedientesAdapter implements ConsultaExpedientes {
  async obtenerResumen(codigo: string): Promise<ResumenExpediente | null> {
    // Traduce el lenguaje de Recepción al lenguaje de Derivación.
    const expediente = await recepcion.buscarExpediente(codigo);
    if (!expediente) return null;
    return { codigo: expediente.codigo, estado: expediente.estado, archivado: expediente.estado === 'ARCHIVADO' };
  }
}
```

### 6.4 Presentación · controlador

```ts
// presentation/derivacion.controller.ts
import { Request, Response } from 'express';
import { DerivarExpedienteUseCase } from '../application/derivar-expediente.use-case';

export class DerivacionController {
  constructor(private readonly derivarExpediente: DerivarExpedienteUseCase) {}

  derivar = async (req: Request, res: Response): Promise<void> => {
    const derivacionId = await this.derivarExpediente.ejecutar({
      codigoExpediente: req.params.codigo,
      areaOrigenId: req.usuario.areaId,          // lo agrega el middleware de sesión; no viene del body
      responsableId: req.usuario.id,
      areaDestinoId: req.body.areaDestinoId,
      motivo: req.body.motivo,
    });
    res.status(201).json({ derivacionId });
  };
}
```

### 6.5 Raíz de composición y API pública

```ts
// derivacion.module.ts
import { Pool } from 'pg';
import { PostgresDerivacionRepository } from './infrastructure/postgres-derivacion.repository';
import { RecepcionExpedientesAdapter } from './infrastructure/recepcion-expedientes.adapter';
import { AdministracionAreasAdapter } from './infrastructure/administracion-areas.adapter';
import { HistorialAdapter } from './infrastructure/historial.adapter';
import { DerivarExpedienteUseCase } from './application/derivar-expediente.use-case';
import { DerivacionController } from './presentation/derivacion.controller';
import { crearRutasDerivacion } from './presentation/derivacion.routes';

export function crearModuloDerivacion(db: Pool) {
  const derivarExpediente = new DerivarExpedienteUseCase(
    new PostgresDerivacionRepository(db),
    new RecepcionExpedientesAdapter(),         // cambiar la implementación = cambiar esta línea
    new AdministracionAreasAdapter(),
    new HistorialAdapter(),
  );
  return { rutas: crearRutasDerivacion(new DerivacionController(derivarExpediente)) };
}
```

```ts
// index.ts — lo único que otros módulos y src/main.ts pueden importar
export { crearModuloDerivacion } from './derivacion.module';
```