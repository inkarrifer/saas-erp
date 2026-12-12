import { Controller, Get, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CodigoModulo,
  EstadoEmpresa,
  EstadoGeneral,
  RolUsuario,
  TipoDocumentoIdentidad,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { RequireBranch } from '../src/common/decorators/require-branch.decorator';
import { TenantContextService } from '../src/common/tenant/tenant-context.service';
import { PrismaService } from '../src/prisma/prisma.service';

@Controller('test-tenant-core')
class TestTenantCoreController {
  constructor(private readonly tenantContext: TenantContextService) {}

  @Get('ping-branch')
  @RequireBranch()
  pingBranch() {
    return { sucursalId: this.tenantContext.getSucursalId() };
  }
}

describe('Sucursales, Usuarios Multi-Sucursal & Clientes (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let planId: string;
  let empresaAId: string;
  let empresaBId: string;
  let sucA1Id: string;
  let sucB1Id: string;

  const emailAdminA = `admin.tc.a.${suffix}@test.local`;
  const emailAdminB = `admin.tc.b.${suffix}@test.local`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestTenantCoreController],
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

    const plan = await prisma.unscoped.plan.create({
      data: {
        codigo: `TC_PLAN_${suffix.toUpperCase()}`,
        nombre: 'Plan Limite Test',
        precioMensual: '50.00',
        maxSucursales: 3,
        maxUsuarios: 2,
        modulosBase: [CodigoModulo.POS_CORE],
      },
    });
    planId = plan.id;

    const empA = await prisma.unscoped.empresa.create({
      data: {
        nombre: `TC Emp A ${suffix}`,
        slug: `tc-emp-a-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        planId,
        sucursales: {
          create: {
            nombre: 'Matriz A',
            esMatriz: true,
            estado: EstadoGeneral.ACTIVO,
          },
        },
        usuarios: {
          create: {
            nombre: 'Admin TC A',
            email: emailAdminA,
            passwordHash: hash,
            rol: RolUsuario.ADMIN,
          },
        },
      },
      include: { sucursales: true },
    });
    empresaAId = empA.id;
    sucA1Id = empA.sucursales[0].id;

    const empB = await prisma.unscoped.empresa.create({
      data: {
        nombre: `TC Emp B ${suffix}`,
        slug: `tc-emp-b-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        sucursales: {
          create: {
            nombre: 'Matriz B',
            esMatriz: true,
            estado: EstadoGeneral.ACTIVO,
          },
        },
        usuarios: {
          create: {
            nombre: 'Admin TC B',
            email: emailAdminB,
            passwordHash: hash,
            rol: RolUsuario.ADMIN,
          },
        },
      },
      include: { sucursales: true },
    });
    empresaBId = empB.id;
    sucB1Id = empB.sucursales[0].id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.unscoped.empresa.deleteMany({
        where: { id: { in: [empresaAId, empresaBId] } },
      });
      await prisma.unscoped.plan.deleteMany({ where: { id: planId } });
    }
    if (app) {
      await app.close();
    }
  });

  it('enforces plan quotas, cross-tenant branch protection, multi-branch cashier, and Clientes isolation', async () => {
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminA, password: passwordPlain })
      .expect(200);
    const tokenA = loginA.body.tokens.accessToken as string;

    // 1. Crear sucursal 2 y sucursal 3 (maxSucursales = 3)
    const suc2Res = await request(app.getHttpServer())
      .post('/api/v1/sucursales')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ nombre: 'Sucursal 2' })
      .expect(201);
    const sucA2Id = suc2Res.body.id as string;

    const suc3Res = await request(app.getHttpServer())
      .post('/api/v1/sucursales')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ nombre: 'Sucursal 3' })
      .expect(201);
    const sucA3Id = suc3Res.body.id as string;

    // 4ta sucursal supera el límite del plan -> 403 PLAN_LIMIT_REACHED
    const limitSucRes = await request(app.getHttpServer())
      .post('/api/v1/sucursales')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ nombre: 'Sucursal 4' })
      .expect(403);
    expect(limitSucRes.body.code).toBe('PLAN_LIMIT_REACHED');

    // 2. Intentar asignar sucursal de Empresa B al crear usuario -> 400 INVALID_BRANCH_ASSIGNMENT
    const badAssignRes = await request(app.getHttpServer())
      .post('/api/v1/usuarios')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        nombre: 'Cajero Cross',
        email: `cajero.cross.${suffix}@test.local`,
        password: passwordPlain,
        rol: RolUsuario.CAJERO,
        sucursales: [{ sucursalId: sucB1Id, esPredeterminada: true }],
      })
      .expect(400);
    expect(badAssignRes.body.code).toBe('INVALID_BRANCH_ASSIGNMENT');

    // 3. Crear cajero asignado a Matriz A y Sucursal 2 (no Sucursal 3)
    const cajeroEmail = `cajero.multi.${suffix}@test.local`;
    const userRes = await request(app.getHttpServer())
      .post('/api/v1/usuarios')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        nombre: 'Cajero Multi',
        email: cajeroEmail,
        password: passwordPlain,
        rol: RolUsuario.CAJERO,
        sucursales: [
          { sucursalId: sucA1Id, esPredeterminada: true },
          { sucursalId: sucA2Id, esPredeterminada: false },
        ],
      })
      .expect(201);
    const cajeroId = userRes.body.id as string;
    expect(userRes.body.sucursalesAsignadas).toHaveLength(2);

    // 3er usuario supera maxUsuarios = 2 -> 403 PLAN_LIMIT_REACHED
    const limitUsrRes = await request(app.getHttpServer())
      .post('/api/v1/usuarios')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        nombre: 'Extra User',
        email: `extra.${suffix}@test.local`,
        password: passwordPlain,
        rol: RolUsuario.CAJERO,
        sucursales: [],
      })
      .expect(403);
    expect(limitUsrRes.body.code).toBe('PLAN_LIMIT_REACHED');

    // Login del cajero multi-sucursal
    const loginCajero = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: cajeroEmail, password: passwordPlain })
      .expect(200);
    const cajeroToken = loginCajero.body.tokens.accessToken as string;
    const cajeroRefresh = loginCajero.body.tokens.refreshToken as string;

    // Puede operar en sucA1 y sucA2, pero bloqueado en sucA3
    await request(app.getHttpServer())
      .get('/api/v1/test-tenant-core/ping-branch')
      .set('Authorization', `Bearer ${cajeroToken}`)
      .set('X-Sucursal-Id', sucA1Id)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/test-tenant-core/ping-branch')
      .set('Authorization', `Bearer ${cajeroToken}`)
      .set('X-Sucursal-Id', sucA2Id)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/test-tenant-core/ping-branch')
      .set('Authorization', `Bearer ${cajeroToken}`)
      .set('X-Sucursal-Id', sucA3Id)
      .expect(403);

    // 4. Desactivar cajero -> revoca refresh token y bloquea acceso
    await request(app.getHttpServer())
      .delete(`/api/v1/usuarios/${cajeroId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: cajeroRefresh })
      .expect(401);

    // 5. Archivar Sucursal 3 (soft delete)
    const archivedSuc = await request(app.getHttpServer())
      .delete(`/api/v1/sucursales/${sucA3Id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(archivedSuc.body.estado).toBe(EstadoGeneral.INACTIVO);

    // 6. Clientes CRUD + aislamiento multi-tenant
    const createdCli = await request(app.getHttpServer())
      .post('/api/v1/clientes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        tipoDocumento: TipoDocumentoIdentidad.DNI,
        numeroDocumento: '71234567',
        nombres: 'Lucía',
        apellidos: 'Rojas',
        telefono: '988777666',
      })
      .expect(201);
    expect(createdCli.body.numeroDocumento).toBe('71234567');

    // Buscar en Empresa A encuentra 1; en Empresa B encuentra 0
    const searchA = await request(app.getHttpServer())
      .get('/api/v1/clientes?search=71234567')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(searchA.body.items).toHaveLength(1);

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminB, password: passwordPlain })
      .expect(200);
    const searchB = await request(app.getHttpServer())
      .get('/api/v1/clientes?search=71234567')
      .set('Authorization', `Bearer ${loginB.body.tokens.accessToken}`)
      .expect(200);
    expect(searchB.body.items).toHaveLength(0);
  });
});
