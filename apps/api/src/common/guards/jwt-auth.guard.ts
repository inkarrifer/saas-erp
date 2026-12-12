import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  EstadoEmpresa,
  RolUsuario,
  resolveUserPermissions,
} from '@saas-erp/shared';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { TenantContextService } from '../tenant/tenant-context.service';

export interface JwtAccessPayload {
  sub: string;
  email: string;
  rol: RolUsuario;
  empresaId: string | null;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();

    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'TOKEN_MISSING',
        message: 'Token de autenticación requerido',
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException({
        code: 'TOKEN_MISSING',
        message: 'Token de autenticación vacío',
      });
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        code: 'TOKEN_INVALID',
        message: 'Token de acceso inválido o expirado',
      });
    }

    const dbUser = await this.prisma.unscoped.usuario.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        rol: true,
        empresaId: true,
        activo: true,
        permisosExtra: true,
        permisosDenegados: true,
        empresa: {
          select: {
            estado: true,
          },
        },
      },
    });

    if (!dbUser || !dbUser.activo) {
      throw new UnauthorizedException({
        code: 'USER_INACTIVE',
        message: 'Usuario inactivo o no encontrado',
      });
    }

    if (
      dbUser.empresaId &&
      dbUser.empresa &&
      (dbUser.empresa.estado === EstadoEmpresa.SUSPENDIDA ||
        dbUser.empresa.estado === EstadoEmpresa.CANCELADA)
    ) {
      throw new ForbiddenException({
        code: 'TENANT_SUSPENDED',
        message: 'La cuenta de la empresa se encuentra suspendida o cancelada',
      });
    }

    const rol = dbUser.rol as unknown as RolUsuario;
    const permisosEfectivos = resolveUserPermissions(
      rol,
      dbUser.permisosExtra,
      dbUser.permisosDenegados,
    );

    const authenticatedUser: AuthenticatedUser = {
      id: dbUser.id,
      email: dbUser.email,
      rol,
      empresaId: dbUser.empresaId,
      permisosEfectivos,
    };

    request.user = authenticatedUser;
    this.tenantContext.setAuth({
      usuarioId: authenticatedUser.id,
      empresaId: authenticatedUser.empresaId,
      rol: authenticatedUser.rol,
      permisosEfectivos,
    });

    return true;
  }
}
