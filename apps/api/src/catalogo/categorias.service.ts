import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CategoriaDto,
  type CategoriasQuery,
  type CreateCategoriaInput,
  EstadoGeneral,
  type PaginatedResponse,
  type UpdateCategoriaInput,
} from '@saas-erp/shared';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CategoriasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list(query: CategoriasQuery): Promise<PaginatedResponse<CategoriaDto>> {
    this.requireEmpresaId();

    const where = {
      ...(query.estado ? { estado: query.estado } : {}),
      ...(query.search
        ? {
            OR: [
              {
                nombre: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
              {
                descripcion: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.categoria.count({ where }),
      this.prisma.categoria.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ estado: 'asc' }, { nombre: 'asc' }],
        include: {
          _count: {
            select: { productos: true },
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

  async create(input: CreateCategoriaInput): Promise<CategoriaDto> {
    const empresaId = this.requireEmpresaId();

    const duplicate = await this.prisma.categoria.findFirst({
      where: {
        nombre: {
          equals: input.nombre,
          mode: 'insensitive',
        },
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException({
        code: 'CATEGORIA_ALREADY_EXISTS',
        message: 'Ya existe una categoría con ese nombre en tu empresa',
      });
    }

    const created = await this.prisma.categoria.create({
      data: {
        empresaId,
        nombre: input.nombre,
        descripcion: input.descripcion || null,
        estado: EstadoGeneral.ACTIVO,
      },
      include: {
        _count: {
          select: { productos: true },
        },
      },
    });

    return this.toDto(created);
  }

  async update(id: string, input: UpdateCategoriaInput): Promise<CategoriaDto> {
    this.requireEmpresaId();

    const existing = await this.prisma.categoria.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'CATEGORIA_NOT_FOUND',
        message: 'Categoría no encontrada',
      });
    }

    if (input.nombre && input.nombre.toLowerCase() !== existing.nombre.toLowerCase()) {
      const duplicate = await this.prisma.categoria.findFirst({
        where: {
          id: { not: id },
          nombre: {
            equals: input.nombre,
            mode: 'insensitive',
          },
        },
        select: { id: true },
      });

      if (duplicate) {
        throw new ConflictException({
          code: 'CATEGORIA_ALREADY_EXISTS',
          message: 'Ya existe otra categoría con ese nombre en tu empresa',
        });
      }
    }

    const updated = await this.prisma.categoria.update({
      where: { id },
      data: {
        ...(input.nombre !== undefined ? { nombre: input.nombre } : {}),
        ...(input.descripcion !== undefined
          ? { descripcion: input.descripcion || null }
          : {}),
        ...(input.estado !== undefined ? { estado: input.estado } : {}),
      },
      include: {
        _count: {
          select: { productos: true },
        },
      },
    });

    return this.toDto(updated);
  }

  private requireEmpresaId(): string {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para gestionar categorías',
      });
    }
    return empresaId;
  }

  private toDto(row: {
    id: string;
    empresaId: string;
    nombre: string;
    descripcion: string | null;
    estado: string;
    createdAt: Date;
    updatedAt: Date;
    _count?: { productos: number };
  }): CategoriaDto {
    return {
      id: row.id,
      empresaId: row.empresaId,
      nombre: row.nombre,
      descripcion: row.descripcion,
      estado: row.estado as EstadoGeneral,
      productosCount: row._count?.productos ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
