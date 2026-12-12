import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { CajaModule } from './caja/caja.module';
import { CatalogoModule } from './catalogo/catalogo.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { BranchGuard } from './common/guards/branch.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ModuleGuard } from './common/guards/module.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { SuperAdminGuard } from './common/guards/super-admin.guard';
import { TenantContextMiddleware } from './common/tenant/tenant-context.middleware';
import { TenantContextModule } from './common/tenant/tenant-context.module';
import { ClientesModule } from './clientes/clientes.module';
import { validateEnv } from './config/env.validation';
import { ConfiguracionModule } from './configuracion/configuracion.module';
import { HealthModule } from './health/health.module';
import { InventarioModule } from './inventario/inventario.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReportesModule } from './reportes/reportes.module';
import { StorageModule } from './storage/storage.module';
import { SucursalesModule } from './sucursales/sucursales.module';
import { SuperAdminModule } from './superadmin/superadmin.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { VentasModule } from './ventas/ventas.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    TenantContextModule,
    PrismaModule,
    StorageModule,
    AuthModule,
    HealthModule,
    SuperAdminModule,
    ConfiguracionModule,
    SucursalesModule,
    UsuariosModule,
    ClientesModule,
    CatalogoModule,
    InventarioModule,
    CajaModule,
    VentasModule,
    ReportesModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SuperAdminGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ModuleGuard,
    },
    {
      provide: APP_GUARD,
      useClass: BranchGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantContextMiddleware).forRoutes('*');
  }
}
