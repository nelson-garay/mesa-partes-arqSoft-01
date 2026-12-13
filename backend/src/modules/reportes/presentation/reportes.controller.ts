/**
 * ReportesController (T031; ADR-021): `GET /reportes/expedientes`. El alcance lo decide el servidor con
 * el rol y el área de la SESIÓN (`req.usuario`, que pone la autenticación): `alcanceDe` rechaza el
 * `areaId` de quien no es Operador antes de leer nada. Ver el reporte no genera evento (FR-016).
 */
import type { Request, Response } from 'express';
import { NoAutenticadoError } from '../../../shared/errores.js';
import type { ConsultarReporteUseCase } from '../application/consultar-reporte.use-case.js';
import { alcanceDe } from '../domain/alcance.js';
import { reporteAJson } from './reportes.mapper.js';
import type { FiltrosReporteEntrada } from './reportes.schemas.js';

export class ReportesController {
  constructor(private readonly consultarReporte: ConsultarReporteUseCase) {}

  consultar = async (req: Request, res: Response): Promise<void> => {
    const usuario = req.usuario;
    if (!usuario) throw new NoAutenticadoError();
    const filtros = (res.locals.validado as { query: FiltrosReporteEntrada }).query;

    const alcance = alcanceDe(
      { rol: usuario.rol, areaId: usuario.areaId },
      { areaId: filtros.areaId },
    );
    const reporte = await this.consultarReporte.ejecutar({
      periodo: filtros.periodo,
      alcance,
      filtros: { estado: filtros.estado, areaId: filtros.areaId },
    });
    res.status(200).setHeader('Cache-Control', 'no-store').json(reporteAJson(reporte));
  };
}
