import { z } from 'zod';
import {
  CodigoModulo,
  EstadoEmpresa,
  MetodoPago,
  RolUsuario,
} from '../enums';

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'El correo es obligatorio' })
    .trim()
    .email('Correo electrónico inválido')
    .toLowerCase(),
  password: z
    .string({ required_error: 'La contraseña es obligatoria' })
    .min(6, 'La contraseña debe tener al menos 6 caracteres'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z
    .string({ required_error: 'refreshToken es obligatorio' })
    .min(16, 'refreshToken inválido'),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(16).optional(),
  all: z.boolean().optional().default(false),
});

export type LogoutInput = z.infer<typeof logoutSchema>;

export interface AuthUserDto {
  id: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  empresaId: string | null;
  avatarUrl: string | null;
  permisosEfectivos: string[];
}

export interface AuthEmpresaDto {
  id: string;
  nombre: string;
  ruc: string | null;
  slug: string;
  estado: EstadoEmpresa;
}

export interface AuthConfiguracionDto {
  nombreComercial: string;
  monedaSimbolo: string;
  colorPrimario: string;
  igvPorcentaje: string;
  limiteDescuentoCajero: string;
  requiereAutorizacionDescuento: boolean;
  permitirStockNegativo: boolean;
  permitirVentaRapidaComodin: boolean;
  metodosPagoActivos: MetodoPago[];
  logoUrl: string | null;
  mensajePieTicket: string;
}

export interface AuthSucursalDto {
  id: string;
  nombre: string;
  esMatriz: boolean;
  esPredeterminada: boolean;
}

export interface AuthTokensDto {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface AuthMeResponse {
  user: AuthUserDto;
  empresa: AuthEmpresaDto | null;
  configuracion: AuthConfiguracionDto | null;
  modulosActivos: CodigoModulo[];
  sucursalesPermitidas: AuthSucursalDto[];
}

export interface AuthLoginResponse extends AuthMeResponse {
  tokens: AuthTokensDto;
}
