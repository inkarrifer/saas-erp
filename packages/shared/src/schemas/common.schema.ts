import { z } from 'zod';

export const uuidSchema = z.string().uuid({ message: 'UUID inválido' });

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Debe ser un color hexadecimal válido (#RRGGBB)');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface ApiErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  timestamp: string;
  path: string;
  requestId?: string;
}

export const decimalPositiveSchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'string' ? val.trim() : val.toString()))
  .refine((val) => /^\d+(\.\d{1,3})?$/.test(val) && Number(val) > 0, {
    message: 'Debe ser un número positivo con hasta 3 decimales',
  });

export const decimalNonNegativeSchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'string' ? val.trim() : val.toString()))
  .refine((val) => /^\d+(\.\d{1,3})?$/.test(val) && Number(val) >= 0, {
    message: 'Debe ser un número mayor o igual a 0 con hasta 3 decimales',
  });

export const moneySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'string' ? val.trim() : val.toString()))
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
    message: 'Debe ser un monto válido con hasta 2 decimales',
  });

export const moneyPositiveSchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'string' ? val.trim() : val.toString()))
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) > 0, {
    message: 'Debe ser un monto mayor a 0 con hasta 2 decimales',
  });
