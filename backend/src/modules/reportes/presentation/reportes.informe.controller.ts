/**
 * InformeController (T063; ADR-022): `GET /reportes/expedientes/informe`. Los filtros ya llegan
 * validados (antes de registrar nada); el usuario es el de la SESIÓN. Entrega el PDF solo si el caso de
 * uso lo generó, y eso solo ocurre después de dejar el evento en el historial.
 */
import type { Request, Response } from 'express';
import { NoAutenticadoError } from '../../../shared/errores.js';
import type { GenerarInformeUseCase } from '../application/generar-informe.use-case.js';
import type { FiltrosReporteEntrada } from './reportes.schemas.js';

export class InformeController {
  constructor(private readonly generarInforme: GenerarInformeUseCase) {}

  generar = async (req: Request, res: Response): Promise<void> => {
    const usuario = req.usuario;
    if (!usuario) throw new NoAutenticadoError();
    const filtros = (res.locals.validado as { query: FiltrosReporteEntrada }).query;
    const pdf = await this.generarInforme.ejecutar({
      usuario: {
        id: usuario.id,
        nombreUsuario: usuario.nombreUsuario,
        nombreCompleto: usuario.nombreCompleto,
        rol: usuario.rol,
        areaId: usuario.areaId,
        areaNombre: usuario.areaNombre,
      },
      periodo: filtros.periodo,
      filtros: { estado: filtros.estado, areaId: filtros.areaId },
    });
    res
      .status(200)
      .type('application/pdf')
      .setHeader('Cache-Control', 'no-store')
      .setHeader('Content-Disposition', 'attachment; filename="reporte-expedientes.pdf"')
      .send(pdf);
  };
}
