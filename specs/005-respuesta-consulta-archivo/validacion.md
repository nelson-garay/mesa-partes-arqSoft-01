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
