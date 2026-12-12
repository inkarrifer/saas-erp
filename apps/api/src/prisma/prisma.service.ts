import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { createTenantExtendedClient } from './prisma-tenant.extension';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly rawClient: PrismaClient;
  private readonly extendedClient: ReturnType<typeof createTenantExtendedClient>;

  constructor(tenantContext: TenantContextService) {
    super();
    this.rawClient = this;
    this.extendedClient = createTenantExtendedClient(this.rawClient, tenantContext);

    return new Proxy(this, {
      get: (target, prop, receiver) => {
        if (
          prop === 'onModuleInit' ||
          prop === 'onModuleDestroy' ||
          prop === 'unscoped'
        ) {
          return Reflect.get(target, prop, receiver);
        }
        if (prop in target.extendedClient) {
          const val = Reflect.get(target.extendedClient, prop, target.extendedClient);
          return typeof val === 'function' ? val.bind(target.extendedClient) : val;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }

  /**
   * Cliente Prisma sin scoping automático por tenant.
   * Usar exclusivamente en flujos de sistema (Auth, Health, SuperAdmin).
   */
  get unscoped(): PrismaClient {
    return this.rawClient;
  }

  async onModuleInit() {
    await this.rawClient.$connect();
  }

  async onModuleDestroy() {
    await this.rawClient.$disconnect();
  }
}
