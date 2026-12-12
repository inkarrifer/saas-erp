import { z } from 'zod';
import {
  EstadoGeneral,
  RolUsuario,
  TipoDocumentoIdentidad,
} from '../enums';
import { paginationQuerySchema, uuidSchema } from './common.schema';

// ----------------------------------------------------------------------------
// SUCURSALES
// ----------------------------------------------------------------------------

export const sucursalesQuerySchema = paginationQuerySchema.extend({
  estado: z.nativeEnum(EstadoGeneral).optional(),
});

export const createSucursalSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100),
  direccion: z.string().trim().max(200).nullable().optional(),
  telefono: z.string().trim().max(30).nullable().optional(),
  esMatriz: z.boolean().optional().default(false),
});

export type CreateSucursalInput = z.infer<typeof createSucursalSchema>;

export const updateSucursalSchema = createSucursalSchema.partial().extend({
  estado: z.nativeEnum(EstadoGeneral).optional(),
});

export type UpdateSucursalInput = z.infer<typeof updateSucursalSchema>;

export interface SucursalDto {
  id: string;
  empresaId: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  esMatriz: boolean;
  estado: EstadoGeneral;
  createdAt: string;
}

// ----------------------------------------------------------------------------
// USUARIOS MULTI-SUCURSAL
// ----------------------------------------------------------------------------

export const TENANT_ASSIGNABLE_ROLES = [
  RolUsuario.ADMIN,
  RolUsuario.SUPERVISOR,
  RolUsuario.CAJERO,
  RolUsuario.ALMACENERO,
] as const;

export const usuariosQuerySchema = paginationQuerySchema.extend({
  rol: z.nativeEnum(RolUsuario).optional(),
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const usuarioSucursalAssignSchema = z.object({
  sucursalId: uuidSchema,
  esPredeterminada: z.boolean().optional().default(false),
});

export const createUsuarioSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100),
  email: z.string().trim().email('Correo inválido').toLowerCase(),
  password: z.string().min(6, 'Mínimo 6 caracteres').max(100),
  rol: z.enum(TENANT_ASSIGNABLE_ROLES),
  sucursales: z.array(usuarioSucursalAssignSchema).optional().default([]),
  permisosExtra: z.array(z.string().trim()).optional().default([]),
  permisosDenegados: z.array(z.string().trim()).optional().default([]),
});

export type CreateUsuarioInput = z.infer<typeof createUsuarioSchema>;

export const updateUsuarioSchema = z.object({
  nombre: z.string().trim().min(2).max(100).optional(),
  password: z.string().min(6).max(100).optional().or(z.literal('')),
  rol: z.enum(TENANT_ASSIGNABLE_ROLES).optional(),
  activo: z.boolean().optional(),
  sucursales: z.array(usuarioSucursalAssignSchema).optional(),
  permisosExtra: z.array(z.string().trim()).optional(),
  permisosDenegados: z.array(z.string().trim()).optional(),
});

export type UpdateUsuarioInput = z.infer<typeof updateUsuarioSchema>;

export interface UsuarioSucursalItemDto {
  sucursalId: string;
  nombre: string;
  esMatriz: boolean;
  esPredeterminada: boolean;
}

export interface UsuarioDto {
  id: string;
  empresaId: string | null;
  nombre: string;
  email: string;
  rol: RolUsuario;
  activo: boolean;
  permisosExtra: string[];
  permisosDenegados: string[];
  sucursalesAsignadas: UsuarioSucursalItemDto[];
  createdAt: string;
}

// ----------------------------------------------------------------------------
// CLIENTES (CRM)
// ----------------------------------------------------------------------------

export const clientesQuerySchema = paginationQuerySchema.extend({
  tipoDocumento: z.nativeEnum(TipoDocumentoIdentidad).optional(),
});

export const createClienteSchema = z.object({
  tipoDocumento: z.nativeEnum(TipoDocumentoIdentidad),
  numeroDocumento: z
    .string()
    .trim()
    .min(4, 'Documento inválido')
    .max(20, 'Máximo 20 caracteres'),
  nombres: z.string().trim().min(2, 'Mínimo 2 caracteres').max(120),
  apellidos: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().email('Correo inválido').nullable().optional().or(z.literal('')),
  telefono: z.string().trim().max(30).nullable().optional(),
  direccion: z.string().trim().max(200).nullable().optional(),
});

export type CreateClienteInput = z.infer<typeof createClienteSchema>;

export const updateClienteSchema = createClienteSchema.partial();

export type UpdateClienteInput = z.infer<typeof updateClienteSchema>;

export interface ClienteDto {
  id: string;
  empresaId: string;
  tipoDocumento: TipoDocumentoIdentidad;
  numeroDocumento: string;
  nombres: string;
  apellidos: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  createdAt: string;
}
