import { z } from 'zod';
import { MetodoPago, UnidadMedida } from '../enums';

const isoDateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD');

export const reportesResumenQuerySchema = z.object({
  fechaDesde: isoDateOnlySchema.optional(),
  fechaHasta: isoDateOnlySchema.optional(),
  topLimit: z.coerce.number().int().min(1).max(20).default(10),
});

export type ReportesResumenQuery = z.infer<typeof reportesResumenQuerySchema>;

export interface ReporteVentasPeriodDto {
  cantidad: number;
  total: string;
  ticketPromedio: string;
}

export interface ReporteVentasRangoDto extends ReporteVentasPeriodDto {
  descuentos: string;
  igv: string;
}

export interface ReporteMetodoPagoDto {
  metodoPago: MetodoPago;
  cantidadPagos: number;
  total: string;
}

export interface ReporteVentaDiariaDto {
  fecha: string;
  cantidad: number;
  total: string;
}

export interface ReporteTopProductoDto {
  varianteId: string | null;
  sku: string | null;
  nombre: string;
  cantidadVendida: string;
  totalVendido: string;
}

export interface ReporteStockCriticoItemDto {
  varianteId: string;
  sku: string;
  productoNombre: string;
  unidadMedida: UnidadMedida;
  cantidad: string;
  stockMinimo: string;
}

export interface ReportesCoreDto {
  sucursalId: string;
  fechaDesde: string;
  fechaHasta: string;
  ventasHoy: ReporteVentasPeriodDto;
  ventasMes: ReporteVentasPeriodDto;
  ventasRango: ReporteVentasRangoDto;
  desgloseMetodosPago: ReporteMetodoPagoDto[];
  ventasPorDia: ReporteVentaDiariaDto[];
  topProductos: ReporteTopProductoDto[];
  alertasStockCriticoCount: number;
  alertasStockCritico: ReporteStockCriticoItemDto[];
  ventasConAlertasCount: number;
}
