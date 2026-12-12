# Validación de la 005 — respuesta, consulta y archivo

## Línea base (T001)

Medida el 2026-12-11 sobre la rama `005-respuesta-consulta-archivo`, **antes de cambiar código**
(solo había documentos de la 005).

### Ejecutado en la máquina de desarrollo

| Comprobación (en `backend/`) | Resultado |
|------------------------------|-----------|
| `npm run test:unit` | 49 suites, **643 pruebas** en verde |
| `npm run typecheck` | sin errores |
| `npm test` en `frontend/` | 13 suites, **155 pruebas** en verde; `typecheck` sin errores |
| `npm run lint` | sin errores |
| `npx prettier --check .` | sin diferencias |
| `npm run depcruise` | 264 módulos, 1096 dependencias, sin violaciones |

### Con Docker

Las cifras de integración, contrato y E2E de 001 a 003 están en «Resultados manuales de la fase 0»,
junto a la comparación con esta línea base.

## Verificación de la fase 0 (T012)

### Ejecutado en la máquina de desarrollo (2026-12-11)

| Comprobación (en `backend/`) | Resultado |
|------------------------------|-----------|
| `npm run test:unit` | 52 suites, **685 pruebas** en verde (+42 sobre la línea base: acciones 005, configuración 005 y reglas de arquitectura) |
| `npm run typecheck`, `npm run lint`, `npx prettier --check .` | sin errores |
| `npm run depcruise` | 268 módulos, 1112 dependencias, sin violaciones (las cuatro reglas nuevas activas) |

### Resultados manuales de la fase 0 (con Docker)

Comparados con la línea base de unitarias (backend 643, frontend 155; la fase 0 deja el backend en 685).

| Comprobación | Comando | Resultado |
|--------------|---------|-----------|
| Migración 010 (`migraciones-respuestas`) | `cd backend && npm run test:integration -- tests/integration/migraciones-respuestas.test.ts` | **pasa** |
| Integración 001–003 + fase 0 | `cd backend && npm run test:integration` (con el stack de compose detenido) | **42 suites, 371 pruebas, 371 pasan, 0 fallan** |
| Contrato 001–003 | `cd backend && npm run test:contract` | **73 pruebas, 73 pasan** |
| Arranque con base limpia y `GET /api/v1/salud` | `docker compose -f docker-compose.pruebas.yml down -v && docker compose -f docker-compose.pruebas.yml up -d --build` | **OK** |
| E2E 001–003 | `cd e2e && npm test` (base limpia) | **44 pruebas, 44 pasan** |

Notas:

- El total de integración **ya incluye** las pruebas añadidas en la fase 0 (`migraciones-respuestas`),
  por lo que no es idéntico a la línea base de 003.
- En una corrida anterior `reintentos-pgboss` falló una vez por inestabilidad de tiempos y pasó en las
  dos corridas siguientes (esperas medidas: 1,51 / 3,53 / 7,10 / 12,20 s y 1,50 / 2,54 / 8,70 / 10,67 s).

## Verificación de la fase 1 (T037)

### Ejecutado en la máquina de desarrollo (2026-12-11)

| Comprobación | Resultado |
|--------------|-----------|
| Backend: `npm run test:unit` | 56 suites, **728 pruebas** en verde |
| Backend: `typecheck`, `lint`, `prettier --check`, `depcruise` | sin errores ni violaciones (296 módulos, 1216 dependencias) |
| Frontend: `npm test` | 15 suites, **164 pruebas** en verde (+9 sobre las 155 de la línea base) |
| Frontend: `typecheck`, `lint` | sin errores |
| E2E (`e2e/`): `tsc --noEmit` | sin errores (solo compilación; no se ejecutó) |

### Resultados manuales de la fase 1 (con Docker)

| Comprobación | Comando | Resultado |
|--------------|---------|-----------|
| Integración de respuestas y `verificar-documentos-fuentes` (T015, T016, T017) | incluidas en la regresión completa; sin corrida aparte registrada | incluidas en la regresión |
| Contrato de respuestas (T018) | incluido en la regresión completa | incluido en la regresión |
| Regresión de integración 001–003 y 005 | `cd backend && npm run test:integration` (stack de compose detenido) | **45 suites, 386 pruebas, 386 pasan, 0 fallan** |
| Contrato completo | `cd backend && npm run test:contract` | **10 suites, 81 pruebas, 81 pasan, 0 fallan** |
| E2E (T019 y regresión) | `cd e2e && npm test` (base limpia) | **45 pruebas, 45 pasan** (una más que en la fase 0, por la prueba de la fase 1) |

Nota: `archivado` sigue fijo en `false` en la compuerta hasta la migración 012; lo reemplaza T091A (fase 3).

## Verificación de la fase 2 (T072)

### Ejecutado en la máquina de desarrollo (2026-12-12)

| Comprobación | Resultado |
|--------------|-----------|
| Backend: `npm run test:unit` | 62 suites, **807 pruebas** en verde (+79 sobre las 728 de la fase 1) |
| Backend: `typecheck`, `lint`, `prettier --check`, `depcruise` | sin errores ni violaciones (331 módulos, 1304 dependencias) |
| Frontend: `npm test` | 16 suites, **171 pruebas** en verde (+7 sobre las 164 de la fase 1) |
| Frontend: `typecheck`, `lint` | sin errores |
| `backend/openapi/openapi.yaml` | se interpreta (51 rutas) y no le falta ningún `$ref` |

### Ejecutado con Docker (resultados reales)

| Comprobación | Resultado |
|--------------|-----------|
| Integración, carpeta `tests/integration/consulta` | 6 suites, 32 pruebas, **32 pasan** |
| · `descarga-respuesta.test.ts` | 4 de 4 |
| · `consulta-lista-blanca.contract.test.ts` (contrato) | 3 de 3 |
| Regresión completa de integración | 52 suites, 425 pruebas, **425 pasan, 0 fallan** |
| Contrato completo | 13 suites, 92 pruebas, **92 pasan, 0 fallan** |
| E2E (base limpia) | 50 pruebas, **50 pasan** (cinco más que en la fase 1, por la consulta) |

**Fallos iniciales, defectos de las pruebas (no del código).** En la primera corrida fallaron dos pruebas:

- `descarga-respuesta.test.ts`: `EPERM` al alterar el documento. El almacén deja los documentos en solo
  lectura (002, D2) y la prueba escribía sin cambiar permisos. Se corrigió en `descarga-respuesta.test.ts`
  (`chmod` del archivo y su carpeta antes de alterarlo, como en las pruebas de integridad de 002).
- `consulta-lista-blanca.contract.test.ts`: 500 al registrar el expediente de prueba con correo. Registrar
  un ingreso con correo encola el aviso y Notificaciones exige pg-boss; el escenario arrancaba sin él. Se
  corrigió en `tests/integration/consulta/soporte.ts` (`{ tareas: true }`).

### Pendiente

| Tarea | Pendiente | Resultado |
|-------|-----------|-----------|
| T072 | Recorrer a mano la QS «Fase 2» y la prueba de SC-003 con una persona de nivel básico; van en la sesión final de usabilidad | _por registrar_ |

Notas:

- `limites-proxy.spec.ts` (consulta tras Caddy) agota el límite por origen de la máquina (20 fallos por
  hora): para repetir la corrida E2E hace falta la base limpia (`down -v`).
- `tiempo-respuesta.test.ts` (T045) es estadística: si falla en una máquina cargada, repetir antes de
  tocar el código.
- Hasta la fase 3 (migración 012) el seguimiento nunca muestra «Archivado»: `crearSeguimientoPublico`
  devuelve `archivo: null` y lo reemplaza T095.
