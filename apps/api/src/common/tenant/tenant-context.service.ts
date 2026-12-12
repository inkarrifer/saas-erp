import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { RolUsuario } from '@saas-erp/shared';

export interface TenantStore {
  requestId: string;
  usuarioId?: string;
  empresaId?: string | null;
  rol?: RolUsuario;
  sucursalId?: string;
  permisosEfectivos?: Set<string>;
  bypassTenant?: boolean;
}

@Injectable()
export class TenantContextService {
  private readonly als = new AsyncLocalStorage<TenantStore>();

  run<T>(store: TenantStore, fn: () => T): T {
    return this.als.run(store, fn);
  }

  getStore(): TenantStore | undefined {
    return this.als.getStore();
  }

  getRequestId(): string | undefined {
    return this.als.getStore()?.requestId;
  }

  getEmpresaId(): string | undefined {
    return this.als.getStore()?.empresaId ?? undefined;
  }

  getUsuarioId(): string | undefined {
    return this.als.getStore()?.usuarioId;
  }

  getSucursalId(): string | undefined {
    return this.als.getStore()?.sucursalId;
  }

  setAuth(auth: {
    usuarioId: string;
    empresaId: string | null;
    rol: RolUsuario;
    permisosEfectivos: Set<string>;
  }): void {
    const store = this.als.getStore();
    if (!store) return;
    store.usuarioId = auth.usuarioId;
    store.empresaId = auth.empresaId;
    store.rol = auth.rol;
    store.permisosEfectivos = auth.permisosEfectivos;
  }

  setSucursalId(sucursalId: string): void {
    const store = this.als.getStore();
    if (!store) return;
    store.sucursalId = sucursalId;
  }

  async runBypassingTenant<T>(fn: () => Promise<T>): Promise<T> {
    const current = this.als.getStore();
    const nextStore: TenantStore = {
      ...(current ?? { requestId: 'system' }),
      bypassTenant: true,
    };
    return this.als.run(nextStore, fn);
  }

  async runAsTenant<T>(empresaId: string, fn: () => Promise<T>): Promise<T> {
    const current = this.als.getStore();
    const nextStore: TenantStore = {
      ...(current ?? { requestId: 'system' }),
      empresaId,
      bypassTenant: false,
    };
    return this.als.run(nextStore, fn);
  }
}
