import { RolUsuario } from '../enums';

export const PERMISSIONS = {
  // POS
  POS_VENDER: 'pos:vender',
  POS_DESCUENTO_EXTRA: 'pos:descuento_extra',
  POS_VENTA_COMODIN: 'pos:venta_comodin',
  POS_ANULAR_VENTA: 'pos:anular_venta',

  // Caja
  CAJA_ABRIR: 'caja:abrir',
  CAJA_MOVIMIENTO: 'caja:movimiento',
  CAJA_CERRAR: 'caja:cerrar',
  CAJA_VER_HISTORIAL: 'caja:ver_historial',

  // Catálogo e Inventario
  CATALOGO_VER: 'catalogo:ver',
  CATALOGO_GESTIONAR: 'catalogo:gestionar',
  INVENTARIO_VER: 'inventario:ver',
  INVENTARIO_AJUSTAR: 'inventario:ajustar',
  INVENTARIO_TRANSFERIR: 'inventario:transferir',

  // Clientes
  CLIENTES_VER: 'clientes:ver',
  CLIENTES_GESTIONAR: 'clientes:gestionar',

  // Reportes
  REPORTES_VER: 'reportes:ver',

  // Administración del Tenant
  ADMIN_CONFIGURACION: 'admin:configuracion',
  ADMIN_SUCURSALES: 'admin:sucursales',
  ADMIN_USUARIOS: 'admin:usuarios',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_TENANT_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<RolUsuario, Permission[]> = {
  [RolUsuario.SUPER_ADMIN]: ALL_TENANT_PERMISSIONS,
  [RolUsuario.ADMIN]: ALL_TENANT_PERMISSIONS,
  [RolUsuario.SUPERVISOR]: [
    PERMISSIONS.POS_VENDER,
    PERMISSIONS.POS_DESCUENTO_EXTRA,
    PERMISSIONS.POS_VENTA_COMODIN,
    PERMISSIONS.POS_ANULAR_VENTA,
    PERMISSIONS.CAJA_ABRIR,
    PERMISSIONS.CAJA_MOVIMIENTO,
    PERMISSIONS.CAJA_CERRAR,
    PERMISSIONS.CAJA_VER_HISTORIAL,
    PERMISSIONS.CATALOGO_VER,
    PERMISSIONS.CATALOGO_GESTIONAR,
    PERMISSIONS.INVENTARIO_VER,
    PERMISSIONS.INVENTARIO_AJUSTAR,
    PERMISSIONS.INVENTARIO_TRANSFERIR,
    PERMISSIONS.CLIENTES_VER,
    PERMISSIONS.CLIENTES_GESTIONAR,
    PERMISSIONS.REPORTES_VER,
  ],
  [RolUsuario.CAJERO]: [
    PERMISSIONS.POS_VENDER,
    PERMISSIONS.POS_VENTA_COMODIN,
    PERMISSIONS.CAJA_ABRIR,
    PERMISSIONS.CAJA_MOVIMIENTO,
    PERMISSIONS.CAJA_CERRAR,
    PERMISSIONS.CATALOGO_VER,
    PERMISSIONS.INVENTARIO_VER,
    PERMISSIONS.CLIENTES_VER,
    PERMISSIONS.CLIENTES_GESTIONAR,
  ],
  [RolUsuario.ALMACENERO]: [
    PERMISSIONS.CATALOGO_VER,
    PERMISSIONS.CATALOGO_GESTIONAR,
    PERMISSIONS.INVENTARIO_VER,
    PERMISSIONS.INVENTARIO_AJUSTAR,
    PERMISSIONS.INVENTARIO_TRANSFERIR,
  ],
};

/**
 * Resuelve los permisos efectivos de un usuario combinando los permisos base de su rol
 * con overrides puntuales (`permisosExtra` y `permisosDenegados`).
 */
export function resolveUserPermissions(
  rol: RolUsuario,
  permisosExtra: string[] = [],
  permisosDenegados: string[] = [],
): Set<string> {
  const effective = new Set<string>(ROLE_PERMISSIONS[rol] ?? []);
  for (const perm of permisosExtra) {
    effective.add(perm);
  }
  for (const denied of permisosDenegados) {
    effective.delete(denied);
  }
  return effective;
}
