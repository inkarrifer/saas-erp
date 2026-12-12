import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type CreateProductoInput,
  EstadoProducto,
  type PaginatedResponse,
  type ProductoDto,
  type ProductosQuery,
  UnidadMedida,
  type UpdateProductoEstadoInput,
  type UpdateProductoInput,
  type VarianteAtributoValue,
  type VarianteDto,
  type VarianteInput,
} from '@saas-erp/shared';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProductosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list(query: ProductosQuery): Promise<PaginatedResponse<ProductoDto>> {
    this.requireEmpresaId();

    const where: Prisma.ProductoWhereInput = {
      ...(query.categoriaId ? { categoriaId: query.categoriaId } : {}),
      ...(query.estado ? { estado: query.estado } : {}),
      ...(query.disponiblePos !== undefined
        ? { disponiblePos: query.disponiblePos }
        : {}),
      ...(query.disponibleWeb !== undefined
        ? { disponibleWeb: query.disponibleWeb }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                nombre: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                descripcion: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                motivoIconografico: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                variantes: {
                  some: {
                    OR: [
                      {
                        sku: {
                          contains: query.search,
                          mode: 'insensitive',
                        },
                      },
                      {
                        codigoBarras: {
                          contains: query.search,
                          mode: 'insensitive',
                        },
                      },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.producto.count({ where }),
      this.prisma.producto.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: 'desc' }],
        include: {
          categoria: {
            select: { id: true, nombre: true },
          },
          variantes: {
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findById(id: string): Promise<ProductoDto> {
    this.requireEmpresaId();

    const row = await this.prisma.producto.findUnique({
      where: { id },
      include: {
        categoria: {
          select: { id: true, nombre: true },
        },
        variantes: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!row) {
      throw new NotFoundException({
        code: 'PRODUCTO_NOT_FOUND',
        message: 'Producto no encontrado',
      });
    }

    return this.toDto(row);
  }

  async create(input: CreateProductoInput): Promise<ProductoDto> {
    const empresaId = this.requireEmpresaId();

    if (input.categoriaId) {
      await this.assertCategoriaBelongsToTenant(input.categoriaId);
    }

    this.assertUniqueSkusInPayload(input.variantes);
    await this.assertSkusAvailable(
      input.variantes.map((v) => v.sku),
      undefined,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const producto = await tx.producto.create({
        data: {
          empresaId,
          categoriaId: input.categoriaId ?? null,
          nombre: input.nombre,
          descripcion: input.descripcion || null,
          motivoIconografico: input.motivoIconografico || null,
          esPiezaUnica: input.esPiezaUnica ?? false,
          disponiblePos: input.disponiblePos ?? true,
          disponibleWeb: input.disponibleWeb ?? false,
          imagenUrl: input.imagenUrl || null,
          estado: input.estado ?? EstadoProducto.ACTIVO,
        },
      });

      for (const variant of input.variantes) {
        await tx.variante.create({
          data: this.buildVarianteWriteData(empresaId, producto.id, variant),
        });
      }

      return tx.producto.findUniqueOrThrow({
        where: { id: producto.id },
        include: {
          categoria: { select: { id: true, nombre: true } },
          variantes: { orderBy: { createdAt: 'asc' } },
        },
      });
    });

    return this.toDto(created);
  }

  async update(id: string, input: UpdateProductoInput): Promise<ProductoDto> {
    const empresaId = this.requireEmpresaId();

    const existing = await this.prisma.producto.findUnique({
      where: { id },
      include: {
        variantes: {
          include: {
            _count: {
              select: {
                inventarios: true,
                movimientosInventario: true,
                detallesVenta: true,
                detallesCompra: true,
              },
            },
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'PRODUCTO_NOT_FOUND',
        message: 'Producto no encontrado',
      });
    }

    if (input.categoriaId) {
      await this.assertCategoriaBelongsToTenant(input.categoriaId);
    }

    if (input.variantes) {
      this.assertUniqueSkusInPayload(input.variantes);

      const existingIds = new Set(existing.variantes.map((v) => v.id));
      for (const v of input.variantes) {
        if (v.id && !existingIds.has(v.id)) {
          throw new BadRequestException({
            code: 'VARIANTE_NOT_BELONG_TO_PRODUCTO',
            message: 'Una variante indicada no pertenece a este producto',
          });
        }
      }

      await this.assertSkusAvailable(
        input.variantes.map((v) => v.sku),
        existing.id,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.producto.update({
        where: { id: existing.id },
        data: {
          ...(input.nombre !== undefined ? { nombre: input.nombre } : {}),
          ...(input.descripcion !== undefined
            ? { descripcion: input.descripcion || null }
            : {}),
          ...(input.categoriaId !== undefined
            ? { categoriaId: input.categoriaId ?? null }
            : {}),
          ...(input.motivoIconografico !== undefined
            ? { motivoIconografico: input.motivoIconografico || null }
            : {}),
          ...(input.esPiezaUnica !== undefined
            ? { esPiezaUnica: input.esPiezaUnica }
            : {}),
          ...(input.disponiblePos !== undefined
            ? { disponiblePos: input.disponiblePos }
            : {}),
          ...(input.disponibleWeb !== undefined
            ? { disponibleWeb: input.disponibleWeb }
            : {}),
          ...(input.imagenUrl !== undefined
            ? { imagenUrl: input.imagenUrl || null }
            : {}),
          ...(input.estado !== undefined ? { estado: input.estado } : {}),
        },
      });

      if (input.variantes) {
        const submittedIds = new Set(
          input.variantes.map((v) => v.id).filter((vid): vid is string => Boolean(vid)),
        );

        // Variantes omitidas: archivar si tienen historial/stock, eliminar si nunca se usaron
        for (const oldVariant of existing.variantes) {
          if (submittedIds.has(oldVariant.id)) continue;
          const hasHistory =
            oldVariant._count.inventarios > 0 ||
            oldVariant._count.movimientosInventario > 0 ||
            oldVariant._count.detallesVenta > 0 ||
            oldVariant._count.detallesCompra > 0;

          if (hasHistory) {
            await tx.variante.update({
              where: { id: oldVariant.id },
              data: { activo: false },
            });
          } else {
            await tx.variante.delete({
              where: { id: oldVariant.id },
            });
          }
        }

        // Actualizar existentes o crear nuevas
        for (const variant of input.variantes) {
          if (variant.id) {
            await tx.variante.update({
              where: { id: variant.id },
              data: {
                sku: variant.sku,
                codigoBarras: variant.codigoBarras || null,
                unidadMedida: variant.unidadMedida,
                permiteDecimales: variant.permiteDecimales,
                precioCompra: new Prisma.Decimal(variant.precioCompra).toFixed(2),
                precioVenta: new Prisma.Decimal(variant.precioVenta).toFixed(2),
                stockMinimo: new Prisma.Decimal(variant.stockMinimo).toFixed(3),
                atributos: variant.atributos as Prisma.InputJsonValue,
                activo: variant.activo,
              },
            });
          } else {
            await tx.variante.create({
              data: this.buildVarianteWriteData(empresaId, existing.id, variant),
            });
          }
        }
      }

      return tx.producto.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          categoria: { select: { id: true, nombre: true } },
          variantes: { orderBy: { createdAt: 'asc' } },
        },
      });
    });

    return this.toDto(updated);
  }

  async updateEstado(
    id: string,
    input: UpdateProductoEstadoInput,
  ): Promise<ProductoDto> {
    this.requireEmpresaId();

    const existing = await this.prisma.producto.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'PRODUCTO_NOT_FOUND',
        message: 'Producto no encontrado',
      });
    }

    const updated = await this.prisma.producto.update({
      where: { id },
      data: { estado: input.estado },
      include: {
        categoria: { select: { id: true, nombre: true } },
        variantes: { orderBy: { createdAt: 'asc' } },
      },
    });

    return this.toDto(updated);
  }

  private buildVarianteWriteData(
    empresaId: string,
    productoId: string,
    variant: VarianteInput,
  ) {
    return {
      empresaId,
      productoId,
      sku: variant.sku,
      codigoBarras: variant.codigoBarras || null,
      unidadMedida: variant.unidadMedida,
      permiteDecimales: variant.permiteDecimales,
      precioCompra: new Prisma.Decimal(variant.precioCompra).toFixed(2),
      precioVenta: new Prisma.Decimal(variant.precioVenta).toFixed(2),
      stockMinimo: new Prisma.Decimal(variant.stockMinimo).toFixed(3),
      atributos: variant.atributos as Prisma.InputJsonValue,
      activo: variant.activo,
    };
  }

  private async assertCategoriaBelongsToTenant(categoriaId: string) {
    const cat = await this.prisma.categoria.findUnique({
      where: { id: categoriaId },
      select: { id: true },
    });
    if (!cat) {
      throw new BadRequestException({
        code: 'CATEGORIA_NOT_FOUND',
        message: 'La categoría seleccionada no existe en tu empresa',
      });
    }
  }

  private assertUniqueSkusInPayload(variantes: VarianteInput[]) {
    const seen = new Set<string>();
    for (const v of variantes) {
      const normalized = v.sku.trim().toUpperCase();
      if (seen.has(normalized)) {
        throw new BadRequestException({
          code: 'DUPLICATE_SKU_IN_PAYLOAD',
          message: `El SKU "${v.sku}" está repetido dentro del mismo producto`,
        });
      }
      seen.add(normalized);
    }
  }

  private async assertSkusAvailable(
    skus: string[],
    excludeProductoId?: string,
  ) {
    const existing = await this.prisma.variante.findMany({
      where: {
        sku: { in: skus },
        ...(excludeProductoId
          ? { productoId: { not: excludeProductoId } }
          : {}),
      },
      select: { sku: true },
    });

    if (existing.length > 0) {
      const conflicts = existing.map((e) => e.sku).join(', ');
      throw new ConflictException({
        code: 'SKU_ALREADY_EXISTS',
        message: `Los siguientes SKUs ya están registrados en otro producto: ${conflicts}`,
      });
    }
  }

  private requireEmpresaId(): string {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para gestionar productos',
      });
    }
    return empresaId;
  }

  private toVarianteDto(v: {
    id: string;
    empresaId: string;
    productoId: string;
    sku: string;
    codigoBarras: string | null;
    unidadMedida: string;
    permiteDecimales: boolean;
    precioCompra: { toString(): string };
    precioVenta: { toString(): string };
    stockMinimo: { toString(): string };
    atributos: Prisma.JsonValue;
    activo: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): VarianteDto {
    const rawAtributos =
      v.atributos &&
      typeof v.atributos === 'object' &&
      !Array.isArray(v.atributos)
        ? (v.atributos as Record<string, VarianteAtributoValue>)
        : {};

    return {
      id: v.id,
      empresaId: v.empresaId,
      productoId: v.productoId,
      sku: v.sku,
      codigoBarras: v.codigoBarras,
      unidadMedida: v.unidadMedida as UnidadMedida,
      permiteDecimales: v.permiteDecimales,
      precioCompra: new Prisma.Decimal(v.precioCompra.toString()).toFixed(2),
      precioVenta: new Prisma.Decimal(v.precioVenta.toString()).toFixed(2),
      stockMinimo: new Prisma.Decimal(v.stockMinimo.toString()).toString(),
      atributos: rawAtributos,
      activo: v.activo,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
    };
  }

  private toDto(row: {
    id: string;
    empresaId: string;
    categoriaId: string | null;
    categoria: { id: string; nombre: string } | null;
    nombre: string;
    descripcion: string | null;
    motivoIconografico: string | null;
    esPiezaUnica: boolean;
    disponiblePos: boolean;
    disponibleWeb: boolean;
    imagenUrl: string | null;
    estado: string;
    variantes: Array<{
      id: string;
      empresaId: string;
      productoId: string;
      sku: string;
      codigoBarras: string | null;
      unidadMedida: string;
      permiteDecimales: boolean;
      precioCompra: { toString(): string };
      precioVenta: { toString(): string };
      stockMinimo: { toString(): string };
      atributos: Prisma.JsonValue;
      activo: boolean;
      createdAt: Date;
      updatedAt: Date;
    }>;
    createdAt: Date;
    updatedAt: Date;
  }): ProductoDto {
    return {
      id: row.id,
      empresaId: row.empresaId,
      categoriaId: row.categoriaId,
      categoria: row.categoria,
      nombre: row.nombre,
      descripcion: row.descripcion,
      motivoIconografico: row.motivoIconografico,
      esPiezaUnica: row.esPiezaUnica,
      disponiblePos: row.disponiblePos,
      disponibleWeb: row.disponibleWeb,
      imagenUrl: row.imagenUrl,
      estado: row.estado as EstadoProducto,
      variantes: row.variantes.map((v) => this.toVarianteDto(v)),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
