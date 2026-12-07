/**
 * Esquemas zod de las rutas /publico/* (T076; contracts/openapi.yaml › Portal público). La forma
 * se valida aquí; las reglas de contenido (formato del número de documento, razón social con RUC…)
 * las vuelve a comprobar el dominio (`normalizarAdministrado`).
 */
import { z } from 'zod';

const CLASES_DOCUMENTO = ['OFICIO', 'DOCUMENTO_EXTERNO', 'DENUNCIA', 'OTRO'] as const;

export const esquemaSolicitarCodigo = z.object({
  correo: z.string().trim().max(254).pipe(z.email('Escriba un correo electrónico válido.')),
});

export const esquemaParametrosId = z.object({ id: z.uuid() });

export const esquemaConfirmacion = z.object({
  /** Se llama así (y no `codigo`) para censurarlo en los registros (research D5). */
  codigoVerificacion: z.string().regex(/^\d{6}$/, 'El código tiene 6 dígitos.'),
});

/** Campos del multipart de un adjunto público; el archivo va aparte. */
export const esquemaCampoAdjuntoPublico = z.object({
  clase: z.enum(['SOLICITUD', 'DOCUMENTO', 'VOUCHER']),
});

const esquemaAdministrado = z.object({
  tipoDocumento: z.enum(['DNI', 'CE', 'PASAPORTE']),
  numeroDocumento: z.string().trim().min(6).max(15),
  nombres: z.string().trim().min(1).max(100),
  apellidos: z.string().trim().min(1).max(100),
  // En el canal virtual se toma el correo VERIFICADO; el que llegue aquí se ignora.
  correo: z.string().max(254).optional(),
  telefono: z.string().trim().max(30).optional(),
  /** Solo si presenta en nombre de una entidad: razón social y RUC juntos (FR-019). */
  entidad: z
    .object({
      razonSocial: z.string().trim().min(2).max(200),
      ruc: z.string().regex(/^\d{11}$/, 'El RUC tiene 11 dígitos.'),
    })
    .strict()
    .optional(),
  aceptaTratamientoDatos: z.boolean().optional(),
});

export const esquemaPresentacionVirtual = z.object({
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
});

export const esquemaCargoConClave = z.object({
  claveConsulta: z.string().min(1).max(20),
});

export type PresentacionVirtualEntrada = z.infer<typeof esquemaPresentacionVirtual>;
