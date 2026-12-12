import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type ClienteDto,
  type CreateClienteInput,
  type PaginatedResponse,
  TipoDocumentoIdentidad,
  type UpdateClienteInput,
} from '@saas-erp/shared';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ClientesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list(query: {
    page: number;
    limit: number;
    search?: string;
    tipoDocumento?: TipoDocumentoIdentidad;
  }): Promise<PaginatedResponse<ClienteDto>> {
    this.requireEmpresaId();

    const where = {
      ...(query.tipoDocumento ? { tipoDocumento: query.tipoDocumento } : {}),
      ...(query.search
        ? {
            OR: [
              {
                numeroDocumento: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
              {
                nombres: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
              {
                apellidos: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
              {
                telefono: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.cliente.count({ where }),
      this.prisma.cliente.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      items: rows.map((c) => this.toDto(c)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async create(input: CreateClienteInput): Promise<ClienteDto> {
    const empresaId = this.requireEmpresaId();

    const existing = await this.prisma.cliente.findFirst({
      where: { numeroDocumento: input.numeroDocumento },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'DOCUMENT_ALREADY_EXISTS',
        message: 'Ya existe un cliente registrado con ese número de documento',
      });
    }

    const created = await this.prisma.cliente.create({
      data: {
        empresaId,
        tipoDocumento: input.tipoDocumento,
        numeroDocumento: input.numeroDocumento,
        nombres: input.nombres,
        apellidos: input.apellidos || null,
        email: input.email || null,
        telefono: input.telefono || null,
        direccion: input.direccion || null,
      },
    });

    return this.toDto(created);
  }

  async update(id: string, input: UpdateClienteInput): Promise<ClienteDto> {
    this.requireEmpresaId();

    const existing = await this.prisma.cliente.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'CLIENTE_NOT_FOUND',
        message: 'Cliente no encontrado',
      });
    }

    if (
      input.numeroDocumento &&
      input.numeroDocumento !== existing.numeroDocumento
    ) {
      const dup = await this.prisma.cliente.findFirst({
        where: {
          id: { not: id },
          numeroDocumento: input.numeroDocumento,
        },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException({
          code: 'DOCUMENT_ALREADY_EXISTS',
          message: 'Ya existe otro cliente con ese número de documento',
        });
      }
    }

    const updated = await this.prisma.cliente.update({
      where: { id },
      data: {
        ...(input.tipoDocumento !== undefined
          ? { tipoDocumento: input.tipoDocumento }
          : {}),
        ...(input.numeroDocumento !== undefined
          ? { numeroDocumento: input.numeroDocumento }
          : {}),
        ...(input.nombres !== undefined ? { nombres: input.nombres } : {}),
        ...(input.apellidos !== undefined
          ? { apellidos: input.apellidos || null }
          : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.telefono !== undefined
          ? { telefono: input.telefono || null }
          : {}),
        ...(input.direccion !== undefined
          ? { direccion: input.direccion || null }
          : {}),
      },
    });

    return this.toDto(updated);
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

  private toDto(c: {
    id: string;
    empresaId: string;
    tipoDocumento: unknown;
    numeroDocumento: string;
    nombres: string;
    apellidos: string | null;
    email: string | null;
    telefono: string | null;
    direccion: string | null;
    createdAt: Date;
  }): ClienteDto {
    return {
      id: c.id,
      empresaId: c.empresaId,
      tipoDocumento: c.tipoDocumento as TipoDocumentoIdentidad,
      numeroDocumento: c.numeroDocumento,
      nombres: c.nombres,
      apellidos: c.apellidos,
      email: c.email,
      telefono: c.telefono,
      direccion: c.direccion,
      createdAt: c.createdAt.toISOString(),
    };
  }
}
