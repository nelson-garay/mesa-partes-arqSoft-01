/**
 * ReenviarCargoUseCase (T102; FR-024, FR-017). Un nuevo envío del cargo cuyo correo FALLÓ. El
 * mensaje se arma de nuevo SIN la clave de consulta (que no se conserva) y con la leyenda de
 * reimpresión; Notificaciones comprueba que el envío esté FALLIDO y deja
 * NOTIFICACION_REENVIO_SOLICITADO.
 */
import { NoEncontradoError, ReglaNegocioError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioExpedientes } from '../domain/expediente.repository.js';
import type { GeneradorCargo } from '../domain/generador-cargo.port.js';
import type { Notificador } from '../domain/notificador.port.js';
import { aDatosCargo } from './consultar-cargo.use-case.js';

/** Asunto, texto y HTML del correo del cargo (lo arma la plantilla de la capa de infraestructura). */
interface ContenidoCorreoCargo {
  asunto: string;
  texto: string;
  html: string;
}
import type { DatosCargo } from '../domain/generador-cargo.port.js';

export class ReenviarCargoUseCase {
  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'obtenerCompleto'>;
      notificador: Pick<Notificador, 'enviosDe' | 'reenviar'>;
      generadorCargo: GeneradorCargo;
      mensajeCargo: (datos: DatosCargo, opciones: { conPdf: boolean }) => ContenidoCorreoCargo;
      reloj: Reloj;
      institucion: string;
    },
  ) {}

  async ejecutar(entrada: { expedienteId: string; envioId: string }): Promise<{ envioId: string }> {
    const c = await this.deps.expedientes.obtenerCompleto(entrada.expedienteId);
    if (!c) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const envios = await this.deps.notificador.enviosDe({ tipo: 'EXPEDIENTE', id: c.id });
    if (!envios.some((e) => e.id === entrada.envioId)) {
      throw new NoEncontradoError('No se encontró el envío.', 'ENVIO_NO_ENCONTRADO');
    }
    const correo = c.administrado.correo;
    if (!correo) {
      throw new ReglaNegocioError('El expediente no tiene un correo al que enviar.', 'SIN_CORREO');
    }
    const datos: DatosCargo = {
      ...aDatosCargo(c, this.deps.institucion),
      reimpresion: this.deps.reloj.ahora(),
    };
    // Si el PDF no se puede generar, el correo sale sin él (research D3).
    const pdf = await this.deps.generadorCargo.generar(datos).catch(() => null);
    const contenido = this.deps.mensajeCargo(datos, { conPdf: pdf !== null });
    return this.deps.notificador.reenviar(entrada.envioId, {
      plantilla: 'CARGO_RECEPCION',
      destinatario: correo,
      referencia: { tipo: 'EXPEDIENTE', id: c.id, etiqueta: c.codigo },
      ...contenido,
      adjuntos: pdf
        ? [{ nombre: `cargo-${c.codigo}.pdf`, tipo: 'application/pdf', contenido: pdf }]
        : [],
      incluyeClave: false,
    });
  }
}
