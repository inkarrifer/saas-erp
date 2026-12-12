import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EstadoGeneral, RolUsuario, uuidSchema } from '@saas-erp/shared';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { REQUIRE_BRANCH_KEY } from '../decorators/require-branch.decorator';
import { TenantContextService } from '../tenant/tenant-context.service';

@Injectable()
export class BranchGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requireBranch = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_BRANCH_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requireBranch) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser; branchId?: string }>();
    const user = request.user;

    if (!user?.empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para operar en sucursal',
      });
    }

    const rawHeader = request.headers['x-sucursal-id'];
    const sucursalId =
      typeof rawHeader === 'string' ? rawHeader.trim() : undefined;

    if (!sucursalId || !uuidSchema.safeParse(sucursalId).success) {
      throw new BadRequestException({
        code: 'BRANCH_REQUIRED',
        message: 'Header X-Sucursal-Id es obligatorio y debe ser un UUID válido',
      });
    }

    const sucursal = await this.prisma.unscoped.sucursal.findFirst({
      where: {
        id: sucursalId,
        empresaId: user.empresaId,
        estado: EstadoGeneral.ACTIVO,
      },
      select: { id: true },
    });

    if (!sucursal) {
      throw new ForbiddenException({
        code: 'BRANCH_FORBIDDEN',
        message: 'La sucursal no pertenece a tu empresa o está inactiva',
      });
    }

    if (user.rol !== RolUsuario.ADMIN) {
      const assigned = await this.prisma.unscoped.usuarioSucursal.findUnique({
        where: {
          usuarioId_sucursalId: {
            usuarioId: user.id,
            sucursalId,
          },
        },
        select: { id: true },
      });

      if (!assigned) {
        throw new ForbiddenException({
          code: 'BRANCH_FORBIDDEN',
          message: 'No tienes permiso para operar en esta sucursal',
        });
      }
    }

    request.branchId = sucursalId;
    this.tenantContext.setSucursalId(sucursalId);

    return true;
  }
}
