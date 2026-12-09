/**
 * Esquemas zod de las rutas /recepcion/* del personal (T089, T104; contracts/openapi.yaml ›
 * Recepción). La forma se valida aquí; las reglas de contenido las vuelve a comprobar el dominio.
 * El registro presencial es ESTRICTO: un campo desconocido (p. ej., `recibidoEn` o
 * `fechaPresentacion`) se rechaza con 400, porque la fecha y la hora las pone el servidor (FR-014).
 */
import { z } from 'zod';

const CLASES_DOCUMENTO = ['OFICIO', 'DOCUMENTO_EXTERNO', 'DENUNCIA', 'OTRO'] as const;

export const esquemaParametrosId = z.object({ id: z.uuid() });

export const esquemaParametrosDocumento = z.object({ id: z.uuid(), documentoId: z.uuid() });

export const esquemaParametrosEnvio = z.object({ id: z.uuid(), envioId: z.uuid() });

/** Campos del multipart de un adjunto del personal; el archivo va aparte. */
export const esquemaCampoAdjuntoPersonal = z.object({
  clase: z.enum(['SOLICITUD', 'DOCUMENTO', 'VOUCHER', 'DIGITALIZADO']),
});

const esquemaAdministrado = z
  .object({
    tipoDocumento: z.enum(['DNI', 'CE', 'PASAPORTE']),
    numeroDocumento: z.string().trim().min(6).max(15),
    nombres: z.string().trim().min(1).max(100),
    apellidos: z.string().trim().min(1).max(100),
    /** Opcional en ventanilla; nunca queda verificado (FR-008). */
    correo: z.string().trim().max(254).pipe(z.email('El correo no es válido.')).optional(),
    telefono: z.string().trim().max(30).optional(),
    entidad: z
      .object({
        razonSocial: z.string().trim().min(2).max(200),
        ruc: z.string().regex(/^\d{11}$/, 'El RUC tiene 11 dígitos.'),
      })
      .strict()
      .optional(),
    aceptaTratamientoDatos: z.boolean().optional(),
  })
  .strict();

export const esquemaRegistroPresencial = z
  .object({
    ingreso: z.union([
      z.object({ tipoTramiteId: z.uuid() }).strict(),
      z
        .object({
          claseDocumento: z.enum(CLASES_DOCUMENTO),
          asunto: z.string().trim().min(3).max(300),
        })
        .strict(),
    ]),
    administrado: esquemaAdministrado,
    adjuntos: z.array(z.uuid()).min(1).max(30),
  })
  .strict();

export const esquemaCargoConClavePersonal = z.object({
  claveConsulta: z.string().min(1).max(20),
});

export type RegistroPresencialEntrada = z.infer<typeof esquemaRegistroPresencial>;

const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use el formato AAAA-MM-DD.');

/** Filtros de la bandeja (FR-025); lo que no se indica toma el valor por defecto del caso de uso. */
export const esquemaFiltrosBandeja = z.object({
  canal: z.enum(['VIRTUAL', 'PRESENCIAL', 'TODOS']).optional(),
  derivacion: z.enum(['PENDIENTE', 'DERIVADO', 'TODOS']).optional(),
  revision: z.enum(['PENDIENTE', 'REVISADO', 'TODOS']).optional(),
  desde: fechaIso.optional(),
  hasta: fechaIso.optional(),
  tipoTramiteId: z.uuid().optional(),
  codigo: z.string().trim().max(30).optional(),
  pagina: z.coerce.number().int().min(1).optional(),
  tamanoPagina: z.coerce.number().int().min(1).max(100).optional(),
});
