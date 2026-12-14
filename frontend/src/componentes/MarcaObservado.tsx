/**
 * «Observado» (004, FR-028, FR-030; ADR-028): una etiqueta de texto. No es un botón, un enlace ni lleva
 * ninguna acción: solo informa que el expediente tiene una observación vigente. La reutilizan las
 * bandejas y el detalle de Mesa de Partes en las fases recortables.
 */
export default function MarcaObservado() {
  return <span className="etiqueta">Observado</span>;
}
