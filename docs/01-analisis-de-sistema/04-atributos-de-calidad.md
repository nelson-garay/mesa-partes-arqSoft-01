# Atributos de calidad

| ID | Atributo de calidad | Escenario de calidad |
|---|---|---|
| AC01 | **Rendimiento** | El registro de un trámite presencial no debe tardar significativamente más que el proceso manual actual (~30 segundos), incluso con varios usuarios conectados. |
| AC02 | **Disponibilidad** | El sistema debe recibir trámites en línea las 24 horas, incluso fuera del horario administrativo (8:00–16:00). |
| AC03 | **Trazabilidad e integridad** | El sistema debe permitir reconstruir el historial completo de cualquier trámite (derivaciones, cambios de estado, firmas) y detectar cualquier alteración. |
| AC04 | **Seguridad** | Solo el administrado puede consultar su expediente, y cada área accede solo a los expedientes derivados a ella. |
| AC05 | **Usabilidad** | El personal, con nivel básico de computación, debe poder registrar y derivar un trámite sin capacitación extensa, y el administrado debe poder presentar su trámite sin ayuda. |
| AC06 | **Escalabilidad** | El sistema debe soportar la temporada alta de trámites (inicio y fin de cada semestre) y el crecimiento de los expedientes durante varios años. |
| AC07 | **Mantenibilidad** | Se deben poder agregar nuevas áreas o tipos de trámite sin afectar las funcionalidades existentes. |

## Medidas y validación

| ID | Medida | Validación |
|---|---|---|
| AC01 | Registro ≤ 60 s sin contar el escaneo; 95 % de las respuestas del sistema en ≤ 2 s | Cronometrar 10 registros con el personal de Mesa de Partes; prueba k6 con carga normal |
| AC02 | Recuperación automática ante una caída en ≤ 1 min; meta de producción del 99 % mensual | Prueba de caída provocada; monitoreo durante el periodo de pruebas |
| AC03 | 100 % de las actuaciones con su evento; 100 % de las alteraciones detectadas | Pruebas unitarias y de integración |
| AC04 | 100 % de los accesos no autorizados denegados y auditados | Pruebas unitarias, de integración y E2E |
| AC05 | ≤ 1 sesión de capacitación; ≥ 90 % de éxito en las tareas | Pruebas E2E y prueba con 5 a 8 usuarios |
| AC06 | Triple de carga con 95 % de las respuestas en ≤ 3 s; búsquedas ≤ 1 s con 180 000 expedientes | Prueba k6 con 30 usuarios simultáneos y base de datos con 180 000 expedientes de prueba |
| AC07 | 0 cambios de código (por configuración); pruebas de CI en verde | Agregar un área y un tipo de trámite y ejecutar la suite completa en la CI de GitHub |

**Supuestos:** la carga (100 expedientes por día en periodo normal, 300 en temporada alta, 30 usuarios simultáneos) es un **[SUPUESTO]**, porque no hay conteo de los cuadernos. Las medidas son **[PROPUESTA]**.

**Tácticas relacionadas:** la caché y la CDN no son atributos de calidad, sino tácticas para cumplir AC01 y AC06. Se justifican con un ADR en la arquitectura.