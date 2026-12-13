# Guía de validación: Reportes mínimos de expedientes (007)

**Plan**: [plan.md](plan.md) · **Contrato**: [contracts/openapi.yaml](contracts/openapi.yaml) · **Datos**:
[data-model.md](data-model.md)

Cómo comprobar, de punta a punta, que la funcionalidad cumple la spec. **Esta guía no se ejecutó**: se
escribió junto con el plan, sin Docker ni k6; los resultados esperados son los de la spec. No contiene
código de implementación ni suites completas.

## Requisitos previos

- El sistema levantado como en 002, 003 y 005 (`docker compose up`, con las migraciones aplicadas hasta
  la **012**; esta funcionalidad no agrega ninguna obligatoria).
- Las credenciales de prueba de `sembrar-perf` para un **Operador**, un **Usuario de área**, un usuario de
  **Dirección General** y un **Administrador** (`perf/credenciales.json`).
- Un conjunto de **expedientes de prueba con estado conocido**, creado con los flujos reales:

| Expediente | Cómo se obtiene | Estado esperado |
|---|---|---|
| E1 | Registrar (presencial o virtual) y no derivar | `RECIBIDO` |
| E2 | Registrar y derivar al área A | `EN_TRAMITE` |
| E3 | Registrar, derivar al área A, que A responda | `RESPONDIDO` |
| E4 | Registrar, derivar al área A, que A responda y archive | `ARCHIVADO` |
| E5 | Registrar, derivar al área B (otra área) | `EN_TRAMITE`, ajeno a A |
| E6 | Registrar y que Mesa de Partes lo archive sin derivar | `ARCHIVADO`, sin derivación |
| E7 | Ingresado a las 23:30 (hora de Lima) de un día D | Cuenta en D |

> **Para E7**: en pruebas automáticas se fija el `Reloj` a `D 23:30 -05:00` (el `Reloj` es un puerto
> inyectable). A mano, es un dato que hay que insertar con ese `recibido_en`; no se debe «adelantar» el
> reloj del servidor.

## Escenarios

### 1. Reporte en pantalla, Operador (prioridad 1, historia 1)

1. Iniciar sesión como **Operador** y abrir «Reportes».
2. Elegir periodo **Mes** del mes en curso, sin estado y sin área.
3. **Esperado**: total = suma de los cuatro estados (E1 a E7 del mes); «Pendientes» = Recibido + En
   trámite; el texto «Los estados son los actuales…» visible.
4. Cambiar a periodo **Día** y a **Año**: los conteos incluyen solo ese día / ese año.
5. Elegir estado **Archivado**: la pantalla destaca el conteo de Archivados y sigue mostrando los cuatro estados y el total.
6. Elegir un día **sin** expedientes: ceros en todo, sin error.

### 2. Huso de Lima (SC-005)

1. Con E7 (ingresado a las 23:30 de Lima del día D), pedir el periodo **Día D**: cuenta 1.
2. Pedir el **día D+1**: **no** lo cuenta.
3. Repetir con el último día de un mes y con el 31 de diciembre (mes y año).

### 3. Coincidencia con la consulta del ciudadano (SC-002)

1. Para cada E1 a E4 y E6, hacer la consulta pública (código y clave) y anotar el estado que ve el
   ciudadano.
2. **Esperado**: el reporte cuenta cada uno en el **mismo** estado. Un expediente respondido y luego
   archivado (E4) está en **Archivado**, no en Respondido.
3. Automática: la matriz de equivalencia (unitaria) y la de extremo a extremo (integración).

### 4. Alcance por rol (historia 2; SC-003, SC-004)

| Quién | Pide | Esperado |
|---|---|---|
| Usuario de **área A** | mes en curso | Cuenta E2, E3 y E4 (A fue destino); **no** cuenta E5 (B), ni E1 ni E6 (sin derivación) |
| Usuario de **área A** | mes en curso + `areaId` de B | **400** `FILTRO_NO_PERMITIDO`; nunca los conteos de B |
| **Dirección General** (su área D) | mes en curso | Solo los expedientes donde D fue origen o destino |
| **Operador** | mes en curso + área B | Solo E5 (y lo que B tenga) |
| **Administrador** | mes en curso | Conteos globales; la respuesta no contiene código, nombre ni id (el esquema lo impide) |
| **Administrador** | mes en curso + `areaId` | **400** `FILTRO_NO_PERMITIDO` |
| Sin sesión | cualquiera | **401** |

### 5. Informe PDF (prioridad 2, historia 3)

1. Como **Operador**, con un reporte en pantalla, pulsar «Descargar informe PDF».
2. **Esperado**: PDF con los mismos conteos, el periodo y los filtros, quién lo generó, fecha y hora de
   Lima, el aviso del estado actual y la leyenda «Este informe no es un documento firmado
   digitalmente.». **Sin** nombres del administrado.
3. En el historial: un evento `REPORTE_EXPEDIENTES_GENERADO` con la fecha anterior a la de generación del
   archivo (el evento va primero).
4. **Fallo de auditoría** (prueba de integración): hacer que `registrar` falle. **Esperado**: **503**
   `AUDITORIA_NO_DISPONIBLE`, mensaje claro, **ningún** PDF entregado.
5. Como Usuario de área, Dirección o Administrador: **403** y `ACCESO_DENEGADO` en el historial; ningún
   evento de informe.
6. Ver el reporte en pantalla **no** deja evento (FR-016): comprobar que el historial no crece.

### 6. Solo lectura y permisos (ADR-019)

1. Prueba de integración: una escritura dentro de la transacción del reporte falla
   (`cannot execute ... in a read-only transaction`).
2. Los privilegios de `app_mesa_partes` son los mismos antes y después de la funcionalidad.

### 7. Rendimiento (SC-008; D3)

1. Preparar el volumen: `npm run sembrar-perf`, `perf/precargar-derivacion.sql`,
   `perf/precargar-respuestas.sql` y `perf/precargar-reportes.sql` (12 000 expedientes con ingresos
   repartidos en varios meses).
2. `k6 run perf/reportes.k6.js` (2 minutos, 20 usuarios) y, para el informe, `k6 run perf/reportes-informe.k6.js`.
   **Umbrales**: p95 ≤ 2 s, máximo < 5 s, 0 % de errores.
3. `cd backend && npm run test:integration -- reportes-plan-consulta`: mide el plan y el tiempo de la consulta
   de conteos para día, mes y año, global y por área, y si el plan usó un índice sobre `recibido_en`.
4. **Puerta del índice** (T047, ya decidida: **sin índice**, ver `validacion.md › Decisión del índice`): si el plan de un **día** muestra `Seq Scan` sobre `recepcion.expediente` y el p95
   supera 2 s, escribir `013_reportes-indices.sql` (condicionada, ver D6; la reserva de la 005 pasa a la 014) y repetir; si no, anotar en
   `validacion.md` que no hizo falta.

## Comprobaciones de calidad

| Qué | Comando (desde `backend/`) | Esperado |
|---|---|---|
| Tipos | `npm run typecheck` | Sin errores |
| Estilo | `npm run lint` | Sin errores |
| Dependencias | `npm run depcruise` | Sin violaciones; en particular `reportes-sin-modulos` y `nadie-importa-reportes` |
| Unitarias | `npm run test:unit` | En verde, incluida la matriz de equivalencia |
| Integración | `npm run test:integration` | En verde (requiere Docker) |
| Contrato | `npm run test:contract` | En verde (Ajv contra `contracts/openapi.yaml` fusionado) |
| Frontend | `npm test` en `frontend/` | En verde |
| E2E | Playwright (`e2e/reportes.spec.ts`) | Los cuatro roles |
| Regresión | Las suites de 001 a 005 | Sin cambio (ningún contrato cambió) |

**Criterios de la spec que esta guía cubre**: SC-001 (escenarios 1 y 4), SC-002 (3), SC-003 y SC-004 (4),
SC-005 (2), SC-006 (1), SC-007 (5), SC-008 (7).

## Si se recorta la prioridad 2

Se omiten los escenarios 5 y el punto 3 de «Comprobaciones»; el informe no se monta ni se muestra el botón.
Se anota en `validacion.md` que la historia 3 quedó pendiente. El resto sigue verde (FR-021).
