# Pendientes del instituto para la derivación (spec 003)

**Fecha**: 2026-12-09 · **Para**: quien tenga que validar las reglas de derivación con el
instituto. Reúne en un solo lugar lo que la [spec](../../../specs/003-derivacion-expedientes/spec.md)
dejó **[PENDIENTE]**. Cada punto trae la pregunta concreta, el valor con que se implementó, por
qué afecta al diseño y qué hay que tocar si el instituto responde otra cosa. Nada de esto impide
probar el sistema: todo tiene un valor inicial que el sistema aplica hoy.

Las cinco primeras reglas son variables `DERIVACION_*` (ver el [README](../../../README.md) y la
[guía](../../../specs/003-derivacion-expedientes/quickstart.md)): cambiar su valor no exige
cambiar código, salvo donde se indica.

## 1. Reglas de la derivación

| # | Punto | Pregunta concreta | Valor inicial | Por qué afecta al diseño | Si responden otra cosa |
|---|---|---|---|---|---|
| 1 | FR-015 · `DERIVACION_CONOCIMIENTO_CONFIRMA` | Cuando un área recibe un expediente **solo para conocimiento**, ¿debe confirmar que lo recibió? | `true`: confirma, y queda constancia con persona, área, fecha y hora | Decide si la derivación de conocimiento nace PENDIENTE_RECEPCION y aparece como "pendiente de acción" en la bandeja y en su contador | Con `false`, la de conocimiento nace ya RECIBIDA. Cambia `contarPendientesDeAccion` y las pruebas unitarias de `politica-derivacion` y `consulta-acceso` que fijan `true`. Los datos ya guardados no se reescriben (son inmutables): conviven ambos modos |
| 2 | FR-016 · `DERIVACION_CONOCIMIENTO_DERIVA` | Quien recibió **solo para conocimiento**, ¿puede derivar el expediente a otra área? | `false`: no puede | Define quién puede derivar (FR-001) y a quién se le abre el acceso a los documentos | Con `true`, un área de conocimiento podría abrir otro acceso sin que Mesa de Partes lo sepa; hay que decidir además si eso cierra su derivación. Cambia `politica-derivacion`, `consulta-acceso` y las pruebas de H3 |
| 3 | FR-017 · `DERIVACION_ATENCION_SIMULTANEA` | ¿Un expediente puede tener **más de un área de atención** a la vez? | `false`: una sola | Es el supuesto detrás de "una sola derivación vigente de atención" (FR-018) y del cierre al derivar | Con `true`, un área podría derivar sin cerrar la suya y la 005 (atender y responder) tendría que decidir quién responde. **La historia 5 no está implementada** (T147 a T153): el valor `true` hoy no hace nada |
| 4 | FR-030 · `DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS` | ¿Se puede derivar un expediente si le faltan documentos? ¿Qué cuenta como "completo"? | `false`: se deriva igual, con o sin voucher | Mesa de Partes ya recibe "sin voucher" (002); exigir lo completo cambia el flujo de ventanilla | Con `true` el backend **no arranca** a propósito: la regla no está definida. Habría que definir "completo" por tipo de trámite y añadir la validación en `PoliticaDerivacion` |
| 5 | FR-024 · `DERIVACION_CLASES_COMUNICACION` | ¿Qué clases de documento fuera del catálogo se consideran **comunicación** (para derivarla a varias áreas)? | `OFICIO,DOCUMENTO_EXTERNO` | Solo lo usa la historia 5, sin implementar | Cuando se implemente, la lista decide qué ingresos ofrecen la derivación múltiple. Hoy la variable se lee y no la usa ningún código |

## 2. Decisiones de diseño sin validar

| # | Punto | Pregunta concreta | Valor inicial | Por qué afecta al diseño | Si responden otra cosa |
|---|---|---|---|---|---|
| 6 | D8 (research) · reglas configurables | ¿El instituto valida los valores iniciales de los puntos 1 a 5? | Se aplican esos valores, todos cambiables por variable de entorno (FR-015, 016, 017, 024 y 030) | La spec exige poder cambiarlas sin modificar el sistema (AC07) | Solo cambian variables de entorno y su documentación; las pruebas que fijan el valor inicial se ajustan |
| 7 | D11 · nombres de los estados | Los estados se llaman PENDIENTE_RECEPCION, RECIBIDA, DEVUELTA y DERIVADA. ¿El instituto usa otros nombres o más estados? | Esos cuatro, más la finalidad ATENCIÓN o CONOCIMIENTO | El valor técnico está en el dominio, en el `CHECK` de la base y en el contrato; la etiqueta que ve el usuario está aparte | Cambiar solo la **etiqueta** toca un archivo del frontend (`etiquetas-derivacion.ts`). Cambiar el **valor técnico** exige una migración que reemplace el `CHECK` y actualice las filas, con su evento correctivo (Principio I), y el contrato en sus dos copias |
| 8 | D16 regla 3 · desactivar áreas | ¿Qué derivaciones deben impedir desactivar un área? | Impiden desactivarla las que **requieren acción**: PENDIENTE_RECEPCION de cualquier finalidad y RECIBIDA de atención. Una de conocimiento ya recibida no impide, pero sigue dando acceso (FR-026). También: no se devuelve a un área desactivada (409 `AREA_INACTIVA`) | Evita expedientes en un área que ya no existe, sin bloquear un área para siempre por una copia informativa | Cambia `contarPendientesDeAccion` (puerto `DerivacionesPendientesDeArea`, ADR-015), el 409 `AREA_EN_USO` de la 001 y el escenario 23 |
| 9 | Aviso de **área sin personal** *(propuesta)* | Si el área destino no tiene a nadie activo, ¿se debe permitir derivar con un aviso, o impedirlo? | Se permite derivar y se avisa que nadie podrá confirmar la recepción | Una derivación puede quedar sin que nadie la reciba | Impedirlo exige una validación nueva en `derivar` y en `AdministracionPersonalAdapter`; la prueba del escenario 8 cambia de "deja derivar" a "rechaza" |
| 10 | Conocimiento ya recibida: no impide desactivar | Una derivación de conocimiento ya RECIBIDA y sin acción posible, ¿debe impedir desactivar el área destino? | No lo impide y conserva el acceso (FR-026) | En la 003 no tiene cierre propio (solo se devuelve, o se deriva si FR-016 lo habilita) y bloquearía el área para siempre | Si la bloquea, hay que decidir cómo se cierra (la 005 o una acción nueva) |
| 11 | RN-04 · no derivar un expediente archivado | ¿Se acepta que la regla se implemente en la 005, donde nace el archivo? | **Pospuesta a la 005**: en la 003 ningún expediente está archivado, no se implementa ni se prueba | El archivo no existe todavía | Si el instituto la quiere antes, hay que adelantar el archivo, lo que amplía la 003 |
| 12 | Plazos de atención | ¿Hay plazos por derivación o por área? | No hay; el plazo del tipo de trámite se muestra como dato, sin cálculos | Un plazo exigiría una fecha límite en la derivación (inmutable), un cálculo y avisos | Es trabajo nuevo, no un cambio de valor |
| 13 | Áreas y competencias (D-03) | ¿Cuál es la lista real de áreas y qué tipo de trámite le corresponde a cada una? | Nombres de prueba (Mesa de Partes, Secretaría Académica, Dirección General, Unidad Administrativa) | La sugerencia de área (FR-002) sale del catálogo de tipos de trámite; si está mal, todas las sugerencias están mal | Son datos del catálogo, que el administrador carga desde la pantalla: no exigen cambio de código |
| 14 | Docentes | ¿Reciben derivaciones directamente o por su coordinación? | El sistema solo deriva a **áreas** | Derivar a una persona exigiría un destino distinto del área y reglas de acceso por persona | Es trabajo nuevo en la 003 o en una funcionalidad aparte |
| 15 | FR-029 · cómo se ve un expediente observado | ¿Cómo debe verse un expediente observado en las bandejas? | Sin presentación: la 003 no lo muestra | La observación nace en la 004 y no puede modificar las derivaciones (inmutables) | Se define en la 004 |

## 3. Qué hacer con esto

- Cuando el instituto responda, **cada punto se cierra** con su decisión en la spec (se quita el
  [PENDIENTE]) y, donde el valor cambia, con la variable de entorno, la prueba que fija el valor
  inicial y la documentación.
- Los puntos 1 a 4 tienen **pruebas que fijan el valor inicial** (unitarias de
  `politica-derivacion`, `consulta-acceso` y `shared/config-derivacion`): al cambiarlo se verán
  fallar a propósito, y eso es lo esperado.
- Si no responden a tiempo, el sistema funciona con los valores iniciales y la **validación lo
  declara** (ver [validacion.md](../../../specs/003-derivacion-expedientes/validacion.md)).
