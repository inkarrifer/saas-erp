import {
  type AuthConfiguracionDto,
  type AuthEmpresaDto,
  type AuthLoginResponse,
  type AuthMeResponse,
  type AuthSucursalDto,
  type AuthUserDto,
  CodigoModulo,
  RolUsuario,
} from '@saas-erp/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  sucursalActivaId: string | null;

  user: AuthUserDto | null;
  empresa: AuthEmpresaDto | null;
  configuracion: AuthConfiguracionDto | null;
  modulosActivos: CodigoModulo[];
  sucursalesPermitidas: AuthSucursalDto[];
  isBootstrapping: boolean;

  setLoginSession: (data: AuthLoginResponse) => void;
  setSessionProfile: (data: AuthMeResponse) => void;
  setSucursalActivaId: (sucursalId: string | null) => void;
  setBootstrapping: (value: boolean) => void;
  clearSession: () => void;
}

function resolveDefaultBranchId(
  sucursales: AuthSucursalDto[],
  currentId: string | null,
): string | null {
  if (sucursales.length === 0) return null;
  if (currentId && sucursales.some((s) => s.id === currentId)) {
    return currentId;
  }
  const preferred =
    sucursales.find((s) => s.esPredeterminada) ??
    sucursales.find((s) => s.esMatriz) ??
    sucursales[0];
  return preferred?.id ?? null;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      sucursalActivaId: null,

      user: null,
      empresa: null,
      configuracion: null,
      modulosActivos: [],
      sucursalesPermitidas: [],
      isBootstrapping: true,

      setLoginSession: (data) => {
        const sucursalActivaId = resolveDefaultBranchId(
          data.sucursalesPermitidas,
          get().sucursalActivaId,
        );
        set({
          accessToken: data.tokens.accessToken,
          refreshToken: data.tokens.refreshToken,
          user: data.user,
          empresa: data.empresa,
          configuracion: data.configuracion,
          modulosActivos: data.modulosActivos,
          sucursalesPermitidas: data.sucursalesPermitidas,
          sucursalActivaId,
          isBootstrapping: false,
        });
      },

      setSessionProfile: (data) => {
        const sucursalActivaId = resolveDefaultBranchId(
          data.sucursalesPermitidas,
          get().sucursalActivaId,
        );
        set({
          user: data.user,
          empresa: data.empresa,
          configuracion: data.configuracion,
          modulosActivos: data.modulosActivos,
          sucursalesPermitidas: data.sucursalesPermitidas,
          sucursalActivaId,
          isBootstrapping: false,
        });
      },

      setSucursalActivaId: (sucursalId) => {
        const allowed = get().sucursalesPermitidas;
        if (sucursalId && !allowed.some((s) => s.id === sucursalId)) return;
        set({ sucursalActivaId: sucursalId });
      },

      setBootstrapping: (value) => set({ isBootstrapping: value }),

      clearSession: () =>
        set({
          accessToken: null,
          refreshToken: null,
          sucursalActivaId: null,
          user: null,
          empresa: null,
          configuracion: null,
          modulosActivos: [],
          sucursalesPermitidas: [],
          isBootstrapping: false,
        }),
    }),
    {
      name: 'saas-erp-auth',
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        sucursalActivaId: state.sucursalActivaId,
        user: state.user,
        empresa: state.empresa,
        configuracion: state.configuracion,
        modulosActivos: state.modulosActivos,
        sucursalesPermitidas: state.sucursalesPermitidas,
      }),
    },
  ),
);

export function hasRole(user: AuthUserDto | null, roles?: RolUsuario[]): boolean {
  if (!roles || roles.length === 0) return true;
  if (!user) return false;
  return roles.includes(user.rol);
}

export function hasPermission(
  user: AuthUserDto | null,
  permissions?: string[],
): boolean {
  if (!permissions || permissions.length === 0) return true;
  if (!user) return false;
  const set = new Set(user.permisosEfectivos);
  return permissions.every((p) => set.has(p));
}

export function hasModule(
  user: AuthUserDto | null,
  modulosActivos: CodigoModulo[],
  required?: CodigoModulo[],
): boolean {
  if (!required || required.length === 0) return true;
  if (!user) return false;
  if (user.rol === RolUsuario.SUPER_ADMIN) return true;
  const active = new Set(modulosActivos);
  return required.every((m) => active.has(m));
}
