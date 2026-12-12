import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EstadoProducto,
  EstadoSincronizacion,
  EstadoVenta,
  MetodoPago,
  type ReportesCoreDto,
  type ReportesResumenQuery,
  type ReporteVentasPeriodDto,
  UnidadMedida,
} from '@saas-erp/shared';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

interface RawTopProductoRow {
  varianteId: string | null;
  sku: string | null;
  nombre: string;
  cantidadVendida: Prisma.Decimal;
  totalVendido: Prisma.Decimal;
}

interface RawVentaDiariaRow {
  fecha: string;
  cantidad: bigint;
  total: Prisma.Decimal;
}

interface RawStockCriticoRow {
  varianteId: string;
  sku: string;
  productoNombre: string;
  unidadMedida: string;
  cantidad: Prisma.Decimal;
  stockMinimo: Prisma.Decimal;
}

interface RawCountRow {
  total: bigint;
}

@Injectable()
export class ReportesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async getCoreResumen(query: ReportesResumenQuery): Promise<ReportesCoreDto> {
    const { empresaId, sucursalId } = this.requireBranchContext();

    const todayLima = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
    }).format(new Date());

    const fechaDesde = query.fechaDesde ?? `${todayLima.slice(0, 7)}-01`;
    const fechaHasta = query.fechaHasta ?? todayLima;

    const rangoStart = new Date(`${fechaDesde}T00:00:00.000-05:00`);
    const rangoEnd = new Date(`${fechaHasta}T23:59:59.999-05:00`);

    if (rangoStart > rangoEnd) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'La fecha inicial no puede ser mayor a la fecha final',
      });
    }

    const hoyStart = new Date(`${todayLima}T00:00:00.000-05:00`);
    const hoyEnd = new Date(`${todayLima}T23:59:59.999-05:00`);
    const mesStart = new Date(`${todayLima.slice(0, 7)}-01T00:00:00.000-05:00`);

    const [
      hoyAgg,
      mesAgg,
      rangoAgg,
      pagosGroup,
      ventasPorDiaRows,
      topProductosRows,
      stockCriticoCountRows,
      stockCriticoRows,
      ventasConAlertasCount,
    ] = await Promise.all([
      this.prisma.venta.aggregate({
        where: {
          sucursalId,
          estado: EstadoVenta.COMPLETADA,
          fechaEmision: { gte: hoyStart, lte: hoyEnd },
        },
        _count: { id: true },
        _sum: { totalVenta: true },
      }),
      this.prisma.venta.aggregate({
        where: {
          sucursalId,
          estado: EstadoVenta.COMPLETADA,
          fechaEmision: { gte: mesStart, lte: hoyEnd },
        },
        _count: { id: true },
        _sum: { totalVenta: true },
      }),
      this.prisma.venta.aggregate({
        where: {
          sucursalId,
          estado: EstadoVenta.COMPLETADA,
          fechaEmision: { gte: rangoStart, lte: rangoEnd },
        },
        _count: { id: true },
        _sum: { totalVenta: true, descuento: true, igv: true },
      }),
      this.prisma.pagoVenta.groupBy({
        by: ['metodoPago'],
        where: {
          venta: {
            empresaId,
            sucursalId,
            estado: EstadoVenta.COMPLETADA,
            fechaEmision: { gte: rangoStart, lte: rangoEnd },
          },
        },
        _count: { id: true },
        _sum: { monto: true },
      }),
      this.prisma.unscoped.$queryRaw<RawVentaDiariaRow[]>(Prisma.sql`
        SELECT
          TO_CHAR((v."fechaEmision" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS fecha,
          COUNT(*)::bigint AS cantidad,
          COALESCE(SUM(v."totalVenta"), 0) AS total
        FROM "Venta" v
        WHERE v."empresaId" = ${empresaId}::uuid
          AND v."sucursalId" = ${sucursalId}::uuid
          AND v.estado = ${EstadoVenta.COMPLETADA}::"EstadoVenta"
          AND (v."fechaEmision" AT TIME ZONE 'UTC') >= ${rangoStart}
          AND (v."fechaEmision" AT TIME ZONE 'UTC') <= ${rangoEnd}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      this.prisma.unscoped.$queryRaw<RawTopProductoRow[]>(Prisma.sql`
        SELECT
          dv."varianteId" AS "varianteId",
          MAX(dv."skuSnapshot") AS sku,
          MAX(dv."nombreSnapshot") AS nombre,
          COALESCE(SUM(dv.cantidad), 0) AS "cantidadVendida",
          COALESCE(SUM(dv.subtotal), 0) AS "totalVendido"
        FROM "DetalleVenta" dv
        INNER JOIN "Venta" v ON v.id = dv."ventaId"
        WHERE v."empresaId" = ${empresaId}::uuid
          AND v."sucursalId" = ${sucursalId}::uuid
          AND v.estado = ${EstadoVenta.COMPLETADA}::"EstadoVenta"
          AND (v."fechaEmision" AT TIME ZONE 'UTC') >= ${rangoStart}
          AND (v."fechaEmision" AT TIME ZONE 'UTC') <= ${rangoEnd}
        GROUP BY COALESCE(dv."varianteId"::text, dv."nombreSnapshot"), dv."varianteId"
        ORDER BY SUM(dv.subtotal) DESC, SUM(dv.cantidad) DESC
        LIMIT ${query.topLimit}
      `),
      this.prisma.unscoped.$queryRaw<RawCountRow[]>(Prisma.sql`
        SELECT COUNT(*)::bigint AS total
        FROM "Variante" v
        INNER JOIN "Producto" p ON p.id = v."productoId"
        LEFT JOIN "Inventario" i
          ON i."varianteId" = v.id
          AND i."sucursalId" = ${sucursalId}::uuid
          AND i."empresaId" = ${empresaId}::uuid
        WHERE v."empresaId" = ${empresaId}::uuid
          AND v."activo" = true
          AND p."estado" <> ${EstadoProducto.INACTIVO}::"EstadoProducto"
          AND v."stockMinimo" > 0
          AND COALESCE(i.cantidad, 0) <= v."stockMinimo"
      `),
      this.prisma.unscoped.$queryRaw<RawStockCriticoRow[]>(Prisma.sql`
        SELECT
          v.id AS "varianteId",
          v.sku AS sku,
          p.nombre AS "productoNombre",
          v."unidadMedida"::text AS "unidadMedida",
          COALESCE(i.cantidad, 0) AS cantidad,
          v."stockMinimo" AS "stockMinimo"
        FROM "Variante" v
        INNER JOIN "Producto" p ON p.id = v."productoId"
        LEFT JOIN "Inventario" i
          ON i."varianteId" = v.id
          AND i."sucursalId" = ${sucursalId}::uuid
          AND i."empresaId" = ${empresaId}::uuid
        WHERE v."empresaId" = ${empresaId}::uuid
          AND v."activo" = true
          AND p."estado" <> ${EstadoProducto.INACTIVO}::"EstadoProducto"
          AND v."stockMinimo" > 0
          AND COALESCE(i.cantidad, 0) <= v."stockMinimo"
        ORDER BY COALESCE(i.cantidad, 0) ASC, p.nombre ASC
        LIMIT 10
      `),
      this.prisma.venta.count({
        where: {
          sucursalId,
          estado: EstadoVenta.COMPLETADA,
          estadoSincronizacion: EstadoSincronizacion.COMPLETADO_CON_ALERTAS,
        },
      }),
    ]);

    const rangoPeriod = this.buildPeriodDto(
      rangoAgg._count.id ?? 0,
      rangoAgg._sum.totalVenta,
    );

    return {
      sucursalId,
      fechaDesde,
      fechaHasta,
      ventasHoy: this.buildPeriodDto(
        hoyAgg._count.id ?? 0,
        hoyAgg._sum.totalVenta,
      ),
      ventasMes: this.buildPeriodDto(
        mesAgg._count.id ?? 0,
        mesAgg._sum.totalVenta,
      ),
      ventasRango: {
        ...rangoPeriod,
        descuentos: new Prisma.Decimal(
          rangoAgg._sum.descuento?.toString() ?? '0',
        ).toFixed(2),
        igv: new Prisma.Decimal(rangoAgg._sum.igv?.toString() ?? '0').toFixed(
          2,
        ),
      },
      desgloseMetodosPago: pagosGroup
        .map((p) => ({
          metodoPago: p.metodoPago as MetodoPago,
          cantidadPagos: p._count.id ?? 0,
          total: new Prisma.Decimal(p._sum.monto?.toString() ?? '0').toFixed(2),
        }))
        .sort((a, b) => Number(b.total) - Number(a.total)),
      ventasPorDia: ventasPorDiaRows.map((d) => ({
        fecha: d.fecha,
        cantidad: Number(d.cantidad),
        total: new Prisma.Decimal(d.total.toString()).toFixed(2),
      })),
      topProductos: topProductosRows.map((p) => ({
        varianteId: p.varianteId,
        sku: p.sku,
        nombre: p.nombre,
        cantidadVendida: new Prisma.Decimal(
          p.cantidadVendida.toString(),
        ).toString(),
        totalVendido: new Prisma.Decimal(p.totalVendido.toString()).toFixed(2),
      })),
      alertasStockCriticoCount: Number(stockCriticoCountRows[0]?.total ?? 0n),
      alertasStockCritico: stockCriticoRows.map((s) => ({
        varianteId: s.varianteId,
        sku: s.sku,
        productoNombre: s.productoNombre,
        unidadMedida: s.unidadMedida as UnidadMedida,
        cantidad: new Prisma.Decimal(s.cantidad.toString()).toString(),
        stockMinimo: new Prisma.Decimal(s.stockMinimo.toString()).toString(),
      })),
      ventasConAlertasCount,
    };
  }

  private buildPeriodDto(
    cantidad: number,
    sumTotal: { toString(): string } | null | undefined,
  ): ReporteVentasPeriodDto {
    const totalDec = new Prisma.Decimal(sumTotal?.toString() ?? '0');
    const ticketProm =
      cantidad > 0
        ? totalDec
            .div(cantidad)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : new Prisma.Decimal(0);

    return {
      cantidad,
      total: totalDec.toFixed(2),
      ticketPromedio: ticketProm.toFixed(2),
    };
  }

  private requireBranchContext(): { empresaId: string; sucursalId: string } {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para consultar reportes',
      });
    }
    const sucursalId = this.tenantContext.getSucursalId();
    if (!sucursalId) {
      throw new BadRequestException({
        code: 'BRANCH_REQUIRED',
        message: 'Se requiere una sucursal activa (X-Sucursal-Id)',
      });
    }
    return { empresaId, sucursalId };
  }
}
