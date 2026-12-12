import { z } from 'zod';
import { EstadoCaja, MetodoPago, TipoMovimientoCaja } from '../enums';
import {
  moneyPositiveSchema,
  moneySchema,
  paginationQuerySchema,
} from './common.schema';

// ----------------------------------------------------------------------------
// BILLETEO PERÚ (S/ 200..10 billetes y S/ 5..0.10 monedas)
// ----------------------------------------------------------------------------

export const DENOMINACIONES_BILLETEO = [
  '200',
  '100',
  '50',
  '20',
  '10',
  '5',
  '2',
  '1',
  '0.50',
  '0.20',
  '0.10',
] as const;

export type DenominacionBilleteo = (typeof DENOMINACIONES_BILLETEO)[number];

export const BILLETEO_META: Record<
  DenominacionBilleteo,
  { valor: number; tipo: 'BILLETE' | 'MONEDA'; label: string }
> = {
  '200': { valor: 200, tipo: 'BILLETE', label: '200' },
  '100': { valor: 100, tipo: 'BILLETE', label: '100' },
  '50': { valor: 50, tipo: 'BILLETE', label: '50' },
  '20': { valor: 20, tipo: 'BILLETE', label: '20' },
  '10': { valor: 10, tipo: 'BILLETE', label: '10' },
  '5': { valor: 5, tipo: 'MONEDA', label: '5' },
  '2': { valor: 2, tipo: 'MONEDA', label: '2' },
  '1': { valor: 1, tipo: 'MONEDA', label: '1' },
  '0.50': { valor: 0.5, tipo: 'MONEDA', label: '0.50' },
  '0.20': { valor: 0.2, tipo: 'MONEDA', label: '0.20' },
  '0.10': { valor: 0.1, tipo: 'MONEDA', label: '0.10' },
};

export const billeteoDetalleSchema = z.object({
  '200': z.coerce.number().int().min(0).max(100000).default(0),
  '100': z.coerce.number().int().min(0).max(100000).default(0),
  '50': z.coerce.number().int().min(0).max(100000).default(0),
  '20': z.coerce.number().int().min(0).max(100000).default(0),
  '10': z.coerce.number().int().min(0).max(100000).default(0),
  '5': z.coerce.number().int().min(0).max(100000).default(0),
  '2': z.coerce.number().int().min(0).max(100000).default(0),
  '1': z.coerce.number().int().min(0).max(100000).default(0),
  '0.50': z.coerce.number().int().min(0).max(100000).default(0),
  '0.20': z.coerce.number().int().min(0).max(100000).default(0),
  '0.10': z.coerce.number().int().min(0).max(100000).default(0),
});

export type BilleteoDetalle = z.infer<typeof billeteoDetalleSchema>;

// ----------------------------------------------------------------------------
// CAJA / TURNOS Y MOVIMIENTOS MANUALES
// ----------------------------------------------------------------------------

export const abrirCajaSchema = z.object({
  montoInicial: moneySchema.default('0'),
  observaciones: z.string().trim().max(300).nullable().optional(),
});

export type AbrirCajaInput = z.infer<typeof abrirCajaSchema>;

export const registrarMovimientoCajaSchema = z.object({
  tipo: z.nativeEnum(TipoMovimientoCaja),
  monto: moneyPositiveSchema,
  motivo: z
    .string()
    .trim()
    .min(3, 'Indica el motivo del movimiento (mínimo 3 caracteres)')
    .max(250),
});

export type RegistrarMovimientoCajaInput = z.infer<
  typeof registrarMovimientoCajaSchema
>;

export const cerrarCajaSchema = z
  .object({
    billeteoDetalle: billeteoDetalleSchema.optional(),
    efectivoRealCaja: moneySchema.optional(),
    observaciones: z.string().trim().max(300).nullable().optional(),
  })
  .refine(
    (val) =>
      val.billeteoDetalle !== undefined || val.efectivoRealCaja !== undefined,
    {
      message: 'Debe enviar el conteo por billeteo o el efectivo real contado',
    },
  );

export type CerrarCajaInput = z.infer<typeof cerrarCajaSchema>;

export const cajaHistorialQuerySchema = paginationQuerySchema.extend({
  estado: z.nativeEnum(EstadoCaja).optional(),
  fechaDesde: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD')
    .optional(),
  fechaHasta: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD')
    .optional(),
});

export type CajaHistorialQuery = z.infer<typeof cajaHistorialQuerySchema>;

export interface MovimientoCajaDto {
  id: string;
  empresaId: string;
  cajaTurnoId: string;
  usuarioId: string;
  usuarioNombre: string;
  tipo: TipoMovimientoCaja;
  monto: string;
  motivo: string;
  createdAt: string;
}

export interface DesgloseMetodoPagoCajaDto {
  metodoPago: MetodoPago;
  total: string;
}

export interface CajaTurnoDto {
  id: string;
  empresaId: string;
  sucursalId: string;
  sucursalNombre: string;
  usuarioAperturaId: string;
  usuarioAperturaNombre: string;
  usuarioCierreId: string | null;
  usuarioCierreNombre: string | null;
  estado: EstadoCaja;
  montoInicial: string;
  fechaApertura: string;
  fechaCierre: string | null;
  totalEfectivoSistema: string;
  totalDigitalSistema: string;
  totalIngresos: string;
  totalEgresos: string;
  totalRetiros: string;
  montoCalculadoSistema: string;
  efectivoRealCaja: string;
  diferencia: string;
  cantidadVentas: number;
  totalVentas: string;
  desgloseMetodosPago: DesgloseMetodoPagoCajaDto[];
  billeteoDetalle: BilleteoDetalle | null;
  observaciones: string | null;
  movimientos: MovimientoCajaDto[];
}
