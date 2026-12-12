import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CodigoModulo, RolUsuario } from '@saas-erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { REQUIRED_MODULES_KEY } from '../decorators/require-module.decorator';

@Injectable()
export class ModuleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredModules = this.reflector.getAllAndOverride<CodigoModulo[]>(
      REQUIRED_MODULES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredModules || requiredModules.length === 0) return true;

    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Contexto de usuario no disponible',
      });
    }

    if (user.rol === RolUsuario.SUPER_ADMIN) {
      return true;
    }

    if (!user.empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'El usuario no pertenece a ninguna empresa',
      });
    }

    const activeModules = await this.prisma.unscoped.empresaModulo.findMany({
      where: {
        empresaId: user.empresaId,
        modulo: { in: requiredModules as unknown as never[] },
        activo: true,
      },
      select: { modulo: true },
    });

    const activeSet = new Set(activeModules.map((m) => m.modulo as string));
    const missing = requiredModules.filter((m) => !activeSet.has(m));

    if (missing.length > 0) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: `Módulo no activado para esta empresa: ${missing.join(', ')}`,
        details: { missingModules: missing },
      });
    }

    return true;
  }
}
