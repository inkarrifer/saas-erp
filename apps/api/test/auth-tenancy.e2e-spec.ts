import {
  Controller,
  Get,
  INestApplication,
  Param,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CodigoModulo,
  EstadoEmpresa,
  EstadoGeneral,
  PERMISSIONS,
  RolUsuario,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { RequirePermissions } from '../src/common/decorators/permissions.decorator';
import { RequireBranch } from '../src/common/decorators/require-branch.decorator';
import { RequireModule } from '../src/common/decorators/require-module.decorator';
import { Roles } from '../src/common/decorators/roles.decorator';
import { SuperAdminOnly } from '../src/common/decorators/super-admin.decorator';
import { TenantContextService } from '../src/common/tenant/tenant-context.service';
import { PrismaService } from '../src/prisma/prisma.service';

@Controller('test-security')
class TestSecurityController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get('pos-module')
  @RequireModule(CodigoModulo.POS_CORE)
  posModule() {
    return { ok: true };
  }

  @Get('branch-op')
  @RequireBranch()
  @Roles(RolUsuario.CAJERO, RolUsuario.ADMIN)
  branchOp() {
    return { ok: true, sucursalId: this.tenantContext.getSucursalId() };
  }

  @Get('void-sale')
  @RequirePermissions(PERMISSIONS.POS_ANULAR_VENTA)
  voidSale() {
    return { ok: true };
  }

  @Get('platform-only')
  @SuperAdminOnly()
  platformOnly() {
    return { ok: true };
  }

  @Get('categories')
  async listCategories() {
    return this.prisma.categoria.findMany({
      orderBy: { nombre: 'asc' },
      select: { id: true, nombre: true, empresaId: true },
    });
  }

  @Get('categories/:id')
  async findCategory(@Param('id') id: string) {
    const found = await this.prisma.categoria.findUnique({
      where: { id },
      select: { id: true, nombre: true, empresaId: true },
    });
    return { found };
  }
}

describe('Auth, Refresh Rotation & Multi-Tenant Guards (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let empresaAId: string;
  let empresaBId: string;
  let empresaCId: string;
  let sucA1Id: string;
  let sucA2Id: string;
  let sucB1Id: string;
  let catAId: string;
  let catBId: string;
  let superAdminId: string;

  const emailAdminA = `admin.a.${suffix}@test.local`;
  const emailCajeroA = `cajero.a.${suffix}@test.local`;
  const emailAdminB = `admin.b.${suffix}@test.local`;
  const emailAdminC = `admin.c.${suffix}@test.local`;
  const emailSuper = `super.${suffix}@test.local`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestSecurityController],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    const hash = await bcrypt.hash(passwordPlain, 10);

    const empA = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Test Empresa A ${suffix}`,
        slug: `test-emp-a-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        modulos: {
          create: [{ modulo: CodigoModulo.POS_CORE, activo: true }],
        },
      },
    });
    empresaAId = empA.id;

    const empB = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Test Empresa B ${suffix}`,
        slug: `test-emp-b-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        modulos: {
          create: [{ modulo: CodigoModulo.POS_CORE, activo: false }],
        },
      },
    });
    empresaBId = empB.id;

    const empC = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Test Empresa C ${suffix}`,
        slug: `test-emp-c-${suffix}`,
        estado: EstadoEmpresa.SUSPENDIDA,
      },
    });
    empresaCId = empC.id;

    const sA1 = await prisma.unscoped.sucursal.create({
      data: {
        empresaId: empresaAId,
        nombre: 'Sucursal A1',
        esMatriz: true,
        estado: EstadoGeneral.ACTIVO,
      },
    });
    sucA1Id = sA1.id;

    const sA2 = await prisma.unscoped.sucursal.create({
      data: {
        empresaId: empresaAId,
        nombre: 'Sucursal A2',
        esMatriz: false,
        estado: EstadoGeneral.ACTIVO,
      },
    });
    sucA2Id = sA2.id;

    const sB1 = await prisma.unscoped.sucursal.create({
      data: {
        empresaId: empresaBId,
        nombre: 'Sucursal B1',
        esMatriz: true,
        estado: EstadoGeneral.ACTIVO,
      },
    });
    sucB1Id = sB1.id;

    const catA = await prisma.unscoped.categoria.create({
      data: { empresaId: empresaAId, nombre: `Cat A ${suffix}` },
    });
    catAId = catA.id;

    const catB = await prisma.unscoped.categoria.create({
      data: { empresaId: empresaBId, nombre: `Cat B ${suffix}` },
    });
    catBId = catB.id;

    await prisma.unscoped.usuario.create({
      data: {
        empresaId: empresaAId,
        nombre: 'Admin A',
        email: emailAdminA,
        passwordHash: hash,
        rol: RolUsuario.ADMIN,
      },
    });

    const cajeroA = await prisma.unscoped.usuario.create({
      data: {
        empresaId: empresaAId,
        nombre: 'Cajero A',
        email: emailCajeroA,
        passwordHash: hash,
        rol: RolUsuario.CAJERO,
      },
    });

    await prisma.unscoped.usuarioSucursal.create({
      data: {
        empresaId: empresaAId,
        usuarioId: cajeroA.id,
        sucursalId: sucA1Id,
        esPredeterminada: true,
      },
    });

    await prisma.unscoped.usuario.create({
      data: {
        empresaId: empresaBId,
        nombre: 'Admin B',
        email: emailAdminB,
        passwordHash: hash,
        rol: RolUsuario.ADMIN,
      },
    });

    await prisma.unscoped.usuario.create({
      data: {
        empresaId: empresaCId,
        nombre: 'Admin C',
        email: emailAdminC,
        passwordHash: hash,
        rol: RolUsuario.ADMIN,
      },
    });

    const sup = await prisma.unscoped.usuario.create({
      data: {
        nombre: 'Super Test',
        email: emailSuper,
        passwordHash: hash,
        rol: RolUsuario.SUPER_ADMIN,
      },
    });
    superAdminId = sup.id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.unscoped.usuario.deleteMany({
        where: { id: superAdminId },
      });
      await prisma.unscoped.empresa.deleteMany({
        where: { id: { in: [empresaAId, empresaBId, empresaCId] } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated access to /auth/me and allows public /health', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .expect(401);
    expect(meRes.body.code).toBe('TOKEN_MISSING');
  });

  it('rejects invalid credentials and suspended tenants on login', async () => {
    const badRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminA, password: 'WrongPassword!' })
      .expect(401);
    expect(badRes.body.code).toBe('INVALID_CREDENTIALS');

    const suspRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminC, password: passwordPlain })
      .expect(403);
    expect(suspRes.body.code).toBe('TENANT_SUSPENDED');
  });

  it('rotates refresh tokens and revokes token family on reuse detection', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailCajeroA, password: passwordPlain })
      .expect(200);

    const token1 = loginRes.body.tokens.refreshToken as string;
    expect(loginRes.body.sucursalesPermitidas).toHaveLength(1);
    expect(loginRes.body.sucursalesPermitidas[0].id).toBe(sucA1Id);

    // Rotar token1 -> token2
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: token1 })
      .expect(200);

    const token2 = refreshRes.body.tokens.refreshToken as string;
    expect(token2).not.toBe(token1);

    // Reutilizar token1 (ya rotado) -> dispara REFRESH_TOKEN_REUSED y revoca token2
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: token1 })
      .expect(401);
    expect(reuseRes.body.code).toBe('REFRESH_TOKEN_REUSED');

    // token2 también quedó revocado por seguridad
    const revokedFamilyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: token2 })
      .expect(401);
    expect(revokedFamilyRes.body.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('enforces multi-tenant isolation via Prisma Client Extension', async () => {
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminA, password: passwordPlain })
      .expect(200);
    const accessA = loginA.body.tokens.accessToken as string;

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/test-security/categories')
      .set('Authorization', `Bearer ${accessA}`)
      .expect(200);

    const ids = (listRes.body as Array<{ id: string }>).map((c) => c.id);
    expect(ids).toContain(catAId);
    expect(ids).not.toContain(catBId);

    const crossFind = await request(app.getHttpServer())
      .get(`/api/v1/test-security/categories/${catBId}`)
      .set('Authorization', `Bearer ${accessA}`)
      .expect(200);

    expect(crossFind.body.found).toBeNull();
  });

  it('enforces ModuleGuard, BranchGuard, PermissionsGuard, SuperAdminGuard and logout', async () => {
    const loginAdminA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminA, password: passwordPlain })
      .expect(200);
    const accessAdminA = loginAdminA.body.tokens.accessToken as string;

    const loginCajeroA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailCajeroA, password: passwordPlain })
      .expect(200);
    const accessCajeroA = loginCajeroA.body.tokens.accessToken as string;
    const refreshCajeroA = loginCajeroA.body.tokens.refreshToken as string;

    const loginAdminB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminB, password: passwordPlain })
      .expect(200);
    const accessAdminB = loginAdminB.body.tokens.accessToken as string;

    const loginSuper = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailSuper, password: passwordPlain })
      .expect(200);
    const accessSuper = loginSuper.body.tokens.accessToken as string;

    // ModuleGuard: A activo vs B inactivo
    await request(app.getHttpServer())
      .get('/api/v1/test-security/pos-module')
      .set('Authorization', `Bearer ${accessAdminA}`)
      .expect(200);

    const modBRes = await request(app.getHttpServer())
      .get('/api/v1/test-security/pos-module')
      .set('Authorization', `Bearer ${accessAdminB}`)
      .expect(403);
    expect(modBRes.body.code).toBe('MODULE_DISABLED');

    // BranchGuard: falta header, cajero autorizado en A1, denegado en A2 y B1, admin autorizado en A2
    const missingBranch = await request(app.getHttpServer())
      .get('/api/v1/test-security/branch-op')
      .set('Authorization', `Bearer ${accessCajeroA}`)
      .expect(400);
    expect(missingBranch.body.code).toBe('BRANCH_REQUIRED');

    const okBranch = await request(app.getHttpServer())
      .get('/api/v1/test-security/branch-op')
      .set('Authorization', `Bearer ${accessCajeroA}`)
      .set('X-Sucursal-Id', sucA1Id)
      .expect(200);
    expect(okBranch.body.sucursalId).toBe(sucA1Id);

    const deniedA2 = await request(app.getHttpServer())
      .get('/api/v1/test-security/branch-op')
      .set('Authorization', `Bearer ${accessCajeroA}`)
      .set('X-Sucursal-Id', sucA2Id)
      .expect(403);
    expect(deniedA2.body.code).toBe('BRANCH_FORBIDDEN');

    await request(app.getHttpServer())
      .get('/api/v1/test-security/branch-op')
      .set('Authorization', `Bearer ${accessCajeroA}`)
      .set('X-Sucursal-Id', sucB1Id)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/test-security/branch-op')
      .set('Authorization', `Bearer ${accessAdminA}`)
      .set('X-Sucursal-Id', sucA2Id)
      .expect(200);

    // PermissionsGuard
    const permDenied = await request(app.getHttpServer())
      .get('/api/v1/test-security/void-sale')
      .set('Authorization', `Bearer ${accessCajeroA}`)
      .expect(403);
    expect(permDenied.body.code).toBe('PERMISSION_DENIED');

    await request(app.getHttpServer())
      .get('/api/v1/test-security/void-sale')
      .set('Authorization', `Bearer ${accessAdminA}`)
      .expect(200);

    // SuperAdminGuard
    const superDenied = await request(app.getHttpServer())
      .get('/api/v1/test-security/platform-only')
      .set('Authorization', `Bearer ${accessAdminA}`)
      .expect(403);
    expect(superDenied.body.code).toBe('SUPER_ADMIN_REQUIRED');

    await request(app.getHttpServer())
      .get('/api/v1/test-security/platform-only')
      .set('Authorization', `Bearer ${accessSuper}`)
      .expect(200);

    // Logout revoca el refresh token
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessCajeroA}`)
      .send({ refreshToken: refreshCajeroA })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshCajeroA })
      .expect(401);
  });
});
