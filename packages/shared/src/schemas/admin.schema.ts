import { z } from 'zod';
import { CodigoModulo, EstadoEmpresa, MetodoPago } from '../enums';
import { hexColorSchema, paginationQuerySchema } from './common.schema';

// ----------------------------------------------------------------------------
// PLANES
// ----------------------------------------------------------------------------

export const createPlanSchema = z.object({
  codigo: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Z0-9_]+$/, 'Solo mayúsculas, números y guion bajo'),
  nombre: z.string().trim().min(2).max(80),
  precioMensual: z.coerce.number().min(0).max(999999),
  maxSucursales: z.coerce.number().int().min(1).max(500).default(1),
  maxUsuarios: z.coerce.number().int().min(1).max(5000).default(3),
  modulosBase: z.array(z.nativeEnum(CodigoModulo)).min(1),
  activo: z.boolean().optional().default(true),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;

export const updatePlanSchema = createPlanSchema.partial();
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

export interface PlanDto {
  id: string;
  codigo: string;
  nombre: string;
  precioMensual: string;
  maxSucursales: number;
  maxUsuarios: number;
  modulosBase: CodigoModulo[];
  activo: boolean;
  createdAt: string;
  _count?: {
    empresas: number;
  };
}

// ----------------------------------------------------------------------------
// EMPRESAS (TENANTS) Y MÓDULOS
// ----------------------------------------------------------------------------

export const empresasQuerySchema = paginationQuerySchema.extend({
  estado: z.nativeEnum(EstadoEmpresa).optional(),
});

export const createEmpresaSchema = z.object({
  nombre: z.string().trim().min(2).max(120),
  ruc: z.string().trim().max(20).optional().or(z.literal('')),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Solo minúsculas, números y guiones'),
  estado: z.nativeEnum(EstadoEmpresa).optional().default(EstadoEmpresa.TRIAL),
  planId: z.string().uuid().optional().or(z.literal('')),
  nombreComercial: z.string().trim().min(2).max(120).optional(),
  sucursalNombre: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .default('Sucursal Principal'),
  adminNombre: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().email().toLowerCase(),
  adminPassword: z.string().min(6).max(100),
  modulos: z.array(z.nativeEnum(CodigoModulo)).optional(),
});

export type CreateEmpresaInput = z.infer<typeof createEmpresaSchema>;

export const updateEmpresaEstadoSchema = z.object({
  estado: z.nativeEnum(EstadoEmpresa).optional(),
  planId: z.string().uuid().nullable().optional(),
});

export type UpdateEmpresaEstadoInput = z.infer<typeof updateEmpresaEstadoSchema>;

export const updateEmpresaModulosSchema = z.object({
  modulos: z
    .array(
      z.object({
        modulo: z.nativeEnum(CodigoModulo),
        activo: z.boolean(),
      }),
    )
    .min(1),
});

export type UpdateEmpresaModulosInput = z.infer<
  typeof updateEmpresaModulosSchema
>;

export interface EmpresaListItemDto {
  id: string;
  nombre: string;
  ruc: string | null;
  slug: string;
  estado: EstadoEmpresa;
  planId: string | null;
  plan: { id: string; codigo: string; nombre: string } | null;
  modulos: Array<{ modulo: CodigoModulo; activo: boolean }>;
  createdAt: string;
  _count: {
    sucursales: number;
    usuarios: number;
  };
}

// ----------------------------------------------------------------------------
// CONFIGURACIÓN DE EMPRESA (TENANT)
// ----------------------------------------------------------------------------

export const updateConfiguracionEmpresaSchema = z.object({
  razonSocial: z.string().trim().max(150).nullable().optional(),
  nombreComercial: z.string().trim().min(2).max(120),
  ruc: z.string().trim().max(20).nullable().optional(),
  direccionFiscal: z.string().trim().max(200).nullable().optional(),
  telefono: z.string().trim().max(30).nullable().optional(),
  mensajePieTicket: z.string().trim().min(1).max(200),
  colorPrimario: hexColorSchema,
  monedaSimbolo: z.string().trim().min(1).max(6),
  igvPorcentaje: z.coerce.number().min(0).max(50),
  limiteDescuentoCajero: z.coerce.number().min(0).max(100),
  requiereAutorizacionDescuento: z.boolean(),
  permitirStockNegativo: z.boolean(),
  permitirVentaRapidaComodin: z.boolean(),
  metodosPagoActivos: z.array(z.nativeEnum(MetodoPago)).min(1),
});

export type UpdateConfiguracionEmpresaInput = z.infer<
  typeof updateConfiguracionEmpresaSchema
>;

export interface ConfiguracionEmpresaDto {
  id: string;
  empresaId: string;
  razonSocial: string | null;
  nombreComercial: string;
  ruc: string | null;
  direccionFiscal: string | null;
  telefono: string | null;
  mensajePieTicket: string;
  logoUrl: string | null;
  colorPrimario: string;
  monedaSimbolo: string;
  igvPorcentaje: string;
  limiteDescuentoCajero: string;
  requiereAutorizacionDescuento: boolean;
  permitirStockNegativo: boolean;
  permitirVentaRapidaComodin: boolean;
  metodosPagoActivos: MetodoPago[];
  updatedAt: string;
}
