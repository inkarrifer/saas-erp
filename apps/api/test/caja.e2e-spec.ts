import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CodigoModulo,
  EstadoCaja,
  EstadoEmpresa,
  EstadoGeneral,
  EstadoVenta,
  MetodoPago,
  RolUsuario,
  TipoMovimientoCaja,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Módulo de Caja (Turnos, Movimientos, Billeteo y Reporte Z) (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let empresaId: string;
  let sucursalId: string;
  let cajeroId: string;

  const emailAdmin = `admin.caja.${suffix}@test.local`;
  const emailCajero = `cajero.caja.${suffix}@test.local`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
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

    const emp = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Caja Emp ${suffix}`,
        slug: `caja-emp-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        modulos: {
          create: {
            modulo: CodigoModulo.CAJA_TURNOS,
            activo: true,
          },
        },
        sucursales: {
          create: {
            nombre: 'Matriz Caja',
            esMatriz: true,
            estado: EstadoGeneral.ACTIVO,
          },
        },
        usuarios: {
          create: [
            {
              nombre: 'Admin Caja',
              email: emailAdmin,
              passwordHash: hash,
              rol: RolUsuario.ADMIN,
            },
            {
              nombre: 'Cajero Caja',
              email: emailCajero,
              passwordHash: hash,
              rol: RolUsuario.CAJERO,
            },
          ],
        },
      },
      include: { sucursales: true, usuarios: true },
    });

    empresaId = emp.id;
    sucursalId = emp.sucursales[0].id;
    cajeroId = emp.usuarios.find((u) => u.rol === RolUsuario.CAJERO)!.id;

    await prisma.unscoped.usuarioSucursal.create({
      data: {
        empresaId,
        usuarioId: cajeroId,
        sucursalId,
        esPredeterminada: true,
      },
    });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.unscoped.venta.deleteMany({ where: { empresaId } });
      await prisma.unscoped.movimientoCaja.deleteMany({ where: { empresaId } });
      await prisma.unscoped.cajaTurno.deleteMany({ where: { empresaId } });
      await prisma.unscoped.empresa.deleteMany({ where: { id: empresaId } });
    }
    if (app) {
      await app.close();
    }
  });

  it('opens shift, registers cash movements, aggregates sales payments, closes with billeteo, and enforces permissions', async () => {
    const loginCajero = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailCajero, password: passwordPlain })
      .expect(200);
    const tokenCajero = loginCajero.body.tokens.accessToken as string;

    const loginAdmin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdmin, password: passwordPlain })
      .expect(200);
    const tokenAdmin = loginAdmin.body.tokens.accessToken as string;

    // 1. Sin turno abierto inicialmente
    const initialActive = await request(app.getHttpServer())
      .get('/api/v1/caja/activa')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    expect(initialActive.body.caja).toBeNull();

    // 2. Cajero abre turno con S/ 100.00
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/caja/abrir')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ montoInicial: '100.00', observaciones: 'Apertura mañana' })
      .expect(201);
    const turnoId = openRes.body.id as string;
    expect(openRes.body.estado).toBe(EstadoCaja.ABIERTA);

    // No puede abrir segundo turno simultáneo
    await request(app.getHttpServer())
      .post('/api/v1/caja/abrir')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ montoInicial: '50.00' })
      .expect(409);

    // 3. Registrar INGRESO (+40.00) y RETIRO (-25.00)
    await request(app.getHttpServer())
      .post(`/api/v1/caja/${turnoId}/movimientos`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        tipo: TipoMovimientoCaja.INGRESO,
        monto: '40.00',
        motivo: 'Sencillo adicional',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/caja/${turnoId}/movimientos`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        tipo: TipoMovimientoCaja.RETIRO,
        monto: '25.00',
        motivo: 'Pago proveedor menor',
      })
      .expect(201);

    // Rechazar retiro mayor al efectivo en gaveta (disponible 115.00)
    await request(app.getHttpServer())
      .post(`/api/v1/caja/${turnoId}/movimientos`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        tipo: TipoMovimientoCaja.RETIRO,
        monto: '500.00',
        motivo: 'Excede caja',
      })
      .expect(409);

    // 4. Registrar 1 venta COMPLETADA con pago mixto (EFECTIVO 70.00 + YAPE 30.00) y 1 ANULADA (no debe sumar)
    await prisma.unscoped.venta.create({
      data: {
        empresaId,
        sucursalId,
        cajaTurnoId: turnoId,
        usuarioId: cajeroId,
        subtotal: '84.75',
        igv: '15.25',
        totalVenta: '100.00',
        estado: EstadoVenta.COMPLETADA,
        pagos: {
          create: [
            { metodoPago: MetodoPago.EFECTIVO, monto: '70.00' },
            { metodoPago: MetodoPago.YAPE, monto: '30.00' },
          ],
        },
      },
    });

    await prisma.unscoped.venta.create({
      data: {
        empresaId,
        sucursalId,
        cajaTurnoId: turnoId,
        usuarioId: cajeroId,
        subtotal: '50.00',
        igv: '0.00',
        totalVenta: '50.00',
        estado: EstadoVenta.ANULADA,
        pagos: {
          create: [{ metodoPago: MetodoPago.EFECTIVO, monto: '50.00' }],
        },
      },
    });

    // Esperado en gaveta: 100.00 (inicial) + 70.00 (efectivo) + 40.00 (ingreso) - 25.00 (retiro) = 185.00
    // Cerramos con billeteo = 1*100 + 1*50 + 1*20 + 1*10 + 1*5 + 1*2 + 0.50*1 = 187.50 -> diferencia = +2.50
    const closeRes = await request(app.getHttpServer())
      .post(`/api/v1/caja/${turnoId}/cerrar`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        billeteoDetalle: {
          '200': 0,
          '100': 1,
          '50': 1,
          '20': 1,
          '10': 1,
          '5': 1,
          '2': 1,
          '1': 0,
          '0.50': 1,
          '0.20': 0,
          '0.10': 0,
        },
        observaciones: 'Sobrante S/ 2.50',
      })
      .expect(201);

    expect(closeRes.body.estado).toBe(EstadoCaja.CERRADA);
    expect(closeRes.body.totalEfectivoSistema).toBe('70.00');
    expect(closeRes.body.totalDigitalSistema).toBe('30.00');
    expect(closeRes.body.montoCalculadoSistema).toBe('185.00');
    expect(closeRes.body.efectivoRealCaja).toBe('187.50');
    expect(closeRes.body.diferencia).toBe('2.50');
    expect(closeRes.body.cantidadVentas).toBe(1);

    // 5. Cajero no puede listar historial general (requiere CAJA_VER_HISTORIAL), Admin sí
    await request(app.getHttpServer())
      .get('/api/v1/caja/historial')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(403);

    const histAdmin = await request(app.getHttpServer())
      .get('/api/v1/caja/historial')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    expect(histAdmin.body.meta.total).toBe(1);
    expect(histAdmin.body.items[0].id).toBe(turnoId);
  });
});
