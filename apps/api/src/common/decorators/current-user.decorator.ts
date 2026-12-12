import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RolUsuario } from '@saas-erp/shared';

export interface AuthenticatedUser {
  id: string;
  email: string;
  rol: RolUsuario;
  empresaId: string | null;
  permisosEfectivos: Set<string>;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    return request.user;
  },
);
