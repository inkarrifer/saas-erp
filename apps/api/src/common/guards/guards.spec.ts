import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS, RolUsuario } from '@saas-erp/shared';
import { PermissionsGuard } from './permissions.guard';
import { RolesGuard } from './roles.guard';
import { SuperAdminGuard } from './super-admin.guard';

function createMockContext(user?: {
  rol: RolUsuario;
  permisosEfectivos: Set<string>;
}) {
  const handler = () => {};
  class TestCtrl {}
  return {
    getHandler: () => handler,
    getClass: () => TestCtrl,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as never;
}

describe('Security Guards', () => {
  it('RolesGuard uses getAllAndOverride and rejects mismatched role', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false) // isPublic
        .mockReturnValueOnce([RolUsuario.ADMIN]),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const ctx = createMockContext({
      rol: RolUsuario.CAJERO,
      permisosEfectivos: new Set(),
    });

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    expect(reflector.getAllAndOverride).toHaveBeenCalledTimes(2);
  });

  it('PermissionsGuard checks required permissions from effective set', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false) // isPublic
        .mockReturnValueOnce([PERMISSIONS.POS_ANULAR_VENTA]),
    } as unknown as Reflector;

    const guard = new PermissionsGuard(reflector);

    expect(() =>
      guard.canActivate(
        createMockContext({
          rol: RolUsuario.CAJERO,
          permisosEfectivos: new Set([PERMISSIONS.POS_VENDER]),
        }),
      ),
    ).toThrow(ForbiddenException);

    const reflector2 = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce([PERMISSIONS.POS_ANULAR_VENTA]),
    } as unknown as Reflector;
    const guard2 = new PermissionsGuard(reflector2);
    expect(
      guard2.canActivate(
        createMockContext({
          rol: RolUsuario.SUPERVISOR,
          permisosEfectivos: new Set([PERMISSIONS.POS_ANULAR_VENTA]),
        }),
      ),
    ).toBe(true);
  });

  it('SuperAdminGuard blocks non-SUPER_ADMIN users', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false) // isPublic
        .mockReturnValueOnce(true), // superAdminOnly
    } as unknown as Reflector;

    const guard = new SuperAdminGuard(reflector);
    expect(() =>
      guard.canActivate(
        createMockContext({
          rol: RolUsuario.ADMIN,
          permisosEfectivos: new Set(),
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
