import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type AbrirCajaInput,
  type BilleteoDetalle,
  type CajaHistorialQuery,
  type CajaTurnoDto,
  type CerrarCajaInput,
  DENOMINACIONES_BILLETEO,
  type DesgloseMetodoPagoCajaDto,
  EstadoCaja,
  EstadoVenta,
  MetodoPago,
  type MovimientoCajaDto,
  type PaginatedResponse,
  PERMISSIONS,
  type RegistrarMovimientoCajaInput,
  TipoMovimientoCaja,
} from '@saas-erp/shared';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

interface LockedCajaRow {
  id: string;
  sucursalId: string;
  usuarioAperturaId: string;
  estado: string;
  montoInicial: Prisma.Decimal;
}

interface ComputedCajaMetrics {
  totalEfectivoSistema: Prisma.Decimal;
  totalDigitalSistema: Prisma.Decimal;
  totalIngresos: Prisma.Decimal;
  totalEgresos: Prisma.Decimal;
  totalRetiros: Prisma.Decimal;
  montoCalculadoSistema: Prisma.Decimal;
  cantidadVentas: number;
  totalVentas: Prisma.Decimal;
  desgloseMetodosPago: DesgloseMetodoPagoCajaDto[];
}

@Injectable()
export class CajaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async getCajaActiva(): Promise<{ caja: CajaTurnoDto | null }> {
    const { sucursalId, usuarioId } = this.requireBranchContext();

    const turno = await this.prisma.cajaTurno.findFirst({
      where: {
        sucursalId,
        usuarioAperturaId: usuarioId,
        estado: EstadoCaja.ABIERTA,
      },
      orderBy: { fechaApertura: 'desc' },
    });

    if (!turno) {
      return { caja: null };
    }

    const dto = await this.buildCajaTurnoDto(turno.id);
    return { caja: dto };
  }

  async abrirCaja(input: AbrirCajaInput): Promise<CajaTurnoDto> {
    const { empresaId, sucursalId, usuarioId } = this.requireBranchContext();
    const montoInicial = new Prisma.Decimal(input.montoInicial);

    const createdId = await this.prisma.$transaction(async (tx) => {
      // Bloquear fila del usuario para evitar doble apertura concurrente
      await tx.$queryRaw(Prisma.sql`
        SELECT id FROM "Usuario" WHERE id = ${usuarioId}::uuid FOR UPDATE
      `);

      const existingOpen = await tx.cajaTurno.findFirst({
        where: {
          empresaId,
          sucursalId,
          usuarioAperturaId: usuarioId,
          estado: EstadoCaja.ABIERTA,
        },
        select: { id: true },
      });

      if (existingOpen) {
        throw new ConflictException({
          code: 'CAJA_ALREADY_OPEN',
          message:
            'Ya tienes un turno de caja abierto en esta sucursal. Ciérralo antes de abrir uno nuevo.',
        });
      }

      const created = await tx.cajaTurno.create({
        data: {
          empresaId,
          sucursalId,
          usuarioAperturaId: usuarioId,
          estado: EstadoCaja.ABIERTA,
          montoInicial: montoInicial.toFixed(2),
          montoCalculadoSistema: montoInicial.toFixed(2),
          observaciones: input.observaciones || null,
        },
        select: { id: true },
      });

      return created.id;
    });

    return this.buildCajaTurnoDto(createdId);
  }

  async registrarMovimiento(
    turnoId: string,
    input: RegistrarMovimientoCajaInput,
  ): Promise<MovimientoCajaDto> {
    const { empresaId, sucursalId, usuarioId } = this.requireBranchContext();
    const monto = new Prisma.Decimal(input.monto);

    const created = await this.prisma.$transaction(async (tx) => {
      const turno = await this.lockCajaRow(tx, empresaId, turnoId);

      if (turno.sucursalId !== sucursalId) {
        throw new ForbiddenException({
          code: 'CAJA_BRANCH_MISMATCH',
          message: 'El turno de caja pertenece a otra sucursal',
        });
      }

      if (turno.estado !== EstadoCaja.ABIERTA) {
        throw new ConflictException({
          code: 'CAJA_NOT_OPEN',
          message: 'No se pueden registrar movimientos en una caja cerrada',
        });
      }

      this.assertCanOperateTurno(turno.usuarioAperturaId, usuarioId);

      if (
        input.tipo === TipoMovimientoCaja.EGRESO ||
        input.tipo === TipoMovimientoCaja.RETIRO
      ) {
        const metrics = await this.computeMetricsInTx(
          tx,
          empresaId,
          turno.id,
          new Prisma.Decimal(turno.montoInicial.toString()),
        );
        if (metrics.montoCalculadoSistema.lt(monto)) {
          throw new ConflictException({
            code: 'INSUFFICIENT_CASH_IN_DRAWER',
            message: `Efectivo insuficiente en caja para registrar ${input.tipo.toLowerCase()} (disponible: ${metrics.montoCalculadoSistema.toFixed(2)}, solicitado: ${monto.toFixed(2)})`,
          });
        }
      }

      return tx.movimientoCaja.create({
        data: {
          empresaId,
          cajaTurnoId: turno.id,
          usuarioId,
          tipo: input.tipo,
          monto: monto.toFixed(2),
          motivo: input.motivo,
        },
        include: {
          usuario: { select: { nombre: true } },
        },
      });
    });

    return {
      id: created.id,
      empresaId: created.empresaId,
      cajaTurnoId: created.cajaTurnoId,
      usuarioId: created.usuarioId,
      usuarioNombre: created.usuario.nombre,
      tipo: created.tipo as TipoMovimientoCaja,
      monto: new Prisma.Decimal(created.monto.toString()).toFixed(2),
      motivo: created.motivo,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async cerrarCaja(
    turnoId: string,
    input: CerrarCajaInput,
  ): Promise<CajaTurnoDto> {
    const { empresaId, sucursalId, usuarioId } = this.requireBranchContext();

    const efectivoRealCaja = input.billeteoDetalle
      ? this.calculateBilleteoTotal(input.billeteoDetalle)
      : new Prisma.Decimal(input.efectivoRealCaja ?? '0');

    await this.prisma.$transaction(async (tx) => {
      const turno = await this.lockCajaRow(tx, empresaId, turnoId);

      if (turno.sucursalId !== sucursalId) {
        throw new ForbiddenException({
          code: 'CAJA_BRANCH_MISMATCH',
          message: 'El turno de caja pertenece a otra sucursal',
        });
      }

      if (turno.estado !== EstadoCaja.ABIERTA) {
        throw new ConflictException({
          code: 'CAJA_ALREADY_CLOSED',
          message: 'Este turno de caja ya fue cerrado',
        });
      }

      this.assertCanOperateTurno(turno.usuarioAperturaId, usuarioId);

      const metrics = await this.computeMetricsInTx(
        tx,
        empresaId,
        turno.id,
        new Prisma.Decimal(turno.montoInicial.toString()),
      );

      const diferencia = efectivoRealCaja.minus(metrics.montoCalculadoSistema);

      await tx.cajaTurno.update({
        where: { id: turno.id },
        data: {
          estado: EstadoCaja.CERRADA,
          usuarioCierreId: usuarioId,
          fechaCierre: new Date(),
          totalEfectivoSistema: metrics.totalEfectivoSistema.toFixed(2),
          totalDigitalSistema: metrics.totalDigitalSistema.toFixed(2),
          montoCalculadoSistema: metrics.montoCalculadoSistema.toFixed(2),
          efectivoRealCaja: efectivoRealCaja.toFixed(2),
          diferencia: diferencia.toFixed(2),
          ...(input.billeteoDetalle !== undefined
            ? {
                billeteoDetalle:
                  input.billeteoDetalle as unknown as Prisma.InputJsonValue,
              }
            : {}),
          ...(input.observaciones !== undefined
            ? { observaciones: input.observaciones || null }
            : {}),
        },
      });
    });

    return this.buildCajaTurnoDto(turnoId);
  }

  async findById(turnoId: string): Promise<CajaTurnoDto> {
    const { sucursalId, usuarioId } = this.requireBranchContext();

    const turno = await this.prisma.cajaTurno.findUnique({
      where: { id: turnoId },
      select: {
        id: true,
        sucursalId: true,
        usuarioAperturaId: true,
        usuarioCierreId: true,
      },
    });

    if (!turno) {
      throw new NotFoundException({
        code: 'CAJA_NOT_FOUND',
        message: 'Turno de caja no encontrado',
      });
    }

    if (turno.sucursalId !== sucursalId) {
      throw new ForbiddenException({
        code: 'CAJA_BRANCH_MISMATCH',
        message: 'El turno de caja pertenece a otra sucursal',
      });
    }

    const canViewAll = this.hasPermission(PERMISSIONS.CAJA_VER_HISTORIAL);
    if (
      !canViewAll &&
      turno.usuarioAperturaId !== usuarioId &&
      turno.usuarioCierreId !== usuarioId
    ) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: 'Solo puedes consultar tus propios turnos de caja',
      });
    }

    return this.buildCajaTurnoDto(turno.id);
  }

  async listHistorial(
    query: CajaHistorialQuery,
  ): Promise<PaginatedResponse<CajaTurnoDto>> {
    const { sucursalId } = this.requireBranchContext();

    const fechaAperturaFilter: Prisma.DateTimeFilter = {};
    if (query.fechaDesde) {
      fechaAperturaFilter.gte = new Date(`${query.fechaDesde}T00:00:00.000Z`);
    }
    if (query.fechaHasta) {
      fechaAperturaFilter.lte = new Date(`${query.fechaHasta}T23:59:59.999Z`);
    }

    const where: Prisma.CajaTurnoWhereInput = {
      sucursalId,
      ...(query.estado ? { estado: query.estado } : {}),
      ...(query.fechaDesde || query.fechaHasta
        ? { fechaApertura: fechaAperturaFilter }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                observaciones: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                usuarioApertura: {
                  nombre: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.cajaTurno.count({ where }),
      this.prisma.cajaTurno.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { fechaApertura: 'desc' },
        select: { id: true },
      }),
    ]);

    const items = await Promise.all(
      rows.map((row) => this.buildCajaTurnoDto(row.id)),
    );

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  calculateBilleteoTotal(detalle: BilleteoDetalle): Prisma.Decimal {
    let total = new Prisma.Decimal(0);
    for (const denom of DENOMINACIONES_BILLETEO) {
      const count = detalle[denom] ?? 0;
      if (count > 0) {
        total = total.plus(new Prisma.Decimal(denom).mul(count));
      }
    }
    return total;
  }

  private async buildCajaTurnoDto(turnoId: string): Promise<CajaTurnoDto> {
    const empresaId = this.tenantContext.getEmpresaId()!;

    const turno = await this.prisma.cajaTurno.findUniqueOrThrow({
      where: { id: turnoId },
      include: {
        sucursal: { select: { nombre: true } },
        usuarioApertura: { select: { nombre: true } },
        usuarioCierre: { select: { nombre: true } },
        movimientos: {
          orderBy: { createdAt: 'desc' },
          include: {
            usuario: { select: { nombre: true } },
          },
        },
      },
    });

    const montoInicial = new Prisma.Decimal(turno.montoInicial.toString());
    const metrics = await this.computeMetricsInTx(
      this.prisma.unscoped,
      empresaId,
      turno.id,
      montoInicial,
    );

    const isClosed = turno.estado === EstadoCaja.CERRADA;

    const totalEfectivoSistema = isClosed
      ? new Prisma.Decimal(turno.totalEfectivoSistema.toString())
      : metrics.totalEfectivoSistema;
    const totalDigitalSistema = isClosed
      ? new Prisma.Decimal(turno.totalDigitalSistema.toString())
      : metrics.totalDigitalSistema;
    const montoCalculadoSistema = isClosed
      ? new Prisma.Decimal(turno.montoCalculadoSistema.toString())
      : metrics.montoCalculadoSistema;
    const efectivoRealCaja = new Prisma.Decimal(
      turno.efectivoRealCaja.toString(),
    );
    const diferencia = new Prisma.Decimal(turno.diferencia.toString());

    return {
      id: turno.id,
      empresaId: turno.empresaId,
      sucursalId: turno.sucursalId,
      sucursalNombre: turno.sucursal.nombre,
      usuarioAperturaId: turno.usuarioAperturaId,
      usuarioAperturaNombre: turno.usuarioApertura.nombre,
      usuarioCierreId: turno.usuarioCierreId,
      usuarioCierreNombre: turno.usuarioCierre?.nombre ?? null,
      estado: turno.estado as EstadoCaja,
      montoInicial: montoInicial.toFixed(2),
      fechaApertura: turno.fechaApertura.toISOString(),
      fechaCierre: turno.fechaCierre ? turno.fechaCierre.toISOString() : null,
      totalEfectivoSistema: totalEfectivoSistema.toFixed(2),
      totalDigitalSistema: totalDigitalSistema.toFixed(2),
      totalIngresos: metrics.totalIngresos.toFixed(2),
      totalEgresos: metrics.totalEgresos.toFixed(2),
      totalRetiros: metrics.totalRetiros.toFixed(2),
      montoCalculadoSistema: montoCalculadoSistema.toFixed(2),
      efectivoRealCaja: efectivoRealCaja.toFixed(2),
      diferencia: diferencia.toFixed(2),
      cantidadVentas: metrics.cantidadVentas,
      totalVentas: metrics.totalVentas.toFixed(2),
      desgloseMetodosPago: metrics.desgloseMetodosPago,
      billeteoDetalle: (turno.billeteoDetalle as BilleteoDetalle | null) ?? null,
      observaciones: turno.observaciones,
      movimientos: turno.movimientos.map((m) => ({
        id: m.id,
        empresaId: m.empresaId,
        cajaTurnoId: m.cajaTurnoId,
        usuarioId: m.usuarioId,
        usuarioNombre: m.usuario.nombre,
        tipo: m.tipo as TipoMovimientoCaja,
        monto: new Prisma.Decimal(m.monto.toString()).toFixed(2),
        motivo: m.motivo,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  private async computeMetricsInTx(
    db: Pick<Prisma.TransactionClient, 'movimientoCaja' | 'venta' | 'pagoVenta'>,
    empresaId: string,
    cajaTurnoId: string,
    montoInicial: Prisma.Decimal,
  ): Promise<ComputedCajaMetrics> {
    const [movGroups, ventasAgg, pagosGroups] = await Promise.all([
      db.movimientoCaja.groupBy({
        by: ['tipo'],
        where: { empresaId, cajaTurnoId },
        _sum: { monto: true },
      }),
      db.venta.aggregate({
        where: {
          empresaId,
          cajaTurnoId,
          estado: EstadoVenta.COMPLETADA,
        },
        _count: { id: true },
        _sum: { totalVenta: true },
      }),
      db.pagoVenta.groupBy({
        by: ['metodoPago'],
        where: {
          venta: {
            empresaId,
            cajaTurnoId,
            estado: EstadoVenta.COMPLETADA,
          },
        },
        _sum: { monto: true },
      }),
    ]);

    let totalIngresos = new Prisma.Decimal(0);
    let totalEgresos = new Prisma.Decimal(0);
    let totalRetiros = new Prisma.Decimal(0);

    for (const g of movGroups) {
      const val = new Prisma.Decimal(g._sum.monto?.toString() ?? '0');
      if (g.tipo === TipoMovimientoCaja.INGRESO) totalIngresos = val;
      if (g.tipo === TipoMovimientoCaja.EGRESO) totalEgresos = val;
      if (g.tipo === TipoMovimientoCaja.RETIRO) totalRetiros = val;
    }

    let totalEfectivoSistema = new Prisma.Decimal(0);
    let totalDigitalSistema = new Prisma.Decimal(0);
    const desgloseMetodosPago: DesgloseMetodoPagoCajaDto[] = [];

    for (const p of pagosGroups) {
      const val = new Prisma.Decimal(p._sum.monto?.toString() ?? '0');
      desgloseMetodosPago.push({
        metodoPago: p.metodoPago as MetodoPago,
        total: val.toFixed(2),
      });
      if (p.metodoPago === MetodoPago.EFECTIVO) {
        totalEfectivoSistema = totalEfectivoSistema.plus(val);
      } else {
        totalDigitalSistema = totalDigitalSistema.plus(val);
      }
    }

    const montoCalculadoSistema = montoInicial
      .plus(totalEfectivoSistema)
      .plus(totalIngresos)
      .minus(totalEgresos)
      .minus(totalRetiros);

    return {
      totalEfectivoSistema,
      totalDigitalSistema,
      totalIngresos,
      totalEgresos,
      totalRetiros,
      montoCalculadoSistema,
      cantidadVentas: ventasAgg._count.id ?? 0,
      totalVentas: new Prisma.Decimal(
        ventasAgg._sum.totalVenta?.toString() ?? '0',
      ),
      desgloseMetodosPago,
    };
  }

  private async lockCajaRow(
    tx: Prisma.TransactionClient,
    empresaId: string,
    turnoId: string,
  ): Promise<LockedCajaRow> {
    const rows = await tx.$queryRaw<LockedCajaRow[]>(Prisma.sql`
      SELECT id, "sucursalId", "usuarioAperturaId", estado::text AS estado, "montoInicial"
      FROM "CajaTurno"
      WHERE id = ${turnoId}::uuid
        AND "empresaId" = ${empresaId}::uuid
      FOR UPDATE
    `);

    const row = rows[0];
    if (!row) {
      throw new NotFoundException({
        code: 'CAJA_NOT_FOUND',
        message: 'Turno de caja no encontrado',
      });
    }
    return row;
  }

  private assertCanOperateTurno(
    usuarioAperturaId: string,
    currentUserId: string,
  ) {
    if (
      usuarioAperturaId !== currentUserId &&
      !this.hasPermission(PERMISSIONS.CAJA_VER_HISTORIAL)
    ) {
      throw new ForbiddenException({
        code: 'CAJA_OWNER_REQUIRED',
        message: 'Solo puedes operar tu propio turno de caja',
      });
    }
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
        message: 'Se requiere una empresa activa para gestionar caja',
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
}
