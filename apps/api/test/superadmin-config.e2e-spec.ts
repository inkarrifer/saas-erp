import { Controller, Get, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CodigoModulo, EstadoEmpresa, RolUsuario } from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { RequireModule } from '../src/common/decorators/require-module.decorator';
import { PrismaService } from '../src/prisma/prisma.service';

@Controller('test-modules-live')
class TestModulesLiveController {
  @Get('pos-check')
  @RequireModule(CodigoModulo.POS_CORE)
  posCheck() {
    return { ok: true };
  }
}

describe('SuperAdmin, Modules & ConfiguracionEmpresa (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let superAdminId: string;
  let createdPlanId: string | undefined;
  let createdEmpresaId: string | undefined;
  let secondEmpresaId: string | undefined;

  const emailSuper = `super.sa.${suffix}@test.local`;
  const emailAdminNew = `admin.new.${suffix}@test.local`;
  const emailAdminOther = `admin.other.${suffix}@test.local`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestModulesLiveController],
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

    const sup = await prisma.unscoped.usuario.create({
      data: {
        nombre: 'SuperAdmin SA',
        email: emailSuper,
        passwordHash: hash,
        rol: RolUsuario.SUPER_ADMIN,
      },
    });
    superAdminId = sup.id;

    const otherEmp = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Other Emp ${suffix}`,
        slug: `other-emp-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        configuracion: {
          create: {
            nombreComercial: 'Other Store',
            colorPrimario: '#0f766e',
          },
        },
        usuarios: {
          create: {
            nombre: 'Admin Other',
            email: emailAdminOther,
            passwordHash: hash,
            rol: RolUsuario.ADMIN,
          },
        },
      },
    });
    secondEmpresaId = otherEmp.id;
  });

  afterAll(async () => {
    if (prisma) {
      if (createdEmpresaId) {
        await prisma.unscoped.empresa.deleteMany({
          where: { id: createdEmpresaId },
        });
      }
      if (secondEmpresaId) {
        await prisma.unscoped.empresa.deleteMany({
          where: { id: secondEmpresaId },
        });
      }
      if (createdPlanId) {
        await prisma.unscoped.plan.deleteMany({
          where: { id: createdPlanId },
        });
      }
      if (superAdminId) {
        await prisma.unscoped.usuario.deleteMany({
          where: { id: superAdminId },
        });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('creates plan and tenant, toggles modules dynamically, and isolates ConfiguracionEmpresa', async () => {
    const superLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailSuper, password: passwordPlain })
      .expect(200);
    const superToken = superLogin.body.tokens.accessToken as string;

    // 1. Crear Plan
    const planRes = await request(app.getHttpServer())
      .post('/api/v1/superadmin/plans')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        codigo: `PLAN_${suffix.toUpperCase()}`,
        nombre: `Plan Test ${suffix}`,
        precioMensual: 79.5,
        maxSucursales: 3,
        maxUsuarios: 10,
        modulosBase: [CodigoModulo.POS_CORE, CodigoModulo.CAJA_TURNOS],
      })
      .expect(201);
    createdPlanId = planRes.body.id as string;
    expect(planRes.body.precioMensual).toBe('79.5');

    // 2. Crear Empresa desde SuperAdmin
    const empRes = await request(app.getHttpServer())
      .post('/api/v1/superadmin/empresas')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        nombre: `Tenant Nuevo ${suffix}`,
        slug: `tenant-nuevo-${suffix}`,
        ruc: '20609998881',
        estado: EstadoEmpresa.ACTIVA,
        planId: createdPlanId,
        adminNombre: 'Admin Nuevo',
        adminEmail: emailAdminNew,
        adminPassword: passwordPlain,
      })
      .expect(201);
    createdEmpresaId = empRes.body.id as string;

    // 3. Login del nuevo ADMIN y verificar módulo activo
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminNew, password: passwordPlain })
      .expect(200);
    const adminToken = adminLogin.body.tokens.accessToken as string;

    // ADMIN no puede entrar a /superadmin
    const forbiddenSuper = await request(app.getHttpServer())
      .get('/api/v1/superadmin/empresas')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
    expect(forbiddenSuper.body.code).toBe('SUPER_ADMIN_REQUIRED');

    await request(app.getHttpServer())
      .get('/api/v1/test-modules-live/pos-check')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // 4. SuperAdmin desactiva POS_CORE -> ModuleGuard bloquea inmediatamente
    await request(app.getHttpServer())
      .put(`/api/v1/superadmin/empresas/${createdEmpresaId}/modulos`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        modulos: [{ modulo: CodigoModulo.POS_CORE, activo: false }],
      })
      .expect(200);

    const disabledRes = await request(app.getHttpServer())
      .get('/api/v1/test-modules-live/pos-check')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
    expect(disabledRes.body.code).toBe('MODULE_DISABLED');

    // Reactivar POS_CORE -> vuelve a responder 200
    await request(app.getHttpServer())
      .put(`/api/v1/superadmin/empresas/${createdEmpresaId}/modulos`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        modulos: [{ modulo: CodigoModulo.POS_CORE, activo: true }],
      })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/test-modules-live/pos-check')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // 5. ADMIN actualiza su ConfiguracionEmpresa sin afectar a Other Emp
    const updatedCfg = await request(app.getHttpServer())
      .patch('/api/v1/configuracion')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        razonSocial: `Tenant Nuevo ${suffix} S.A.C.`,
        nombreComercial: 'Mi Bodega Pro',
        ruc: '20609998881',
        direccionFiscal: 'Av. Demo 456',
        telefono: '987654321',
        mensajePieTicket: 'Vuelva pronto!',
        colorPrimario: '#059669',
        monedaSimbolo: 'S/',
        igvPorcentaje: 18,
        limiteDescuentoCajero: 25,
        requiereAutorizacionDescuento: true,
        permitirStockNegativo: false,
        permitirVentaRapidaComodin: true,
        metodosPagoActivos: ['EFECTIVO', 'YAPE'],
      })
      .expect(200);

    expect(updatedCfg.body.colorPrimario).toBe('#059669');
    expect(updatedCfg.body.limiteDescuentoCajero).toBe('25');

    // Validar color inválido rechazado por ZodValidationPipe
    const badCfg = await request(app.getHttpServer())
      .patch('/api/v1/configuracion')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nombreComercial: 'Mi Bodega Pro',
        mensajePieTicket: 'Ok',
        colorPrimario: 'not-a-hex',
        monedaSimbolo: 'S/',
        igvPorcentaje: 18,
        limiteDescuentoCajero: 25,
        requiereAutorizacionDescuento: false,
        permitirStockNegativo: false,
        permitirVentaRapidaComodin: true,
        metodosPagoActivos: ['EFECTIVO'],
      })
      .expect(400);
    expect(badCfg.body.code).toBe('VALIDATION_ERROR');

    // Verificar que Other Emp mantiene su propio color (#0f766e)
    const otherLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminOther, password: passwordPlain })
      .expect(200);
    const otherCfg = await request(app.getHttpServer())
      .get('/api/v1/configuracion')
      .set('Authorization', `Bearer ${otherLogin.body.tokens.accessToken}`)
      .expect(200);
    expect(otherCfg.body.colorPrimario).toBe('#0f766e');
  });
});
