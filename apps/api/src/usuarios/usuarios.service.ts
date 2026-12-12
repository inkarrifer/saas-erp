import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateUsuarioInput,
  EstadoGeneral,
  type PaginatedResponse,
  RolUsuario,
  type UpdateUsuarioInput,
  type UsuarioDto,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

export interface UsuariosListResponse extends PaginatedResponse<UsuarioDto> {
  quota: {
    currentActive: number;
    maxAllowed: number | null;
  };
}

@Injectable()
export class UsuariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list(query: {
    page: number;
    limit: number;
    search?: string;
    rol?: RolUsuario;
    activo?: boolean;
  }): Promise<UsuariosListResponse> {
    const empresaId = this.requireEmpresaId();

    const where = {
      rol: query.rol ? query.rol : { not: RolUsuario.SUPER_ADMIN },
      ...(query.activo !== undefined ? { activo: query.activo } : {}),
      ...(query.search
        ? {
            OR: [
              { nombre: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, rows, currentActive, empresa] = await Promise.all([
      this.prisma.usuario.count({ where }),
      this.prisma.usuario.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ activo: 'desc' }, { createdAt: 'desc' }],
        include: {
          sucursalesAsignadas: {
            include: {
              sucursal: { select: { id: true, nombre: true, esMatriz: true } },
            },
          },
        },
      }),
      this.prisma.usuario.count({
        where: { activo: true, rol: { not: RolUsuario.SUPER_ADMIN } },
      }),
      this.prisma.unscoped.empresa.findUnique({
        where: { id: empresaId },
        select: { plan: { select: { maxUsuarios: true } } },
      }),
    ]);

    return {
      items: rows.map((u) => this.toDto(u)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
      quota: {
        currentActive,
        maxAllowed: empresa?.plan?.maxUsuarios ?? null,
      },
    };
  }

  async create(input: CreateUsuarioInput): Promise<UsuarioDto> {
    const empresaId = this.requireEmpresaId();

    const [activeCount, empresa, existingEmail] = await Promise.all([
      this.prisma.usuario.count({
        where: { activo: true, rol: { not: RolUsuario.SUPER_ADMIN } },
      }),
      this.prisma.unscoped.empresa.findUnique({
        where: { id: empresaId },
        select: { plan: { select: { maxUsuarios: true } } },
      }),
      this.prisma.unscoped.usuario.findUnique({
        where: { email: input.email },
        select: { id: true },
      }),
    ]);

    const maxAllowed = empresa?.plan?.maxUsuarios;
    if (maxAllowed !== undefined && activeCount >= maxAllowed) {
      throw new ForbiddenException({
        code: 'PLAN_LIMIT_REACHED',
        message: `Tu plan permite un máximo de ${maxAllowed} usuario(s) activo(s)`,
      });
    }

    if (existingEmail) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'El correo ya se encuentra registrado en la plataforma',
      });
    }

    const sucursalesInput = this.normalizeSucursales(input.sucursales);
    await this.validateTenantBranches(sucursalesInput.map((s) => s.sucursalId));

    const passwordHash = await bcrypt.hash(input.password, 10);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.usuario.create({
        data: {
          empresaId,
          nombre: input.nombre,
          email: input.email,
          passwordHash,
          rol: input.rol,
          permisosExtra: input.permisosExtra ?? [],
          permisosDenegados: input.permisosDenegados ?? [],
          activo: true,
        },
      });

      if (sucursalesInput.length > 0) {
        await tx.usuarioSucursal.createMany({
          data: sucursalesInput.map((s) => ({
            empresaId,
            usuarioId: user.id,
            sucursalId: s.sucursalId,
            esPredeterminada: s.esPredeterminada,
          })),
        });
      }

      return tx.usuario.findUniqueOrThrow({
        where: { id: user.id },
        include: {
          sucursalesAsignadas: {
            include: {
              sucursal: { select: { id: true, nombre: true, esMatriz: true } },
            },
          },
        },
      });
    });

    return this.toDto(created);
  }

  async update(
    id: string,
    input: UpdateUsuarioInput,
    actorUserId: string,
  ): Promise<UsuarioDto> {
    const empresaId = this.requireEmpresaId();

    const existing = await this.prisma.usuario.findFirst({
      where: { id, rol: { not: RolUsuario.SUPER_ADMIN } },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'USUARIO_NOT_FOUND',
        message: 'Usuario no encontrado',
      });
    }

    if (id === actorUserId && input.activo === false) {
      throw new BadRequestException({
        code: 'CANNOT_DEACTIVATE_SELF',
        message: 'No puedes desactivar tu propio usuario',
      });
    }

    const removingAdminRole =
      existing.rol === RolUsuario.ADMIN &&
      ((input.rol !== undefined && input.rol !== RolUsuario.ADMIN) ||
        input.activo === false);

    if (removingAdminRole) {
      const otherAdmins = await this.prisma.usuario.count({
        where: {
          id: { not: id },
          rol: RolUsuario.ADMIN,
          activo: true,
        },
      });
      if (otherAdmins === 0) {
        throw new BadRequestException({
          code: 'LAST_ACTIVE_ADMIN',
          message: 'Debe existir al menos un administrador activo en la empresa',
        });
      }
    }

    const sucursalesInput =
      input.sucursales !== undefined
        ? this.normalizeSucursales(input.sucursales)
        : undefined;

    if (sucursalesInput) {
      await this.validateTenantBranches(
        sucursalesInput.map((s) => s.sucursalId),
      );
    }

    const passwordHash =
      input.password && input.password.length >= 6
        ? await bcrypt.hash(input.password, 10)
        : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id },
        data: {
          ...(input.nombre !== undefined ? { nombre: input.nombre } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          ...(input.rol !== undefined ? { rol: input.rol } : {}),
          ...(input.activo !== undefined ? { activo: input.activo } : {}),
          ...(input.permisosExtra !== undefined
            ? { permisosExtra: input.permisosExtra }
            : {}),
          ...(input.permisosDenegados !== undefined
            ? { permisosDenegados: input.permisosDenegados }
            : {}),
        },
      });

      if (sucursalesInput !== undefined) {
        await tx.usuarioSucursal.deleteMany({ where: { usuarioId: id } });
        if (sucursalesInput.length > 0) {
          await tx.usuarioSucursal.createMany({
            data: sucursalesInput.map((s) => ({
              empresaId,
              usuarioId: id,
              sucursalId: s.sucursalId,
              esPredeterminada: s.esPredeterminada,
            })),
          });
        }
      }

      if (input.activo === false) {
        await this.prisma.unscoped.refreshToken.updateMany({
          where: { usuarioId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return tx.usuario.findUniqueOrThrow({
        where: { id },
        include: {
          sucursalesAsignadas: {
            include: {
              sucursal: { select: { id: true, nombre: true, esMatriz: true } },
            },
          },
        },
      });
    });

    return this.toDto(updated);
  }

  async archive(id: string, actorUserId: string): Promise<UsuarioDto> {
    return this.update(id, { activo: false }, actorUserId);
  }

  private normalizeSucursales(
    list: Array<{ sucursalId: string; esPredeterminada?: boolean }> = [],
  ) {
    const seen = new Set<string>();
    const unique: Array<{ sucursalId: string; esPredeterminada: boolean }> = [];
    let hasDefault = false;

    for (const item of list) {
      if (seen.has(item.sucursalId)) continue;
      seen.add(item.sucursalId);
      const isDef = Boolean(item.esPredeterminada) && !hasDefault;
      if (isDef) hasDefault = true;
      unique.push({ sucursalId: item.sucursalId, esPredeterminada: isDef });
    }

    if (unique.length > 0 && !hasDefault) {
      unique[0].esPredeterminada = true;
    }

    return unique;
  }

  private async validateTenantBranches(sucursalIds: string[]) {
    if (sucursalIds.length === 0) return;

    const validBranches = await this.prisma.sucursal.findMany({
      where: {
        id: { in: sucursalIds },
        estado: EstadoGeneral.ACTIVO,
      },
      select: { id: true },
    });

    if (validBranches.length !== sucursalIds.length) {
      throw new BadRequestException({
        code: 'INVALID_BRANCH_ASSIGNMENT',
        message:
          'Una o más sucursales no existen, están inactivas o no pertenecen a tu empresa',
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

  private toDto(u: {
    id: string;
    empresaId: string | null;
    nombre: string;
    email: string;
    rol: unknown;
    activo: boolean;
    permisosExtra: string[];
    permisosDenegados: string[];
    createdAt: Date;
    sucursalesAsignadas: Array<{
      esPredeterminada: boolean;
      sucursal: { id: string; nombre: string; esMatriz: boolean };
    }>;
  }): UsuarioDto {
    return {
      id: u.id,
      empresaId: u.empresaId,
      nombre: u.nombre,
      email: u.email,
      rol: u.rol as RolUsuario,
      activo: u.activo,
      permisosExtra: u.permisosExtra,
      permisosDenegados: u.permisosDenegados,
      sucursalesAsignadas: u.sucursalesAsignadas.map((a) => ({
        sucursalId: a.sucursal.id,
        nombre: a.sucursal.nombre,
        esMatriz: a.sucursal.esMatriz,
        esPredeterminada: a.esPredeterminada,
      })),
      createdAt: u.createdAt.toISOString(),
    };
  }
}
