import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type AjusteInventarioInput,
  type AjusteMatrizInventarioInput,
  type AjusteMatrizResponseDto,
  EstadoGeneral,
  EstadoProducto,
  type InventarioConsolidadoItemDto,
  type InventarioItemDto,
  type InventarioQuery,
  type InventarioResumenDto,
  type KardexQuery,
  type MovimientoInventarioDto,
  type PaginatedResponse,
  RolUsuario,
  type SaldoInicialInput,
  type SucursalDestinoDto,
  TipoMovimientoInventario,
  type TransferenciaInventarioInput,
  type TransferenciaResponseDto,
  UnidadMedida,
  type VarianteAtributoValue,
} from '@saas-erp/shared';
import { randomUUID } from 'node:crypto';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

interface RawInventarioRow {
  varianteId: string;
  productoId: string;
  productoNombre: string;
  productoImagenUrl: string | null;
  categoriaNombre: string | null;
  sku: string;
  codigoBarras: string | null;
  unidadMedida: string;
  permiteDecimales: boolean;
  precioCompra: Prisma.Decimal;
  precioVenta: Prisma.Decimal;
  stockMinimo: Prisma.Decimal;
  atributos: Prisma.JsonValue;
  cantidad: Prisma.Decimal;
  tieneRegistroInventario: boolean;
  updatedAt: Date | null;
}

interface RawCountRow {
  total: bigint;
}

interface RawResumenRow {
  totalSkus: bigint;
  totalStockCritico: bigint;
  valorCostoTotal: Prisma.Decimal | null;
  valorVentaTotal: Prisma.Decimal | null;
}

interface LockedInventarioRow {
  id: string;
  varianteId: string;
  sucursalId: string;
  cantidad: Prisma.Decimal;
}

@Injectable()
export class InventarioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async listInventario(
    query: InventarioQuery,
  ): Promise<PaginatedResponse<InventarioItemDto>> {
    const { empresaId, sucursalId } = this.requireBranchContext();

    const conditions: Prisma.Sql[] = [
      Prisma.sql`v."empresaId" = ${empresaId}::uuid`,
      Prisma.sql`v."activo" = true`,
      Prisma.sql`(p."estado" <> ${EstadoProducto.INACTIVO}::"EstadoProducto" OR COALESCE(i."cantidad", 0) > 0)`,
    ];

    if (query.categoriaId) {
      conditions.push(Prisma.sql`p."categoriaId" = ${query.categoriaId}::uuid`);
    }

    if (query.soloStockCritico) {
      conditions.push(
        Prisma.sql`v."stockMinimo" > 0 AND COALESCE(i."cantidad", 0) <= v."stockMinimo"`,
      );
    }

    if (query.soloConStock) {
      conditions.push(Prisma.sql`COALESCE(i."cantidad", 0) > 0`);
    }

    if (query.search) {
      const pattern = `%${query.search}%`;
      conditions.push(
        Prisma.sql`(p."nombre" ILIKE ${pattern} OR v."sku" ILIKE ${pattern} OR COALESCE(v."codigoBarras", '') ILIKE ${pattern})`,
      );
    }

    const whereSql = Prisma.join(conditions, ' AND ');
    const offset = (query.page - 1) * query.limit;

    const [countRows, rows] = await Promise.all([
      this.prisma.unscoped.$queryRaw<RawCountRow[]>(Prisma.sql`
        SELECT COUNT(*)::bigint AS total
        FROM "Variante" v
        INNER JOIN "Producto" p ON p.id = v."productoId"
        LEFT JOIN "Inventario" i
          ON i."varianteId" = v.id
          AND i."sucursalId" = ${sucursalId}::uuid
          AND i."empresaId" = ${empresaId}::uuid
        WHERE ${whereSql}
      `),
      this.prisma.unscoped.$queryRaw<RawInventarioRow[]>(Prisma.sql`
        SELECT
          v.id AS "varianteId",
          p.id AS "productoId",
          p.nombre AS "productoNombre",
          p."imagenUrl" AS "productoImagenUrl",
          c.nombre AS "categoriaNombre",
          v.sku AS "sku",
          v."codigoBarras" AS "codigoBarras",
          v."unidadMedida"::text AS "unidadMedida",
          v."permiteDecimales" AS "permiteDecimales",
          v."precioCompra" AS "precioCompra",
          v."precioVenta" AS "precioVenta",
          v."stockMinimo" AS "stockMinimo",
          v.atributos AS "atributos",
          COALESCE(i.cantidad, 0) AS "cantidad",
          (i.id IS NOT NULL) AS "tieneRegistroInventario",
          i."updatedAt" AS "updatedAt"
        FROM "Variante" v
        INNER JOIN "Producto" p ON p.id = v."productoId"
        LEFT JOIN "Categoria" c ON c.id = p."categoriaId"
        LEFT JOIN "Inventario" i
          ON i."varianteId" = v.id
          AND i."sucursalId" = ${sucursalId}::uuid
          AND i."empresaId" = ${empresaId}::uuid
        WHERE ${whereSql}
        ORDER BY p.nombre ASC, v.sku ASC
        LIMIT ${query.limit}
        OFFSET ${offset}
      `),
    ]);

    const total = Number(countRows[0]?.total ?? 0n);

    return {
      items: rows.map((row) => {
        const cantidadDec = new Prisma.Decimal(row.cantidad.toString());
        const stockMinDec = new Prisma.Decimal(row.stockMinimo.toString());
        const bajoStockMinimo =
          stockMinDec.gt(0) && cantidadDec.lte(stockMinDec);

        const rawAtributos =
          row.atributos &&
          typeof row.atributos === 'object' &&
          !Array.isArray(row.atributos)
            ? (row.atributos as Record<string, VarianteAtributoValue>)
            : {};

        return {
          varianteId: row.varianteId,
          productoId: row.productoId,
          productoNombre: row.productoNombre,
          productoImagenUrl: row.productoImagenUrl,
          categoriaNombre: row.categoriaNombre,
          sku: row.sku,
          codigoBarras: row.codigoBarras,
          unidadMedida: row.unidadMedida as UnidadMedida,
          permiteDecimales: row.permiteDecimales,
          precioCompra: new Prisma.Decimal(row.precioCompra.toString()).toFixed(2),
          precioVenta: new Prisma.Decimal(row.precioVenta.toString()).toFixed(2),
          stockMinimo: stockMinDec.toString(),
          atributos: rawAtributos,
          sucursalId,
          cantidad: cantidadDec.toString(),
          tieneRegistroInventario: Boolean(row.tieneRegistroInventario),
          bajoStockMinimo,
          updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
        };
      }),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getResumen(): Promise<InventarioResumenDto> {
    const { empresaId, sucursalId } = this.requireBranchContext();

    const rows = await this.prisma.unscoped.$queryRaw<RawResumenRow[]>(Prisma.sql`
      SELECT
        COUNT(*)::bigint AS "totalSkus",
        COUNT(*) FILTER (
          WHERE v."stockMinimo" > 0 AND COALESCE(i.cantidad, 0) <= v."stockMinimo"
        )::bigint AS "totalStockCritico",
        COALESCE(SUM(GREATEST(COALESCE(i.cantidad, 0), 0) * v."precioCompra"), 0) AS "valorCostoTotal",
        COALESCE(SUM(GREATEST(COALESCE(i.cantidad, 0), 0) * v."precioVenta"), 0) AS "valorVentaTotal"
      FROM "Variante" v
      INNER JOIN "Producto" p ON p.id = v."productoId"
      LEFT JOIN "Inventario" i
        ON i."varianteId" = v.id
        AND i."sucursalId" = ${sucursalId}::uuid
        AND i."empresaId" = ${empresaId}::uuid
      WHERE v."empresaId" = ${empresaId}::uuid
        AND v."activo" = true
        AND (p."estado" <> ${EstadoProducto.INACTIVO}::"EstadoProducto" OR COALESCE(i."cantidad", 0) > 0)
    `);

    const r = rows[0];
    return {
      totalSkus: Number(r?.totalSkus ?? 0n),
      totalStockCritico: Number(r?.totalStockCritico ?? 0n),
      valorCostoTotal: new Prisma.Decimal(
        r?.valorCostoTotal?.toString() ?? '0',
      ).toFixed(2),
      valorVentaTotal: new Prisma.Decimal(
        r?.valorVentaTotal?.toString() ?? '0',
      ).toFixed(2),
    };
  }

  async listSucursalesDestino(): Promise<SucursalDestinoDto[]> {
    const { sucursalId } = this.requireBranchContext();

    const rows = await this.prisma.sucursal.findMany({
      where: {
        estado: EstadoGeneral.ACTIVO,
        id: { not: sucursalId },
      },
      orderBy: [{ esMatriz: 'desc' }, { nombre: 'asc' }],
      select: {
        id: true,
        nombre: true,
        direccion: true,
        esMatriz: true,
      },
    });

    return rows;
  }

  async registrarSaldoInicial(
    input: SaldoInicialInput,
  ): Promise<MovimientoInventarioDto> {
    const { empresaId, sucursalId, usuarioId } = this.requireBranchContext();
    const qty = new Prisma.Decimal(input.cantidad);

    const variante = await this.findAndValidateVariante(
      input.varianteId,
      qty,
    );

    const costoUnitario =
      input.costoUnitario !== undefined
        ? new Prisma.Decimal(input.costoUnitario).toFixed(2)
        : new Prisma.Decimal(variante.precioCompra.toString()).toFixed(2);

    const movimiento = await this.prisma.$transaction(async (tx) => {
      await this.ensureInventarioRow(tx, empresaId, variante.id, sucursalId);
      const locked = await this.lockInventarioRow(
        tx,
        empresaId,
        variante.id,
        sucursalId,
      );

      const stockAnterior = new Prisma.Decimal(locked.cantidad.toString());
      const existingMovs = await tx.movimientoInventario.count({
        where: {
          empresaId,
          varianteId: variante.id,
          sucursalId,
        },
      });

      if (existingMovs > 0 || !stockAnterior.isZero()) {
        throw new ConflictException({
          code: 'INITIAL_STOCK_ALREADY_SET',
          message:
            'Esta variante ya tiene existencias o movimientos previos en la sucursal; utiliza un ajuste de inventario.',
        });
      }

      const stockNuevo = stockAnterior.plus(qty);

      await tx.inventario.update({
        where: { id: locked.id },
        data: { cantidad: stockNuevo.toFixed(3) },
      });

      return tx.movimientoInventario.create({
        data: {
          empresaId,
          varianteId: variante.id,
          sucursalId,
          usuarioId: usuarioId ?? null,
          tipo: TipoMovimientoInventario.SALDO_INICIAL,
          cantidadDelta: qty.toFixed(3),
          stockAnterior: stockAnterior.toFixed(3),
          stockNuevo: stockNuevo.toFixed(3),
          costoUnitario,
          nota: input.nota || 'Saldo inicial de inventario',
        },
        include: {
          variante: {
            select: {
              sku: true,
              unidadMedida: true,
              producto: { select: { id: true, nombre: true } },
            },
          },
          sucursal: { select: { nombre: true } },
          usuario: { select: { nombre: true } },
        },
      });
    });

    return this.toMovimientoDto(movimiento);
  }

  async registrarAjuste(
    input: AjusteInventarioInput,
  ): Promise<MovimientoInventarioDto> {
    const { empresaId, sucursalId, usuarioId } = this.requireBranchContext();
    const qty = new Prisma.Decimal(input.cantidad);

    const variante = await this.findAndValidateVariante(
      input.varianteId,
      qty,
    );

    const movimiento = await this.prisma.$transaction(async (tx) => {
      await this.ensureInventarioRow(tx, empresaId, variante.id, sucursalId);
      const locked = await this.lockInventarioRow(
        tx,
        empresaId,
        variante.id,
        sucursalId,
      );

      const stockAnterior = new Prisma.Decimal(locked.cantidad.toString());
      const isNegative =
        input.tipo === TipoMovimientoInventario.AJUSTE_NEGATIVO;

      if (isNegative && stockAnterior.lt(qty)) {
        throw new ConflictException({
          code: 'INSUFFICIENT_STOCK',
          message: `Stock insuficiente para ajuste negativo (${variante.sku}: disponible ${stockAnterior.toString()}, solicitado ${qty.toString()})`,
        });
      }

      const cantidadDelta = isNegative ? qty.negated() : qty;
      const stockNuevo = stockAnterior.plus(cantidadDelta);

      await tx.inventario.update({
        where: { id: locked.id },
        data: { cantidad: stockNuevo.toFixed(3) },
      });

      return tx.movimientoInventario.create({
        data: {
          empresaId,
          varianteId: variante.id,
          sucursalId,
          usuarioId: usuarioId ?? null,
          tipo: input.tipo,
          cantidadDelta: cantidadDelta.toFixed(3),
          stockAnterior: stockAnterior.toFixed(3),
          stockNuevo: stockNuevo.toFixed(3),
          costoUnitario: new Prisma.Decimal(
            variante.precioCompra.toString(),
          ).toFixed(2),
          nota: input.nota,
        },
        include: {
          variante: {
            select: {
              sku: true,
              unidadMedida: true,
              producto: { select: { id: true, nombre: true } },
            },
          },
          sucursal: { select: { nombre: true } },
          usuario: { select: { nombre: true } },
        },
      });
    });

    return this.toMovimientoDto(movimiento);
  }

  async transferirEntreSucursales(
    input: TransferenciaInventarioInput,
  ): Promise<TransferenciaResponseDto> {
    const {
      empresaId,
      sucursalId: sucursalOrigenId,
      usuarioId,
    } = this.requireBranchContext();

    if (sucursalOrigenId === input.sucursalDestinoId) {
      throw new BadRequestException({
        code: 'SAME_BRANCH_TRANSFER',
        message: 'La sucursal de destino debe ser distinta a la sucursal de origen',
      });
    }

    const [sucursalOrigen, sucursalDestino] = await Promise.all([
      this.prisma.sucursal.findFirst({
        where: { id: sucursalOrigenId, estado: EstadoGeneral.ACTIVO },
        select: { id: true, nombre: true },
      }),
      this.prisma.sucursal.findFirst({
        where: { id: input.sucursalDestinoId, estado: EstadoGeneral.ACTIVO },
        select: { id: true, nombre: true },
      }),
    ]);

    if (!sucursalOrigen) {
      throw new NotFoundException({
        code: 'ORIGIN_BRANCH_NOT_FOUND',
        message: 'Sucursal de origen no encontrada o inactiva',
      });
    }

    if (!sucursalDestino) {
      throw new BadRequestException({
        code: 'DESTINATION_BRANCH_NOT_FOUND',
        message: 'La sucursal de destino no existe en tu empresa o está inactiva',
      });
    }

    // Consolidar ítems repetidos por varianteId y ordenar ascendentemente
    const aggregatedMap = new Map<string, Prisma.Decimal>();
    for (const item of input.items) {
      const qty = new Prisma.Decimal(item.cantidad);
      const prev = aggregatedMap.get(item.varianteId) ?? new Prisma.Decimal(0);
      aggregatedMap.set(item.varianteId, prev.plus(qty));
    }

    const sortedVarianteIds = Array.from(aggregatedMap.keys()).sort((a, b) =>
      a.localeCompare(b),
    );

    const variantesMap = new Map<
      string,
      Awaited<ReturnType<InventarioService['findAndValidateVariante']>>
    >();
    for (const varianteId of sortedVarianteIds) {
      const qty = aggregatedMap.get(varianteId)!;
      const variante = await this.findAndValidateVariante(varianteId, qty);
      variantesMap.set(varianteId, variante);
    }

    // Orden determinista de pares (varianteId, sucursalId) para evitar deadlocks en transferencias cruzadas
    const lockPairs: Array<{ varianteId: string; sucursalId: string }> = [];
    const sortedBranchIds = [sucursalOrigenId, input.sucursalDestinoId].sort(
      (a, b) => a.localeCompare(b),
    );
    for (const varianteId of sortedVarianteIds) {
      for (const sId of sortedBranchIds) {
        lockPairs.push({ varianteId, sucursalId: sId });
      }
    }

    const referenciaId = randomUUID();

    const result = await this.prisma.$transaction(async (tx) => {
      const lockedMap = new Map<string, LockedInventarioRow>();

      for (const pair of lockPairs) {
        await this.ensureInventarioRow(
          tx,
          empresaId,
          pair.varianteId,
          pair.sucursalId,
        );
        const locked = await this.lockInventarioRow(
          tx,
          empresaId,
          pair.varianteId,
          pair.sucursalId,
        );
        lockedMap.set(`${pair.varianteId}:${pair.sucursalId}`, locked);
      }

      // Validar stock suficiente en origen antes de aplicar cambios
      for (const varianteId of sortedVarianteIds) {
        const qty = aggregatedMap.get(varianteId)!;
        const variante = variantesMap.get(varianteId)!;
        const origenRow = lockedMap.get(`${varianteId}:${sucursalOrigenId}`)!;
        const stockOrigen = new Prisma.Decimal(origenRow.cantidad.toString());

        if (stockOrigen.lt(qty)) {
          throw new ConflictException({
            code: 'INSUFFICIENT_STOCK',
            message: `Stock insuficiente en ${sucursalOrigen.nombre} para ${variante.sku} (disponible: ${stockOrigen.toString()}, solicitado: ${qty.toString()})`,
          });
        }
      }

      const movimientosSalida: MovimientoInventarioDto[] = [];
      const movimientosEntrada: MovimientoInventarioDto[] = [];
      const extraNota = input.nota?.trim() ? ` — ${input.nota.trim()}` : '';

      for (const varianteId of sortedVarianteIds) {
        const qty = aggregatedMap.get(varianteId)!;
        const variante = variantesMap.get(varianteId)!;
        const costoUnitario = new Prisma.Decimal(
          variante.precioCompra.toString(),
        ).toFixed(2);

        const origenRow = lockedMap.get(`${varianteId}:${sucursalOrigenId}`)!;
        const destinoRow = lockedMap.get(
          `${varianteId}:${input.sucursalDestinoId}`,
        )!;

        const origenAnterior = new Prisma.Decimal(origenRow.cantidad.toString());
        const origenNuevo = origenAnterior.minus(qty);

        const destinoAnterior = new Prisma.Decimal(
          destinoRow.cantidad.toString(),
        );
        const destinoNuevo = destinoAnterior.plus(qty);

        await tx.inventario.update({
          where: { id: origenRow.id },
          data: { cantidad: origenNuevo.toFixed(3) },
        });

        await tx.inventario.update({
          where: { id: destinoRow.id },
          data: { cantidad: destinoNuevo.toFixed(3) },
        });

        const movSalida = await tx.movimientoInventario.create({
          data: {
            empresaId,
            varianteId,
            sucursalId: sucursalOrigenId,
            usuarioId: usuarioId ?? null,
            tipo: TipoMovimientoInventario.TRANSFERENCIA_SALIDA,
            cantidadDelta: qty.negated().toFixed(3),
            stockAnterior: origenAnterior.toFixed(3),
            stockNuevo: origenNuevo.toFixed(3),
            costoUnitario,
            referenciaId,
            nota: `Transferencia hacia ${sucursalDestino.nombre}${extraNota}`,
          },
          include: {
            variante: {
              select: {
                sku: true,
                unidadMedida: true,
                producto: { select: { id: true, nombre: true } },
              },
            },
            sucursal: { select: { nombre: true } },
            usuario: { select: { nombre: true } },
          },
        });

        const movEntrada = await tx.movimientoInventario.create({
          data: {
            empresaId,
            varianteId,
            sucursalId: input.sucursalDestinoId,
            usuarioId: usuarioId ?? null,
            tipo: TipoMovimientoInventario.TRANSFERENCIA_ENTRADA,
            cantidadDelta: qty.toFixed(3),
            stockAnterior: destinoAnterior.toFixed(3),
            stockNuevo: destinoNuevo.toFixed(3),
            costoUnitario,
            referenciaId,
            nota: `Transferencia desde ${sucursalOrigen.nombre}${extraNota}`,
          },
          include: {
            variante: {
              select: {
                sku: true,
                unidadMedida: true,
                producto: { select: { id: true, nombre: true } },
              },
            },
            sucursal: { select: { nombre: true } },
            usuario: { select: { nombre: true } },
          },
        });

        movimientosSalida.push(this.toMovimientoDto(movSalida));
        movimientosEntrada.push(this.toMovimientoDto(movEntrada));
      }

      return {
        referenciaId,
        sucursalOrigenId,
        sucursalDestinoId: input.sucursalDestinoId,
        totalItems: sortedVarianteIds.length,
        movimientosSalida,
        movimientosEntrada,
      };
    });

    return result;
  }

  async listConsolidado(
    query: InventarioQuery,
  ): Promise<PaginatedResponse<InventarioConsolidadoItemDto>> {
    const { empresaId } = this.requireBranchContext();

    const sucursales = await this.prisma.sucursal.findMany({
      where: { empresaId, estado: EstadoGeneral.ACTIVO },
      orderBy: [{ esMatriz: 'desc' }, { nombre: 'asc' }],
      select: { id: true, nombre: true, esMatriz: true },
    });

    const where: Prisma.VarianteWhereInput = {
      empresaId,
      activo: true,
      producto: {
        estado: { not: EstadoProducto.INACTIVO },
        ...(query.categoriaId ? { categoriaId: query.categoriaId } : {}),
      },
      ...(query.search
        ? {
            OR: [
              { sku: { contains: query.search, mode: 'insensitive' } },
              {
                codigoBarras: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                producto: {
                  nombre: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const [total, variantes] = await Promise.all([
      this.prisma.variante.count({ where }),
      this.prisma.variante.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ producto: { nombre: 'asc' } }, { sku: 'asc' }],
        include: {
          producto: {
            select: {
              id: true,
              nombre: true,
              imagenUrl: true,
              categoria: { select: { nombre: true } },
            },
          },
          inventarios: {
            where: { sucursalId: { in: sucursales.map((s) => s.id) } },
            select: { sucursalId: true, cantidad: true },
          },
        },
      }),
    ]);

    return {
      items: variantes.map((v) => {
        const invBySuc = new Map(
          v.inventarios.map((i) => [
            i.sucursalId,
            new Prisma.Decimal(i.cantidad.toString()),
          ]),
        );

        let totalDec = new Prisma.Decimal(0);
        const sucRows = sucursales.map((s) => {
          const qtyDec = invBySuc.get(s.id);
          if (qtyDec) {
            totalDec = totalDec.plus(qtyDec);
          }
          return {
            sucursalId: s.id,
            sucursalNombre: s.nombre,
            esMatriz: s.esMatriz,
            cantidad: qtyDec ? qtyDec.toString() : '0',
            tieneRegistro: qtyDec !== undefined,
          };
        });

        return {
          varianteId: v.id,
          productoId: v.producto.id,
          productoNombre: v.producto.nombre,
          productoImagenUrl: v.producto.imagenUrl,
          categoriaNombre: v.producto.categoria?.nombre ?? null,
          sku: v.sku,
          unidadMedida: v.unidadMedida as UnidadMedida,
          permiteDecimales: v.permiteDecimales,
          stockMinimo: new Prisma.Decimal(v.stockMinimo.toString()).toString(),
          cantidadTotal: totalDec.toString(),
          sucursales: sucRows,
        };
      }),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async ajusteMatriz(
    input: AjusteMatrizInventarioInput,
  ): Promise<AjusteMatrizResponseDto> {
    const { empresaId, usuarioId } = this.requireBranchContext();
    const rol = this.tenantContext.getStore()?.rol;

    // Validar variante y permisos decimales para cada objetivo
    const variante = await this.prisma.variante.findUnique({
      where: { id: input.varianteId },
      include: {
        producto: { select: { id: true, nombre: true, estado: true } },
      },
    });
    if (!variante) {
      throw new NotFoundException({
        code: 'VARIANTE_NOT_FOUND',
        message: 'Variante no encontrada en tu empresa',
      });
    }
    if (!variante.activo || variante.producto.estado === EstadoProducto.INACTIVO) {
      throw new BadRequestException({
        code: 'VARIANTE_INACTIVE',
        message: `La variante ${variante.sku} está inactiva o archivada`,
      });
    }

    const objetivoBySucursal = new Map<string, Prisma.Decimal>();
    for (const item of input.ajustes) {
      const targetQty = new Prisma.Decimal(item.cantidadObjetivo);
      if (!variante.permiteDecimales && !targetQty.isInteger()) {
        throw new BadRequestException({
          code: 'DECIMAL_NOT_ALLOWED',
          message: `La variante ${variante.sku} (${variante.unidadMedida}) solo admite cantidades enteras`,
        });
      }
      objetivoBySucursal.set(item.sucursalId, targetQty);
    }

    const sortedSucursalIds = Array.from(objetivoBySucursal.keys()).sort(
      (a, b) => a.localeCompare(b),
    );

    // Validar pertenencia de sucursales al tenant y permiso del usuario
    const sucursalesValidas = await this.prisma.sucursal.findMany({
      where: {
        empresaId,
        estado: EstadoGeneral.ACTIVO,
        id: { in: sortedSucursalIds },
      },
      select: { id: true },
    });
    if (sucursalesValidas.length !== sortedSucursalIds.length) {
      throw new BadRequestException({
        code: 'BRANCH_NOT_FOUND',
        message: 'Una o más sucursales seleccionadas no existen o están inactivas',
      });
    }

    if (rol !== RolUsuario.ADMIN && usuarioId) {
      const asignadas = await this.prisma.usuarioSucursal.findMany({
        where: {
          usuarioId,
          sucursalId: { in: sortedSucursalIds },
        },
        select: { sucursalId: true },
      });
      const assignedSet = new Set(asignadas.map((a) => a.sucursalId));
      const unauthorized = sortedSucursalIds.find((id) => !assignedSet.has(id));
      if (unauthorized) {
        throw new ForbiddenException({
          code: 'BRANCH_FORBIDDEN',
          message: 'No tienes permiso para ajustar inventario en una de las sucursales indicadas',
        });
      }
    }

    const costoUnitario = new Prisma.Decimal(
      variante.precioCompra.toString(),
    ).toFixed(2);
    const referenciaId = randomUUID();

    const movimientos = await this.prisma.$transaction(async (tx) => {
      const createdMovs: MovimientoInventarioDto[] = [];

      for (const sId of sortedSucursalIds) {
        await this.ensureInventarioRow(tx, empresaId, variante.id, sId);
        const locked = await this.lockInventarioRow(
          tx,
          empresaId,
          variante.id,
          sId,
        );

        const stockAnterior = new Prisma.Decimal(locked.cantidad.toString());
        const stockObjetivo = objetivoBySucursal.get(sId)!;
        const delta = stockObjetivo.minus(stockAnterior);

        if (delta.isZero()) continue;

        const prevMovCount = await tx.movimientoInventario.count({
          where: { empresaId, varianteId: variante.id, sucursalId: sId },
        });

        const tipo =
          prevMovCount === 0 && stockAnterior.isZero() && delta.gt(0)
            ? TipoMovimientoInventario.SALDO_INICIAL
            : delta.gt(0)
              ? TipoMovimientoInventario.AJUSTE_POSITIVO
              : TipoMovimientoInventario.AJUSTE_NEGATIVO;

        await tx.inventario.update({
          where: { id: locked.id },
          data: { cantidad: stockObjetivo.toFixed(3) },
        });

        const mov = await tx.movimientoInventario.create({
          data: {
            empresaId,
            varianteId: variante.id,
            sucursalId: sId,
            usuarioId: usuarioId ?? null,
            tipo,
            cantidadDelta: delta.toFixed(3),
            stockAnterior: stockAnterior.toFixed(3),
            stockNuevo: stockObjetivo.toFixed(3),
            costoUnitario,
            referenciaId,
            nota: `Matriz: ${input.nota}`,
          },
          include: {
            variante: {
              select: {
                sku: true,
                unidadMedida: true,
                producto: { select: { id: true, nombre: true } },
              },
            },
            sucursal: { select: { nombre: true } },
            usuario: { select: { nombre: true } },
          },
        });

        createdMovs.push(this.toMovimientoDto(mov));
      }

      return createdMovs;
    });

    return {
      varianteId: variante.id,
      movimientosGenerados: movimientos.length,
      movimientos,
    };
  }

  async listKardex(
    query: KardexQuery,
  ): Promise<PaginatedResponse<MovimientoInventarioDto>> {
    const { sucursalId } = this.requireBranchContext();

    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (query.fechaDesde) {
      createdAtFilter.gte = new Date(`${query.fechaDesde}T00:00:00.000Z`);
    }
    if (query.fechaHasta) {
      createdAtFilter.lte = new Date(`${query.fechaHasta}T23:59:59.999Z`);
    }

    const where: Prisma.MovimientoInventarioWhereInput = {
      sucursalId,
      ...(query.varianteId ? { varianteId: query.varianteId } : {}),
      ...(query.tipo ? { tipo: query.tipo } : {}),
      ...(query.fechaDesde || query.fechaHasta
        ? { createdAt: createdAtFilter }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                nota: { contains: query.search, mode: 'insensitive' },
              },
              {
                variante: {
                  sku: { contains: query.search, mode: 'insensitive' },
                },
              },
              {
                variante: {
                  producto: {
                    nombre: { contains: query.search, mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.movimientoInventario.count({ where }),
      this.prisma.movimientoInventario.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: 'desc' }],
        include: {
          variante: {
            select: {
              sku: true,
              unidadMedida: true,
              producto: { select: { id: true, nombre: true } },
            },
          },
          sucursal: { select: { nombre: true } },
          usuario: { select: { nombre: true } },
        },
      }),
    ]);

    return {
      items: rows.map((r) => this.toMovimientoDto(r)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  private async findAndValidateVariante(
    varianteId: string,
    qty: Prisma.Decimal,
  ) {
    const variante = await this.prisma.variante.findUnique({
      where: { id: varianteId },
      include: {
        producto: {
          select: { id: true, nombre: true, estado: true },
        },
      },
    });

    if (!variante) {
      throw new NotFoundException({
        code: 'VARIANTE_NOT_FOUND',
        message: 'Variante no encontrada en tu empresa',
      });
    }

    if (!variante.activo || variante.producto.estado === EstadoProducto.INACTIVO) {
      throw new BadRequestException({
        code: 'VARIANTE_INACTIVE',
        message: `La variante ${variante.sku} está inactiva o archivada`,
      });
    }

    if (!variante.permiteDecimales && !qty.isInteger()) {
      throw new BadRequestException({
        code: 'DECIMAL_NOT_ALLOWED',
        message: `La variante ${variante.sku} (${variante.unidadMedida}) solo admite cantidades enteras`,
      });
    }

    return variante;
  }

  private async ensureInventarioRow(
    tx: Prisma.TransactionClient,
    empresaId: string,
    varianteId: string,
    sucursalId: string,
  ): Promise<void> {
    const newId = randomUUID();
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "Inventario" ("id", "empresaId", "varianteId", "sucursalId", "cantidad", "updatedAt")
      VALUES (${newId}::uuid, ${empresaId}::uuid, ${varianteId}::uuid, ${sucursalId}::uuid, 0, NOW())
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
        message: 'No se pudo bloquear el registro de inventario',
      });
    }
    return row;
  }

  private requireBranchContext(): {
    empresaId: string;
    sucursalId: string;
    usuarioId: string | undefined;
  } {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para gestionar inventario',
      });
    }
    const sucursalId = this.tenantContext.getSucursalId();
    if (!sucursalId) {
      throw new BadRequestException({
        code: 'BRANCH_REQUIRED',
        message: 'Se requiere una sucursal activa (X-Sucursal-Id)',
      });
    }
    return {
      empresaId,
      sucursalId,
      usuarioId: this.tenantContext.getUsuarioId(),
    };
  }

  private toMovimientoDto(row: {
    id: string;
    empresaId: string;
    varianteId: string;
    sucursalId: string;
    usuarioId: string | null;
    tipo: string;
    cantidadDelta: { toString(): string };
    stockAnterior: { toString(): string };
    stockNuevo: { toString(): string };
    costoUnitario: { toString(): string } | null;
    referenciaId: string | null;
    nota: string | null;
    createdAt: Date;
    variante: {
      sku: string;
      unidadMedida: string;
      producto: { id: string; nombre: string };
    };
    sucursal: { nombre: string };
    usuario: { nombre: string } | null;
  }): MovimientoInventarioDto {
    return {
      id: row.id,
      empresaId: row.empresaId,
      varianteId: row.varianteId,
      sku: row.variante.sku,
      productoId: row.variante.producto.id,
      productoNombre: row.variante.producto.nombre,
      unidadMedida: row.variante.unidadMedida as UnidadMedida,
      sucursalId: row.sucursalId,
      sucursalNombre: row.sucursal.nombre,
      usuarioId: row.usuarioId,
      usuarioNombre: row.usuario?.nombre ?? null,
      tipo: row.tipo as TipoMovimientoInventario,
      cantidadDelta: new Prisma.Decimal(row.cantidadDelta.toString()).toString(),
      stockAnterior: new Prisma.Decimal(row.stockAnterior.toString()).toString(),
      stockNuevo: new Prisma.Decimal(row.stockNuevo.toString()).toString(),
      costoUnitario: row.costoUnitario
        ? new Prisma.Decimal(row.costoUnitario.toString()).toFixed(2)
        : null,
      referenciaId: row.referenciaId,
      nota: row.nota,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
