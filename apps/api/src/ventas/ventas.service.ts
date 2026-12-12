import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type AnularVentaInput,
  type CreateVentaInput,
  EstadoCaja,
  EstadoProducto,
  EstadoSincronizacion,
  EstadoVenta,
  MetodoPago,
  type PaginatedResponse,
  PERMISSIONS,
  type SyncVentaInput,
  type SyncVentaResultDto,
  type SyncVentasBatchInput,
  type SyncVentasResponseDto,
  TipoComprobante,
  TipoMovimientoInventario,
  type VentaDto,
  type VentasQuery,
} from '@saas-erp/shared';
import { randomUUID } from 'node:crypto';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

interface LockedInventarioRow {
  id: string;
  varianteId: string;
  sucursalId: string;
  cantidad: Prisma.Decimal;
}

interface LockedVentaRow {
  id: string;
  sucursalId: string;
  estado: string;
}

const COMPROBANTE_PREFIX: Record<TipoComprobante, string> = {
  [TipoComprobante.TICKET]: 'TK01',
  [TipoComprobante.NOTA_VENTA]: 'NV01',
  [TipoComprobante.BOLETA]: 'B001',
  [TipoComprobante.FACTURA]: 'F001',
};

@Injectable()
export class VentasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list(query: VentasQuery): Promise<PaginatedResponse<VentaDto>> {
    const { sucursalId } = this.requireBranchContext();

    const fechaFilter: Prisma.DateTimeFilter = {};
    if (query.fechaDesde) {
      fechaFilter.gte = new Date(`${query.fechaDesde}T00:00:00.000Z`);
    }
    if (query.fechaHasta) {
      fechaFilter.lte = new Date(`${query.fechaHasta}T23:59:59.999Z`);
    }

    const where: Prisma.VentaWhereInput = {
      sucursalId,
      ...(query.estado ? { estado: query.estado } : {}),
      ...(query.estadoSincronizacion
        ? { estadoSincronizacion: query.estadoSincronizacion }
        : {}),
      ...(query.tipoComprobante
        ? { tipoComprobante: query.tipoComprobante }
        : {}),
      ...(query.cajaTurnoId ? { cajaTurnoId: query.cajaTurnoId } : {}),
      ...(query.fechaDesde || query.fechaHasta
        ? { fechaEmision: fechaFilter }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                numeroComprobante: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                cliente: {
                  OR: [
                    {
                      nombres: { contains: query.search, mode: 'insensitive' },
                    },
                    {
                      numeroDocumento: {
                        contains: query.search,
                        mode: 'insensitive',
                      },
                    },
                  ],
                },
              },
              {
                detalles: {
                  some: {
                    nombreSnapshot: {
                      contains: query.search,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.venta.count({ where }),
      this.prisma.venta.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ fechaEmision: 'desc' }, { createdAt: 'desc' }],
        include: {
          sucursal: { select: { nombre: true } },
          usuario: { select: { nombre: true } },
          anuladaPor: { select: { nombre: true } },
          cliente: {
            select: {
              id: true,
              tipoDocumento: true,
              numeroDocumento: true,
              nombres: true,
              apellidos: true,
            },
          },
          detalles: true,
          pagos: true,
        },
      }),
    ]);

    return {
      items: rows.map((r) => this.toDto(r, '0.00')),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findById(id: string): Promise<VentaDto> {
    const { sucursalId } = this.requireBranchContext();

    const row = await this.prisma.venta.findUnique({
      where: { id },
      include: {
        sucursal: { select: { nombre: true } },
        usuario: { select: { nombre: true } },
        anuladaPor: { select: { nombre: true } },
        cliente: {
          select: {
            id: true,
            tipoDocumento: true,
            numeroDocumento: true,
            nombres: true,
            apellidos: true,
          },
        },
        detalles: true,
        pagos: true,
      },
    });

    if (!row) {
      throw new NotFoundException({
        code: 'VENTA_NOT_FOUND',
        message: 'Venta no encontrada',
      });
    }

    if (row.sucursalId !== sucursalId) {
      throw new ForbiddenException({
        code: 'VENTA_BRANCH_MISMATCH',
        message: 'El comprobante pertenece a otra sucursal',
      });
    }

    return this.toDto(row, '0.00');
  }

  async create(input: CreateVentaInput): Promise<VentaDto> {
    const context = this.requireBranchContext();

    const result = await this.prisma.$transaction((tx) =>
      this.executeSaleInTx(tx, context, input, {
        isOfflineSync: false,
      }),
    );

    const created = await this.prisma.venta.findUniqueOrThrow({
      where: { id: result.ventaId },
      include: {
        sucursal: { select: { nombre: true } },
        usuario: { select: { nombre: true } },
        anuladaPor: { select: { nombre: true } },
        cliente: {
          select: {
            id: true,
            tipoDocumento: true,
            numeroDocumento: true,
            nombres: true,
            apellidos: true,
          },
        },
        detalles: true,
        pagos: true,
      },
    });

    return this.toDto(created, result.vueltoCalculado);
  }

  async syncBatch(
    batch: SyncVentasBatchInput,
  ): Promise<SyncVentasResponseDto> {
    const context = this.requireBranchContext();

    const results: SyncVentaResultDto[] = [];
    let syncedCount = 0;
    let alreadySyncedCount = 0;
    let alertCount = 0;
    let failedCount = 0;

    for (const ventaInput of batch.ventas) {
      try {
        const res = await this.prisma.$transaction((tx) =>
          this.executeSaleInTx(tx, context, ventaInput, {
            isOfflineSync: true,
            fechaEmisionLocal: new Date(ventaInput.fechaEmisionLocal),
            preferredCajaTurnoId: ventaInput.cajaTurnoId,
          }),
        );

        if (res.alreadySynced) {
          alreadySyncedCount += 1;
          results.push({
            clientUuid: ventaInput.clientUuid,
            status: 'ALREADY_SYNCED',
            ventaId: res.ventaId,
            numeroComprobante: res.numeroComprobante,
            estadoSincronizacion: res.estadoSincronizacion,
            hasStockAlert:
              res.estadoSincronizacion ===
              EstadoSincronizacion.COMPLETADO_CON_ALERTAS,
          });
        } else {
          syncedCount += 1;
          const hasAlert =
            res.estadoSincronizacion ===
            EstadoSincronizacion.COMPLETADO_CON_ALERTAS;
          if (hasAlert) alertCount += 1;
          results.push({
            clientUuid: ventaInput.clientUuid,
            status: 'SYNCED',
            ventaId: res.ventaId,
            numeroComprobante: res.numeroComprobante,
            estadoSincronizacion: res.estadoSincronizacion,
            hasStockAlert: hasAlert,
          });
        }
      } catch (err) {
        failedCount += 1;
        const parsed = this.extractSyncError(err);
        results.push({
          clientUuid: ventaInput.clientUuid,
          status: 'FAILED',
          errorCode: parsed.code,
          errorMessage: parsed.message,
        });
      }
    }

    return {
      totalReceived: batch.ventas.length,
      syncedCount,
      alreadySyncedCount,
      alertCount,
      failedCount,
      results,
    };
  }

  private async executeSaleInTx(
    tx: Prisma.TransactionClient,
    context: { empresaId: string; sucursalId: string; usuarioId: string },
    input: CreateVentaInput | SyncVentaInput,
    options: {
      isOfflineSync: boolean;
      fechaEmisionLocal?: Date;
      preferredCajaTurnoId?: string;
    },
  ): Promise<{
    ventaId: string;
    numeroComprobante: string | null;
    estadoSincronizacion: EstadoSincronizacion;
    vueltoCalculado: string;
    alreadySynced: boolean;
  }> {
    const { empresaId, sucursalId, usuarioId } = context;

    // 0. Idempotencia por (empresaId, clientUuid)
    if (input.clientUuid) {
      const existingByUuid = await tx.venta.findUnique({
        where: {
          empresaId_clientUuid: {
            empresaId,
            clientUuid: input.clientUuid,
          },
        },
        select: {
          id: true,
          numeroComprobante: true,
          estadoSincronizacion: true,
        },
      });
      if (existingByUuid) {
        return {
          ventaId: existingByUuid.id,
          numeroComprobante: existingByUuid.numeroComprobante,
          estadoSincronizacion:
            existingByUuid.estadoSincronizacion as EstadoSincronizacion,
          vueltoCalculado: '0.00',
          alreadySynced: true,
        };
      }
    }

    // 1. Validar CajaTurno ABIERTA en esta sucursal
    const cajasAbiertas = options.preferredCajaTurnoId
      ? await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT id
          FROM "CajaTurno"
          WHERE "empresaId" = ${empresaId}::uuid
            AND "sucursalId" = ${sucursalId}::uuid
            AND estado = ${EstadoCaja.ABIERTA}::"EstadoCaja"
            AND (id = ${options.preferredCajaTurnoId}::uuid OR "usuarioAperturaId" = ${usuarioId}::uuid)
          ORDER BY (id = ${options.preferredCajaTurnoId}::uuid) DESC, "fechaApertura" DESC
          LIMIT 1
          FOR UPDATE
        `)
      : await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT id
          FROM "CajaTurno"
          WHERE "empresaId" = ${empresaId}::uuid
            AND "sucursalId" = ${sucursalId}::uuid
            AND "usuarioAperturaId" = ${usuarioId}::uuid
            AND estado = ${EstadoCaja.ABIERTA}::"EstadoCaja"
          ORDER BY "fechaApertura" DESC
          LIMIT 1
          FOR UPDATE
        `);

    const cajaActiva = cajasAbiertas[0];
    if (!cajaActiva) {
      throw new ConflictException({
        code: 'CAJA_NOT_OPEN',
        message:
          'Debes abrir un turno de caja en esta sucursal antes de registrar ventas',
      });
    }

    // 2. Leer ConfiguracionEmpresa
    const config = await tx.configuracionEmpresa.findUnique({
      where: { empresaId },
    });
    const igvPorcentaje = new Prisma.Decimal(
      config?.igvPorcentaje?.toString() ?? '18.00',
    );
    const limiteDescuentoCajero = new Prisma.Decimal(
      config?.limiteDescuentoCajero?.toString() ?? '60.00',
    );
    const requiereAutorizacionDescuento =
      config?.requiereAutorizacionDescuento ?? false;
    const permitirStockNegativo = config?.permitirStockNegativo ?? false;
    const permitirVentaRapidaComodin =
      config?.permitirVentaRapidaComodin ?? true;
    const metodosPagoActivos = new Set<string>(
      (config?.metodosPagoActivos as string[] | undefined) ?? [
        MetodoPago.EFECTIVO,
        MetodoPago.TARJETA,
        MetodoPago.YAPE,
        MetodoPago.PLIN,
      ],
    );

    // 3. Validar métodos de pago habilitados
    for (const pago of input.pagos) {
      if (!metodosPagoActivos.has(pago.metodoPago)) {
        throw new BadRequestException({
          code: 'PAYMENT_METHOD_DISABLED',
          message: `El método de pago ${pago.metodoPago} no está habilitado en la configuración de la empresa`,
        });
      }
    }

    // 4. Validar cliente pertenece al tenant (si se envió)
    if (input.clienteId) {
      const cliente = await tx.cliente.findFirst({
        where: { id: input.clienteId, empresaId },
        select: { id: true },
      });
      if (!cliente) {
        throw new BadRequestException({
          code: 'CLIENTE_NOT_FOUND',
          message: 'El cliente seleccionado no pertenece a esta empresa',
        });
      }
    }

    // 5. Validar permiso y configuración de ítems comodín
    const hasComodin = input.items.some((item) => item.esComodin === true);
    if (hasComodin) {
      if (!permitirVentaRapidaComodin) {
        throw new ForbiddenException({
          code: 'COMODIN_DISABLED',
          message:
            'La venta rápida (productos comodín) está deshabilitada en esta empresa',
        });
      }
      if (!this.hasPermission(PERMISSIONS.POS_VENTA_COMODIN)) {
        throw new ForbiddenException({
          code: 'PERMISSION_DENIED',
          message:
            'No tienes permiso para registrar productos comodín en el POS',
        });
      }
    }

    // 6. Cargar variantes de catálogo y bloquear inventario en orden ascendente por varianteId
    const catalogQtyByVariante = new Map<string, Prisma.Decimal>();
    for (const item of input.items) {
      if (item.esComodin) continue;
      const qty = new Prisma.Decimal(item.cantidad);
      const prev =
        catalogQtyByVariante.get(item.varianteId) ?? new Prisma.Decimal(0);
      catalogQtyByVariante.set(item.varianteId, prev.plus(qty));
    }

    const sortedVarianteIds = Array.from(catalogQtyByVariante.keys()).sort(
      (a, b) => a.localeCompare(b),
    );

    const variantesMap = new Map<
      string,
      {
        id: string;
        sku: string;
        unidadMedida: string;
        permiteDecimales: boolean;
        precioCompra: Prisma.Decimal;
        precioVenta: Prisma.Decimal;
        activo: boolean;
        producto: { id: string; nombre: string; estado: string };
      }
    >();

    if (sortedVarianteIds.length > 0) {
      const variantesRows = await tx.variante.findMany({
        where: {
          empresaId,
          id: { in: sortedVarianteIds },
        },
        include: {
          producto: {
            select: { id: true, nombre: true, estado: true },
          },
        },
      });

      for (const v of variantesRows) {
        variantesMap.set(v.id, v);
      }

      for (const varianteId of sortedVarianteIds) {
        const v = variantesMap.get(varianteId);
        if (!v) {
          throw new NotFoundException({
            code: 'VARIANTE_NOT_FOUND',
            message:
              'Una de las variantes seleccionadas no existe en tu empresa',
          });
        }
        if (!v.activo || v.producto.estado !== EstadoProducto.ACTIVO) {
          throw new BadRequestException({
            code: 'VARIANTE_INACTIVE',
            message: `El producto ${v.producto.nombre} (${v.sku}) no está activo para la venta`,
          });
        }
      }
    }

    for (const item of input.items) {
      if (item.esComodin) continue;
      const v = variantesMap.get(item.varianteId)!;
      const qty = new Prisma.Decimal(item.cantidad);
      if (!v.permiteDecimales && !qty.isInteger()) {
        throw new BadRequestException({
          code: 'DECIMAL_NOT_ALLOWED',
          message: `La variante ${v.sku} (${v.unidadMedida}) no admite cantidades decimales`,
        });
      }
    }

    // Bloqueo pesimista SELECT ... FOR UPDATE ordenado ascendentemente por varianteId
    const lockedInvMap = new Map<string, LockedInventarioRow>();
    let hasOfflineOverdraftAlert = false;

    for (const varianteId of sortedVarianteIds) {
      await this.ensureInventarioRow(tx, empresaId, varianteId, sucursalId);
      const locked = await this.lockInventarioRow(
        tx,
        empresaId,
        varianteId,
        sucursalId,
      );
      lockedInvMap.set(varianteId, locked);

      const requestedQty = catalogQtyByVariante.get(varianteId)!;
      const stockActual = new Prisma.Decimal(locked.cantidad.toString());
      if (stockActual.lt(requestedQty)) {
        if (options.isOfflineSync) {
          // En sincronización offline no bloqueamos ventas ya cobradas físicamente; marcamos alerta si no permite negativo
          if (!permitirStockNegativo) {
            hasOfflineOverdraftAlert = true;
          }
        } else if (!permitirStockNegativo) {
          const v = variantesMap.get(varianteId)!;
          throw new ConflictException({
            code: 'INSUFFICIENT_STOCK',
            message: `Stock insuficiente para ${v.producto.nombre} (${v.sku}): disponible ${stockActual.toString()}, solicitado ${requestedQty.toString()}`,
          });
        }
      }
    }

    // 7. Calcular subtotales, descuento, IGV y total 100% en servidor con Prisma.Decimal
    let brutoTotal = new Prisma.Decimal(0);
    const detalleWrites: Array<{
      varianteId: string | null;
      skuSnapshot: string | null;
      nombreSnapshot: string;
      esComodin: boolean;
      cantidad: string;
      precioUnitario: string;
      costoUnitarioSnap: string;
      subtotal: string;
    }> = [];

    for (const item of input.items) {
      const qty = new Prisma.Decimal(item.cantidad);
      if (item.esComodin) {
        const unitPrice = new Prisma.Decimal(item.precioUnitario);
        const lineSubtotal = unitPrice
          .mul(qty)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        brutoTotal = brutoTotal.plus(lineSubtotal);

        detalleWrites.push({
          varianteId: null,
          skuSnapshot: null,
          nombreSnapshot: item.nombre,
          esComodin: true,
          cantidad: qty.toFixed(3),
          precioUnitario: unitPrice.toFixed(2),
          costoUnitarioSnap: '0.00',
          subtotal: lineSubtotal.toFixed(2),
        });
      } else {
        const v = variantesMap.get(item.varianteId)!;
        const unitPrice = new Prisma.Decimal(v.precioVenta.toString());
        const unitCost = new Prisma.Decimal(v.precioCompra.toString());
        const lineSubtotal = unitPrice
          .mul(qty)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        brutoTotal = brutoTotal.plus(lineSubtotal);

        detalleWrites.push({
          varianteId: v.id,
          skuSnapshot: v.sku,
          nombreSnapshot: v.producto.nombre,
          esComodin: false,
          cantidad: qty.toFixed(3),
          precioUnitario: unitPrice.toFixed(2),
          costoUnitarioSnap: unitCost.toFixed(2),
          subtotal: lineSubtotal.toFixed(2),
        });
      }
    }

    const descuentoValorDec = new Prisma.Decimal(input.descuentoValor ?? '0');
    const descuentoMonto =
      input.descuentoTipo === 'PORCENTAJE'
        ? brutoTotal
            .mul(descuentoValorDec)
            .div(100)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : descuentoValorDec.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (descuentoMonto.gt(brutoTotal)) {
      throw new BadRequestException({
        code: 'INVALID_DISCOUNT',
        message: 'El descuento no puede superar el subtotal de la venta',
      });
    }

    if (descuentoMonto.gt(0)) {
      const pctEfectivo = brutoTotal.gt(0)
        ? descuentoMonto.div(brutoTotal).mul(100)
        : new Prisma.Decimal(0);
      const hasExtraDiscountPerm = this.hasPermission(
        PERMISSIONS.POS_DESCUENTO_EXTRA,
      );

      if (requiereAutorizacionDescuento && !hasExtraDiscountPerm) {
        throw new ForbiddenException({
          code: 'DISCOUNT_AUTHORIZATION_REQUIRED',
          message:
            'La empresa requiere autorización de supervisor para aplicar descuentos',
        });
      }

      if (!hasExtraDiscountPerm && pctEfectivo.gt(limiteDescuentoCajero)) {
        throw new ForbiddenException({
          code: 'DISCOUNT_LIMIT_EXCEEDED',
          message: `El descuento (${pctEfectivo.toFixed(2)}%) supera tu límite permitido (${limiteDescuentoCajero.toFixed(2)}%)`,
        });
      }
    }

    const totalVenta = brutoTotal.minus(descuentoMonto);
    const igvDivisor = igvPorcentaje.div(100).plus(1);
    const subtotalNeto = igvPorcentaje.gt(0)
      ? totalVenta
          .div(igvDivisor)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      : totalVenta;
    const igv = totalVenta.minus(subtotalNeto);

    // 8. Validar pagos mixtos exactamente iguales a totalVenta
    let sumaPagos = new Prisma.Decimal(0);
    let pagoEfectivo = new Prisma.Decimal(0);
    for (const p of input.pagos) {
      const montoPago = new Prisma.Decimal(p.monto);
      sumaPagos = sumaPagos.plus(montoPago);
      if (p.metodoPago === MetodoPago.EFECTIVO) {
        pagoEfectivo = pagoEfectivo.plus(montoPago);
      }
    }

    if (!sumaPagos.eq(totalVenta)) {
      throw new BadRequestException({
        code: 'PAYMENT_SUM_MISMATCH',
        message: `La suma de pagos (${sumaPagos.toFixed(2)}) debe coincidir exactamente con el total de la venta (${totalVenta.toFixed(2)})`,
      });
    }

    let vuelto = new Prisma.Decimal(0);
    if (input.montoRecibidoEfectivo !== undefined) {
      const recibido = new Prisma.Decimal(input.montoRecibidoEfectivo);
      if (recibido.lt(pagoEfectivo)) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_CASH_RECEIVED',
          message:
            'El efectivo recibido es menor al monto a cobrar en efectivo',
        });
      }
      vuelto = recibido.minus(pagoEfectivo);
    }

    // 9. Persistir Venta, DetalleVenta, PagoVenta, actualizar Inventario y registrar Kardex
    const newVentaId = randomUUID();
    const tipoComprobante = input.tipoComprobante ?? TipoComprobante.TICKET;
    const prefix = COMPROBANTE_PREFIX[tipoComprobante] ?? 'TK01';
    const numeroComprobante = `${prefix}-${newVentaId.slice(0, 8).toUpperCase()}`;

    const estadoSincronizacion = options.isOfflineSync
      ? hasOfflineOverdraftAlert
        ? EstadoSincronizacion.COMPLETADO_CON_ALERTAS
        : EstadoSincronizacion.COMPLETADO
      : EstadoSincronizacion.COMPLETADO;

    await tx.venta.create({
      data: {
        id: newVentaId,
        empresaId,
        sucursalId,
        cajaTurnoId: cajaActiva.id,
        usuarioId,
        clienteId: input.clienteId ?? null,
        clientUuid: input.clientUuid ?? null,
        tipoComprobante,
        numeroComprobante,
        subtotal: subtotalNeto.toFixed(2),
        descuento: descuentoMonto.toFixed(2),
        igv: igv.toFixed(2),
        totalVenta: totalVenta.toFixed(2),
        estado: EstadoVenta.COMPLETADA,
        estadoSincronizacion,
        ...(options.fechaEmisionLocal
          ? {
              fechaEmision: options.fechaEmisionLocal,
              fechaEmisionLocal: options.fechaEmisionLocal,
            }
          : {}),
        detalles: {
          create: detalleWrites,
        },
        pagos: {
          create: input.pagos.map((p) => ({
            metodoPago: p.metodoPago,
            monto: new Prisma.Decimal(p.monto).toFixed(2),
            referencia: p.referencia || null,
          })),
        },
      },
    });

    for (const varianteId of sortedVarianteIds) {
      const qty = catalogQtyByVariante.get(varianteId)!;
      const v = variantesMap.get(varianteId)!;
      const locked = lockedInvMap.get(varianteId)!;

      const stockAnterior = new Prisma.Decimal(locked.cantidad.toString());
      const stockNuevo = stockAnterior.minus(qty);

      await tx.inventario.update({
        where: { id: locked.id },
        data: { cantidad: stockNuevo.toFixed(3) },
      });

      await tx.movimientoInventario.create({
        data: {
          empresaId,
          varianteId,
          sucursalId,
          usuarioId,
          tipo: TipoMovimientoInventario.VENTA,
          cantidadDelta: qty.negated().toFixed(3),
          stockAnterior: stockAnterior.toFixed(3),
          stockNuevo: stockNuevo.toFixed(3),
          costoUnitario: new Prisma.Decimal(
            v.precioCompra.toString(),
          ).toFixed(2),
          referenciaId: newVentaId,
          nota: options.isOfflineSync
            ? `Venta Offline Sync ${numeroComprobante}${hasOfflineOverdraftAlert && stockNuevo.lt(0) ? ' [ALERTA SOBREVENTA]' : ''}`
            : `Venta ${numeroComprobante}`,
        },
      });
    }

    return {
      ventaId: newVentaId,
      numeroComprobante,
      estadoSincronizacion,
      vueltoCalculado: vuelto.toFixed(2),
      alreadySynced: false,
    };
  }

  private extractSyncError(err: unknown): { code: string; message: string } {
    if (err instanceof HttpException) {
      const res = err.getResponse();
      if (res && typeof res === 'object') {
        const obj = res as Record<string, unknown>;
        return {
          code: typeof obj.code === 'string' ? obj.code : 'SYNC_ERROR',
          message:
            typeof obj.message === 'string' ? obj.message : err.message,
        };
      }
      return { code: 'SYNC_ERROR', message: err.message };
    }
    if (err instanceof Error) {
      return { code: 'INTERNAL_SYNC_ERROR', message: err.message };
    }
    return {
      code: 'INTERNAL_SYNC_ERROR',
      message: 'Error inesperado al sincronizar venta',
    };
  }

  async anular(id: string, input: AnularVentaInput): Promise<VentaDto> {
    const { empresaId, sucursalId, usuarioId } = this.requireBranchContext();

    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedVentaRow[]>(Prisma.sql`
        SELECT id, "sucursalId", estado::text AS estado
        FROM "Venta"
        WHERE id = ${id}::uuid
          AND "empresaId" = ${empresaId}::uuid
        FOR UPDATE
      `);

      const venta = rows[0];
      if (!venta) {
        throw new NotFoundException({
          code: 'VENTA_NOT_FOUND',
          message: 'Venta no encontrada',
        });
      }

      if (venta.sucursalId !== sucursalId) {
        throw new ForbiddenException({
          code: 'VENTA_BRANCH_MISMATCH',
          message: 'No puedes anular una venta de otra sucursal',
        });
      }

      if (venta.estado === EstadoVenta.ANULADA) {
        throw new ConflictException({
          code: 'VENTA_ALREADY_ANULADA',
          message: 'Esta venta ya fue anulada previamente',
        });
      }

      const fullVenta = await tx.venta.findUniqueOrThrow({
        where: { id: venta.id },
        include: { detalles: true },
      });

      const restoreQtyByVariante = new Map<string, Prisma.Decimal>();
      const costByVariante = new Map<string, string>();
      for (const det of fullVenta.detalles) {
        if (det.esComodin || !det.varianteId) continue;
        const qty = new Prisma.Decimal(det.cantidad.toString());
        const prev =
          restoreQtyByVariante.get(det.varianteId) ?? new Prisma.Decimal(0);
        restoreQtyByVariante.set(det.varianteId, prev.plus(qty));
        costByVariante.set(
          det.varianteId,
          new Prisma.Decimal(det.costoUnitarioSnap.toString()).toFixed(2),
        );
      }

      const sortedVarianteIds = Array.from(restoreQtyByVariante.keys()).sort(
        (a, b) => a.localeCompare(b),
      );

      for (const varianteId of sortedVarianteIds) {
        const qty = restoreQtyByVariante.get(varianteId)!;
        await this.ensureInventarioRow(tx, empresaId, varianteId, sucursalId);
        const lockedInv = await this.lockInventarioRow(
          tx,
          empresaId,
          varianteId,
          sucursalId,
        );

        const stockAnterior = new Prisma.Decimal(lockedInv.cantidad.toString());
        const stockNuevo = stockAnterior.plus(qty);

        await tx.inventario.update({
          where: { id: lockedInv.id },
          data: { cantidad: stockNuevo.toFixed(3) },
        });

        await tx.movimientoInventario.create({
          data: {
            empresaId,
            varianteId,
            sucursalId,
            usuarioId,
            tipo: TipoMovimientoInventario.ANULACION_VENTA,
            cantidadDelta: qty.toFixed(3),
            stockAnterior: stockAnterior.toFixed(3),
            stockNuevo: stockNuevo.toFixed(3),
            costoUnitario: costByVariante.get(varianteId) ?? '0.00',
            referenciaId: fullVenta.id,
            nota: `Anulación ${fullVenta.numeroComprobante ?? fullVenta.id}: ${input.motivoAnulacion}`,
          },
        });
      }

      await tx.venta.update({
        where: { id: fullVenta.id },
        data: {
          estado: EstadoVenta.ANULADA,
          motivoAnulacion: input.motivoAnulacion,
          anuladaPorId: usuarioId,
          anuladaAt: new Date(),
        },
      });
    });

    return this.findById(id);
  }

  private async ensureInventarioRow(
    tx: Prisma.TransactionClient,
    empresaId: string,
    varianteId: string,
    sucursalId: string,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "Inventario" ("id", "empresaId", "varianteId", "sucursalId", "cantidad", "updatedAt")
      VALUES (${randomUUID()}::uuid, ${empresaId}::uuid, ${varianteId}::uuid, ${sucursalId}::uuid, 0, NOW())
      ON CONFLICT ("varianteId", "sucursalId") DO NOTHING
    `);
  }

  private async lockInventarioRow(
    tx: Prisma.TransactionClient,
    empresaId: string,
    varianteId: string,
    sucursalId: string,
  ): Promise<LockedInventarioRow> {
    const rows = await tx.$queryRaw<LockedInventarioRow[]>(Prisma.sql`
      SELECT "id", "varianteId", "sucursalId", "cantidad"
      FROM "Inventario"
      WHERE "empresaId" = ${empresaId}::uuid
        AND "varianteId" = ${varianteId}::uuid
        AND "sucursalId" = ${sucursalId}::uuid
      FOR UPDATE
    `);

    const row = rows[0];
    if (!row) {
      throw new NotFoundException({
        code: 'INVENTARIO_ROW_NOT_FOUND',
        message: 'No se pudo bloquear el inventario de la variante',
      });
    }
    return row;
  }

  private hasPermission(permission: string): boolean {
    const perms = this.tenantContext.getStore()?.permisosEfectivos;
    return perms ? perms.has(permission) : false;
  }

  private requireBranchContext(): {
    empresaId: string;
    sucursalId: string;
    usuarioId: string;
  } {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para operar ventas',
      });
    }
    const sucursalId = this.tenantContext.getSucursalId();
    if (!sucursalId) {
      throw new BadRequestException({
        code: 'BRANCH_REQUIRED',
        message: 'Se requiere una sucursal activa (X-Sucursal-Id)',
      });
    }
    const usuarioId = this.tenantContext.getUsuarioId();
    if (!usuarioId) {
      throw new ForbiddenException({
        code: 'USER_REQUIRED',
        message: 'Usuario autenticado requerido',
      });
    }
    return { empresaId, sucursalId, usuarioId };
  }

  private toDto(
    row: {
      id: string;
      empresaId: string;
      sucursalId: string;
      sucursal: { nombre: string };
      cajaTurnoId: string | null;
      usuarioId: string;
      usuario: { nombre: string };
      clienteId: string | null;
      cliente: {
        id: string;
        tipoDocumento: string;
        numeroDocumento: string;
        nombres: string;
        apellidos: string | null;
      } | null;
      clientUuid: string | null;
      tipoComprobante: string;
      numeroComprobante: string | null;
      subtotal: { toString(): string };
      descuento: { toString(): string };
      igv: { toString(): string };
      totalVenta: { toString(): string };
      estado: string;
      estadoSincronizacion: string;
      fechaEmision: Date;
      fechaEmisionLocal: Date | null;
      motivoAnulacion: string | null;
      anuladaPorId: string | null;
      anuladaPor: { nombre: string } | null;
      anuladaAt: Date | null;
      createdAt: Date;
      detalles: Array<{
        id: string;
        varianteId: string | null;
        skuSnapshot: string | null;
        nombreSnapshot: string;
        esComodin: boolean;
        cantidad: { toString(): string };
        precioUnitario: { toString(): string };
        subtotal: { toString(): string };
      }>;
      pagos: Array<{
        id: string;
        metodoPago: string;
        monto: { toString(): string };
        referencia: string | null;
      }>;
    },
    vueltoCalculado: string,
  ): VentaDto {
    return {
      id: row.id,
      empresaId: row.empresaId,
      sucursalId: row.sucursalId,
      sucursalNombre: row.sucursal.nombre,
      cajaTurnoId: row.cajaTurnoId,
      usuarioId: row.usuarioId,
      usuarioNombre: row.usuario.nombre,
      clienteId: row.clienteId,
      cliente: row.cliente,
      clientUuid: row.clientUuid,
      tipoComprobante: row.tipoComprobante as TipoComprobante,
      numeroComprobante: row.numeroComprobante,
      subtotal: new Prisma.Decimal(row.subtotal.toString()).toFixed(2),
      descuento: new Prisma.Decimal(row.descuento.toString()).toFixed(2),
      igv: new Prisma.Decimal(row.igv.toString()).toFixed(2),
      totalVenta: new Prisma.Decimal(row.totalVenta.toString()).toFixed(2),
      vueltoCalculado,
      estado: row.estado as EstadoVenta,
      estadoSincronizacion: row.estadoSincronizacion as EstadoSincronizacion,
      fechaEmision: row.fechaEmision.toISOString(),
      fechaEmisionLocal: row.fechaEmisionLocal
        ? row.fechaEmisionLocal.toISOString()
        : null,
      motivoAnulacion: row.motivoAnulacion,
      anuladaPorId: row.anuladaPorId,
      anuladaPorNombre: row.anuladaPor?.nombre ?? null,
      anuladaAt: row.anuladaAt ? row.anuladaAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      detalles: row.detalles.map((d) => ({
        id: d.id,
        varianteId: d.varianteId,
        skuSnapshot: d.skuSnapshot,
        nombreSnapshot: d.nombreSnapshot,
        esComodin: d.esComodin,
        cantidad: new Prisma.Decimal(d.cantidad.toString()).toString(),
        precioUnitario: new Prisma.Decimal(
          d.precioUnitario.toString(),
        ).toFixed(2),
        subtotal: new Prisma.Decimal(d.subtotal.toString()).toFixed(2),
      })),
      pagos: row.pagos.map((p) => ({
        id: p.id,
        metodoPago: p.metodoPago as MetodoPago,
        monto: new Prisma.Decimal(p.monto.toString()).toFixed(2),
        referencia: p.referencia,
      })),
    };
  }
}
