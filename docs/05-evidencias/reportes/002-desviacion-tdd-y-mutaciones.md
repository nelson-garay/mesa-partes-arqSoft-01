# Desviación del TDD en la funcionalidad 002 y comprobación posterior

**Fecha**: 2026-12-07 · **Alcance**: T083, T084 y T094–T096 de
[`specs/002-recepcion-expedientes/tasks.md`](../../../specs/002-recepcion-expedientes/tasks.md).

## La desviación

La constitución pide pruebas primero y fallando (Principio VII). En las fases 4 y 5 solo se vio
fallar primero T082, T093 y T097. Estas cinco se escribieron **después** de que ya existían las
rutas y los casos de uso, así que su primer resultado fue verde y no demostraba que detectaran
algo:

| Tarea | Prueba |
|---|---|
| T083 | Contrato del registro presencial y del cargo |
| T084 | Integración del registro presencial |
| T094 | Contrato de la bandeja, el detalle, la descarga, la revisión y el reenvío |
| T095 | Integración de la bandeja |
| T096 | Integración de la integridad de los documentos |

## Cómo se comprobó después

Para cada regla que prueban se rompió el código **temporalmente**, se ejecutó la prueba y se
restauró el archivo; al final, `git diff` y la lista de archivos sin versionar coincidían
exactamente con los de antes del ejercicio. Se hicieron 19 roturas.

| Regla rota | Prueba que falló |
|---|---|
| Servir el archivo sin verificar la huella (`leerVerificado`) | T096 (2 pruebas) y T094 (1) |
| No dejar `DOCUMENTO_ALTERADO` en el historial | T096 (2) |
| No reportar archivos huérfanos | T096 (1) |
| Contar los faltantes como alterados | T096 (1) |
| Quitar la cabecera `Digest` | T096 (1) y T094 (1) |
| Responder 409 en lugar de 500 ante un documento alterado | T094 (1) |
| Quitar la idempotencia (en sus dos puntos de comprobación) | T084 (1) |
| Que un adjunto de otro operador sirva | T084 (1) |
| Aceptar `recibidoEn` en el cuerpo (quitar `.strict()`) | T084 (1) |
| Reimpresión sin el evento `CARGO_REIMPRESO` | T084 (1) |
| Registro sin control de rol | T084 (1) |
| Respuesta 201 sin `claveConsulta` | T084 (4) y T083 (2) |
| Bandeja del más nuevo al más antiguo | T095 (4) |
| Permitir marcar como revisado un ingreso presencial | T095 (1) |

## Lo que no se detectó

1. **Quitar la verificación de la huella no hizo fallar T095.** Es esperable: T095 no altera
   archivos y esa regla la cubren T096 y T094.
2. **Quitar la leyenda "Reimpresión del …" no hizo fallar T084.** *Hueco real*: la prueba solo
   comprobaba que el PDF reimpreso fuera distinto del original. **Corrección:** se agregó el
   ayudante [`backend/tests/integration/soporte/pdf.ts`](../../../backend/tests/integration/soporte/pdf.ts),
   que extrae el texto del PDF, y la prueba ahora exige la leyenda con su fecha, que no aparezca
   "Clave de consulta" ni la clave real, y (como control) que el cargo con clave sí la lleve. Se
   comprobó en rojo quitando la leyenda y en verde con el código real (12 de 12).

**Nota:** la comprobación de idempotencia está en dos lugares de `registrar-expediente.ts` (el flujo virtual y el presencial); el script de mutación no la aplicó a la primera por tener dos coincidencias y se repitió rompiendo ambos.
