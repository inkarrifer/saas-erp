import { z } from 'zod';
import { TipoMovimientoInventario, UnidadMedida } from '../enums';
import type { VarianteAtributoValue } from './catalogo.schema';
import {
  decimalNonNegativeSchema,
  decimalPositiveSchema,
  moneySchema,
  paginationQuerySchema,
  uuidSchema,
} from './common.schema';

const optionalBooleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

// ----------------------------------------------------------------------------
// INVENTARIO POR SUCURSAL
// ----------------------------------------------------------------------------

export const inventarioQuerySchema = paginationQuerySchema.extend({
  categoriaId: uuidSchema.optional(),
  soloStockCritico: optionalBooleanQuerySchema,
  soloConStock: optionalBooleanQuerySchema,
});

export type InventarioQuery = z.infer<typeof inventarioQuerySchema>;

export interface InventarioItemDto {
  varianteId: string;
  productoId: string;
  productoNombre: string;
  productoImagenUrl: string | null;
  categoriaNombre: string | null;
  sku: string;
  codigoBarras: string | null;
  unidadMedida: UnidadMedida;
  permiteDecimales: boolean;
  precioCompra: string;
  precioVenta: string;
  stockMinimo: string;
  atributos: Record<string, VarianteAtributoValue>;
  sucursalId: string;
  cantidad: string;
  tieneRegistroInventario: boolean;
  bajoStockMinimo: boolean;
  updatedAt: string | null;
}

export interface InventarioResumenDto {
  totalSkus: number;
  totalStockCritico: number;
  valorCostoTotal: string;
  valorVentaTotal: string;
}

// ----------------------------------------------------------------------------
// SALDO INICIAL, AJUSTES Y TRANSFERENCIAS
// ----------------------------------------------------------------------------

export const saldoInicialSchema = z.object({
  varianteId: uuidSchema,
  cantidad: decimalPositiveSchema,
  costoUnitario: moneySchema.optional(),
  nota: z.string().trim().max(250).nullable().optional(),
});

export type SaldoInicialInput = z.infer<typeof saldoInicialSchema>;

export const ajusteInventarioSchema = z.object({
  varianteId: uuidSchema,
  tipo: z.enum([
    TipoMovimientoInventario.AJUSTE_POSITIVO,
    TipoMovimientoInventario.AJUSTE_NEGATIVO,
  ]),
  cantidad: decimalPositiveSchema,
  nota: z
    .string()
    .trim()
    .min(3, 'Indica el motivo del ajuste (mínimo 3 caracteres)')
    .max(250),
});

export type AjusteInventarioInput = z.infer<typeof ajusteInventarioSchema>;

export const transferenciaItemSchema = z.object({
  varianteId: uuidSchema,
  cantidad: decimalPositiveSchema,
});

export type TransferenciaItemInput = z.infer<typeof transferenciaItemSchema>;

export const transferenciaInventarioSchema = z.object({
  sucursalDestinoId: uuidSchema,
  nota: z.string().trim().max(250).nullable().optional(),
  items: z
    .array(transferenciaItemSchema)
    .min(1, 'Agrega al menos una variante para transferir')
    .max(50, 'Máximo 50 ítems por transferencia'),
});

export type TransferenciaInventarioInput = z.infer<
  typeof transferenciaInventarioSchema
>;

export interface SucursalDestinoDto {
  id: string;
  nombre: string;
  direccion: string | null;
  esMatriz: boolean;
}

// ----------------------------------------------------------------------------
// KARDEX (MOVIMIENTOS DE INVENTARIO)
// ----------------------------------------------------------------------------

const isoDateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato YYYY-MM-DD');

export const kardexQuerySchema = paginationQuerySchema.extend({
  varianteId: uuidSchema.optional(),
  tipo: z.nativeEnum(TipoMovimientoInventario).optional(),
  fechaDesde: isoDateOnlySchema.optional(),
  fechaHasta: isoDateOnlySchema.optional(),
});

export type KardexQuery = z.infer<typeof kardexQuerySchema>;

export interface MovimientoInventarioDto {
  id: string;
  empresaId: string;
  varianteId: string;
  sku: string;
  productoId: string;
  productoNombre: string;
  unidadMedida: UnidadMedida;
  sucursalId: string;
  sucursalNombre: string;
  usuarioId: string | null;
  usuarioNombre: string | null;
  tipo: TipoMovimientoInventario;
  cantidadDelta: string;
  stockAnterior: string;
  stockNuevo: string;
  costoUnitario: string | null;
  referenciaId: string | null;
  nota: string | null;
  createdAt: string;
}

export interface TransferenciaResponseDto {
  referenciaId: string;
  sucursalOrigenId: string;
  sucursalDestinoId: string;
  totalItems: number;
  movimientosSalida: MovimientoInventarioDto[];
  movimientosEntrada: MovimientoInventarioDto[];
}

// ----------------------------------------------------------------------------
// INVENTARIO CONSOLIDADO MULTI-SUCURSAL Y MATRIZ AUDITABLE
// ----------------------------------------------------------------------------

export interface InventarioConsolidadoSucursalDto {
  sucursalId: string;
  sucursalNombre: string;
  esMatriz: boolean;
  cantidad: string;
  tieneRegistro: boolean;
}

export interface InventarioConsolidadoItemDto {
  varianteId: string;
  productoId: string;
  productoNombre: string;
  productoImagenUrl: string | null;
  categoriaNombre: string | null;
  sku: string;
  unidadMedida: UnidadMedida;
  permiteDecimales: boolean;
  stockMinimo: string;
  cantidadTotal: string;
  sucursales: InventarioConsolidadoSucursalDto[];
}

export const ajusteMatrizSucursalItemSchema = z.object({
  sucursalId: uuidSchema,
  cantidadObjetivo: decimalNonNegativeSchema,
});

export const ajusteMatrizInventarioSchema = z.object({
  varianteId: uuidSchema,
  nota: z
    .string()
    .trim()
    .min(3, 'Indica el motivo del ajuste matriz (mínimo 3 caracteres)')
    .max(250),
  ajustes: z
    .array(ajusteMatrizSucursalItemSchema)
    .min(1, 'Debe incluir al menos una sucursal')
    .max(50),
});

export type AjusteMatrizInventarioInput = z.infer<
  typeof ajusteMatrizInventarioSchema
>;

export interface AjusteMatrizResponseDto {
  varianteId: string;
  movimientosGenerados: number;
  movimientos: MovimientoInventarioDto[];
}
