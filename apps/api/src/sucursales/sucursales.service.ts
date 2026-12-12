import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateSucursalInput,
  EstadoGeneral,
  type PaginatedResponse,
  type SucursalDto,
  type UpdateSucursalInput,
} from '@saas-erp/shared';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

export interface SucursalesListResponse extends PaginatedResponse<SucursalDto> {
  quota: {
    currentActive: number;
    maxAllowed: number | null;
  };
}

@Injectable()
export class SucursalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list(query: {
    page: number;
    limit: number;
    search?: string;
    estado?: EstadoGeneral;
  }): Promise<SucursalesListResponse> {
    const empresaId = this.requireEmpresaId();

    const where = {
      ...(query.estado ? { estado: query.estado } : {}),
      ...(query.search
        ? {
            OR: [
              { nombre: { contains: query.search, mode: 'insensitive' as const } },
              {
                direccion: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows, currentActive, empresa] = await Promise.all([
      this.prisma.sucursal.count({ where }),
      this.prisma.sucursal.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ esMatriz: 'desc' }, { nombre: 'asc' }],
      }),
      this.prisma.sucursal.count({ where: { estado: EstadoGeneral.ACTIVO } }),
      this.prisma.unscoped.empresa.findUnique({
        where: { id: empresaId },
        select: { plan: { select: { maxSucursales: true } } },
      }),
    ]);

    return {
      items: rows.map((s) => this.toDto(s)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
      quota: {
        currentActive,
        maxAllowed: empresa?.plan?.maxSucursales ?? null,
      },
    };
  }

  async create(input: CreateSucursalInput): Promise<SucursalDto> {
    const empresaId = this.requireEmpresaId();

    const [activeCount, empresa] = await Promise.all([
      this.prisma.sucursal.count({ where: { estado: EstadoGeneral.ACTIVO } }),
      this.prisma.unscoped.empresa.findUnique({
        where: { id: empresaId },
        select: { plan: { select: { maxSucursales: true } } },
      }),
    ]);

    const maxAllowed = empresa?.plan?.maxSucursales;
    if (maxAllowed !== undefined && activeCount >= maxAllowed) {
      throw new ForbiddenException({
        code: 'PLAN_LIMIT_REACHED',
        message: `Tu plan permite un máximo de ${maxAllowed} sucursal(es) activa(s)`,
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      if (input.esMatriz) {
        await tx.sucursal.updateMany({
          where: { esMatriz: true },
          data: { esMatriz: false },
        });
      }

      return tx.sucursal.create({
        data: {
          empresaId,
          nombre: input.nombre,
          direccion: input.direccion || null,
          telefono: input.telefono || null,
          esMatriz: input.esMatriz ?? false,
          estado: EstadoGeneral.ACTIVO,
        },
      });
    });

    return this.toDto(created);
  }

  async update(id: string, input: UpdateSucursalInput): Promise<SucursalDto> {
    this.requireEmpresaId();

    const existing = await this.prisma.sucursal.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'SUCURSAL_NOT_FOUND',
        message: 'Sucursal no encontrada',
      });
    }

    if (input.estado === EstadoGeneral.INACTIVO) {
      await this.assertCanArchive(existing);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.esMatriz === true) {
        await tx.sucursal.updateMany({
          where: { id: { not: id }, esMatriz: true },
          data: { esMatriz: false },
        });
      }

      return tx.sucursal.update({
        where: { id },
        data: {
          ...(input.nombre !== undefined ? { nombre: input.nombre } : {}),
          ...(input.direccion !== undefined
            ? { direccion: input.direccion || null }
            : {}),
          ...(input.telefono !== undefined
            ? { telefono: input.telefono || null }
            : {}),
          ...(input.esMatriz !== undefined ? { esMatriz: input.esMatriz } : {}),
          ...(input.estado !== undefined ? { estado: input.estado } : {}),
        },
      });
    });

    return this.toDto(updated);
  }

  async archive(id: string): Promise<SucursalDto> {
    this.requireEmpresaId();

    const existing = await this.prisma.sucursal.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'SUCURSAL_NOT_FOUND',
        message: 'Sucursal no encontrada',
      });
    }

    await this.assertCanArchive(existing);

    const updated = await this.prisma.sucursal.update({
      where: { id },
      data: { estado: EstadoGeneral.INACTIVO },
    });

    return this.toDto(updated);
  }

  private async assertCanArchive(sucursal: {
    id: string;
    esMatriz: boolean;
    estado: string;
  }) {
    if (sucursal.esMatriz) {
      throw new BadRequestException({
        code: 'CANNOT_ARCHIVE_MATRIZ',
        message:
          'No puedes archivar la sucursal matriz. Designa otra matriz primero.',
      });
    }
    const activeCount = await this.prisma.sucursal.count({
      where: { estado: EstadoGeneral.ACTIVO },
    });
    if (sucursal.estado === EstadoGeneral.ACTIVO && activeCount <= 1) {
      throw new BadRequestException({
        code: 'LAST_ACTIVE_BRANCH',
        message: 'La empresa debe mantener al menos una sucursal activa',
      });
    }
  }

  private requireEmpresaId(): string {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa',
      });
    }
    return empresaId;
  }

  private toDto(s: {
    id: string;
    empresaId: string;
    nombre: string;
    direccion: string | null;
    telefono: string | null;
    esMatriz: boolean;
    estado: unknown;
    createdAt: Date;
  }): SucursalDto {
    return {
      id: s.id,
      empresaId: s.empresaId,
      nombre: s.nombre,
      direccion: s.direccion,
      telefono: s.telefono,
      esMatriz: s.esMatriz,
      estado: s.estado as EstadoGeneral,
      createdAt: s.createdAt.toISOString(),
    };
  }
}
