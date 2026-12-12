import { Prisma, PrismaClient } from '@prisma/client';
import { TenantContextService } from '../common/tenant/tenant-context.service';

export const TENANT_SCOPED_MODELS = new Set<string>([
  'EmpresaModulo',
  'ConfiguracionEmpresa',
  'Sucursal',
  'Usuario',
  'UsuarioSucursal',
  'Categoria',
  'Producto',
  'Variante',
  'Inventario',
  'MovimientoInventario',
  'Cliente',
  'CajaTurno',
  'MovimientoCaja',
  'Venta',
  'Proveedor',
  'Compra',
]);

function withEmpresaWhere(
  where: Record<string, unknown> | undefined,
  empresaId: string,
): Record<string, unknown> {
  return { ...(where ?? {}), empresaId };
}

function stripEmpresaFromUpdateData(
  data: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!data || typeof data !== 'object') return data;
  if (!('empresaId' in data) && !('empresa' in data)) return data;
  const copy = { ...data };
  delete copy.empresaId;
  delete copy.empresa;
  return copy;
}

export function createTenantExtendedClient(
  client: PrismaClient,
  tenantContext: TenantContextService,
) {
  return client.$extends(
    Prisma.defineExtension({
      name: 'multi-tenant-scoping',
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }) {
            const store = tenantContext.getStore();
            if (
              !model ||
              !TENANT_SCOPED_MODELS.has(model) ||
              !store ||
              store.bypassTenant ||
              !store.empresaId
            ) {
              return query(args);
            }

            const empresaId = store.empresaId;
            const mutableArgs = (args ?? {}) as Record<string, unknown>;

            switch (operation) {
              case 'findMany':
              case 'findFirst':
              case 'findFirstOrThrow':
              case 'findUnique':
              case 'findUniqueOrThrow':
              case 'count':
              case 'aggregate':
              case 'groupBy':
              case 'delete':
              case 'deleteMany': {
                mutableArgs.where = withEmpresaWhere(
                  mutableArgs.where as Record<string, unknown> | undefined,
                  empresaId,
                );
                return query(mutableArgs);
              }

              case 'update':
              case 'updateMany': {
                mutableArgs.where = withEmpresaWhere(
                  mutableArgs.where as Record<string, unknown> | undefined,
                  empresaId,
                );
                mutableArgs.data = stripEmpresaFromUpdateData(
                  mutableArgs.data as Record<string, unknown> | undefined,
                );
                return query(mutableArgs);
              }

              case 'create': {
                const data = (mutableArgs.data ?? {}) as Record<
                  string,
                  unknown
                >;
                mutableArgs.data = { ...data, empresaId };
                return query(mutableArgs);
              }

              case 'createMany':
              case 'createManyAndReturn': {
                const data = mutableArgs.data;
                if (Array.isArray(data)) {
                  mutableArgs.data = data.map((item) => ({
                    ...(item as Record<string, unknown>),
                    empresaId,
                  }));
                } else if (data && typeof data === 'object') {
                  mutableArgs.data = {
                    ...(data as Record<string, unknown>),
                    empresaId,
                  };
                }
                return query(mutableArgs);
              }

              case 'upsert': {
                mutableArgs.where = withEmpresaWhere(
                  mutableArgs.where as Record<string, unknown> | undefined,
                  empresaId,
                );
                mutableArgs.create = {
                  ...((mutableArgs.create ?? {}) as Record<string, unknown>),
                  empresaId,
                };
                mutableArgs.update = stripEmpresaFromUpdateData(
                  mutableArgs.update as Record<string, unknown> | undefined,
                );
                return query(mutableArgs);
              }

              default:
                return query(args);
            }
          },
        },
      },
    }),
  );
}
