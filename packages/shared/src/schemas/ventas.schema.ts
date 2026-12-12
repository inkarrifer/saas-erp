import { z } from 'zod';
import {
  EstadoSincronizacion,
  EstadoVenta,
  MetodoPago,
  TipoComprobante,
} from '../enums';
import {
  decimalPositiveSchema,
  moneyPositiveSchema,
  moneySchema,
  paginationQuerySchema,
  uuidSchema,
} from './common.schema';

// ----------------------------------------------------------------------------
// CREACIÓN DE VENTA ONLINE (MOTOR POS)
// ----------------------------------------------------------------------------

export const ventaItemCatalogoInputSchema = z.object({
  esComodin: z.literal(false).optional().default(false),
  varianteId: uuidSchema,
  cantidad: decimalPositiveSchema,
});

export const ventaItemComodinInputSchema = z.object({
  esComodin: z.literal(true),
  nombre: z
    .string()
    .trim()
    .min(2, 'El nombre del producto comodín es obligatorio')
    .max(160),
  cantidad: decimalPositiveSchema,
  precioUnitario: moneyPositiveSchema,
});

export const ventaItemInputSchema = z.union([
  ventaItemComodinInputSchema,
  ventaItemCatalogoInputSchema,
]);

export type VentaItemInput = z.infer<typeof ventaItemInputSchema>;

export const pagoVentaInputSchema = z.object({
  metodoPago: z.nativeEnum(MetodoPago),
  monto: moneyPositiveSchema,
  referencia: z.string().trim().max(120).nullable().optional(),
});

export type PagoVentaInput = z.infer<typeof pagoVentaInputSchema>;

export const createVentaSchema = z
  .object({
    clienteId: uuidSchema.nullable().optional(),
    tipoComprobante: z
      .nativeEnum(TipoComprobante)
      .optional()
      .default(TipoComprobante.TICKET),
    clientUuid: uuidSchema.optional(),
    items: z
      .array(ventaItemInputSchema)
      .min(1, 'Debe agregar al menos un producto a la venta')
      .max(100, 'Máximo 100 líneas por venta'),
    descuentoTipo: z
      .enum(['MONTO', 'PORCENTAJE'])
      .optional()
      .default('MONTO'),
    descuentoValor: moneySchema.optional().default('0'),
    pagos: z
      .array(pagoVentaInputSchema)
      .min(1, 'Debe registrar al menos un método de pago')
      .max(10, 'Máximo 10 pagos por venta'),
    montoRecibidoEfectivo: moneySchema.optional(),
  })
  .refine(
    (data) =>
      data.descuentoTipo !== 'PORCENTAJE' || Number(data.descuentoValor) <= 100,
    {
      message: 'El porcentaje de descuento no puede superar 100%',
      path: ['descuentoValor'],
    },
  );

export type CreateVentaInput = z.infer<typeof createVentaSchema>;

export const anularVentaSchema = z.object({
  motivoAnulacion: z
    .string()
    .trim()
    .min(5, 'Indica el motivo de anulación (mínimo 5 caracteres)')
    .max(300),
});

export type AnularVentaInput = z.infer<typeof anularVentaSchema>;

const isoDateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD');

export const ventasQuerySchema = paginationQuerySchema.extend({
  estado: z.nativeEnum(EstadoVenta).optional(),
  estadoSincronizacion: z.nativeEnum(EstadoSincronizacion).optional(),
  tipoComprobante: z.nativeEnum(TipoComprobante).optional(),
  cajaTurnoId: uuidSchema.optional(),
  fechaDesde: isoDateOnlySchema.optional(),
  fechaHasta: isoDateOnlySchema.optional(),
});

export type VentasQuery = z.infer<typeof ventasQuerySchema>;

// ----------------------------------------------------------------------------
// DTOs DE RESPUESTA
// ----------------------------------------------------------------------------

export interface DetalleVentaDto {
  id: string;
  varianteId: string | null;
  skuSnapshot: string | null;
  nombreSnapshot: string;
  esComodin: boolean;
  cantidad: string;
  precioUnitario: string;
  subtotal: string;
}

export interface PagoVentaDto {
  id: string;
  metodoPago: MetodoPago;
  monto: string;
  referencia: string | null;
}

export interface VentaClienteResumenDto {
  id: string;
  tipoDocumento: string;
  numeroDocumento: string;
  nombres: string;
  apellidos: string | null;
}

export interface VentaDto {
  id: string;
  empresaId: string;
  sucursalId: string;
  sucursalNombre: string;
  cajaTurnoId: string | null;
  usuarioId: string;
  usuarioNombre: string;
  clienteId: string | null;
  cliente: VentaClienteResumenDto | null;
  clientUuid: string | null;
  tipoComprobante: TipoComprobante;
  numeroComprobante: string | null;
  subtotal: string;
  descuento: string;
  igv: string;
  totalVenta: string;
  vueltoCalculado: string;
  estado: EstadoVenta;
  estadoSincronizacion: EstadoSincronizacion;
  fechaEmision: string;
  fechaEmisionLocal: string | null;
  motivoAnulacion: string | null;
  anuladaPorId: string | null;
  anuladaPorNombre: string | null;
  anuladaAt: string | null;
  createdAt: string;
  detalles: DetalleVentaDto[];
  pagos: PagoVentaDto[];
}

// ----------------------------------------------------------------------------
// SINCRONIZACIÓN OFFLINE IDEMPOTENTE (POST /ventas/sync)
// ----------------------------------------------------------------------------

export const syncVentaInputSchema = z
  .object({
    clientUuid: uuidSchema,
    fechaEmisionLocal: z
      .string()
      .datetime({ offset: true, message: 'fechaEmisionLocal debe ser ISO 8601 válido' }),
    cajaTurnoId: uuidSchema.optional(),
    clienteId: uuidSchema.nullable().optional(),
    tipoComprobante: z
      .nativeEnum(TipoComprobante)
      .optional()
      .default(TipoComprobante.TICKET),
    items: z
      .array(ventaItemInputSchema)
      .min(1, 'Debe agregar al menos un producto a la venta')
      .max(100, 'Máximo 100 líneas por venta'),
    descuentoTipo: z
      .enum(['MONTO', 'PORCENTAJE'])
      .optional()
      .default('MONTO'),
    descuentoValor: moneySchema.optional().default('0'),
    pagos: z
      .array(pagoVentaInputSchema)
      .min(1, 'Debe registrar al menos un método de pago')
      .max(10, 'Máximo 10 pagos por venta'),
    montoRecibidoEfectivo: moneySchema.optional(),
  })
  .refine(
    (data) =>
      data.descuentoTipo !== 'PORCENTAJE' || Number(data.descuentoValor) <= 100,
    {
      message: 'El porcentaje de descuento no puede superar 100%',
      path: ['descuentoValor'],
    },
  );

export type SyncVentaInput = z.infer<typeof syncVentaInputSchema>;

export const syncVentasBatchSchema = z.object({
  ventas: z
    .array(syncVentaInputSchema)
    .min(1, 'Debe enviar al menos una venta para sincronizar')
    .max(100, 'Máximo 100 ventas por lote'),
});

export type SyncVentasBatchInput = z.infer<typeof syncVentasBatchSchema>;

export type SyncItemStatus = 'SYNCED' | 'ALREADY_SYNCED' | 'FAILED';

export interface SyncVentaResultDto {
  clientUuid: string;
  status: SyncItemStatus;
  ventaId?: string;
  numeroComprobante?: string | null;
  estadoSincronizacion?: EstadoSincronizacion;
  hasStockAlert?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export interface SyncVentasResponseDto {
  totalReceived: number;
  syncedCount: number;
  alreadySyncedCount: number;
  alertCount: number;
  failedCount: number;
  results: SyncVentaResultDto[];
}
