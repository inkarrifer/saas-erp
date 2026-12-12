import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CodigoModulo,
  EstadoEmpresa,
  EstadoGeneral,
  MetodoPago,
  RolUsuario,
  UnidadMedida,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Reportes Core (KPIs, Métodos de Pago, Top Productos y Alertas) (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let empresaId: string;
  let sucursalId: string;
  let cajeroId: string;

  const emailAdmin = `admin.rep.${suffix}@test.local`;
  const emailCajero = `cajero.rep.${suffix}@test.local`;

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
        nombre: `Reportes Emp ${suffix}`,
        slug: `reportes-emp-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        configuracion: {
          create: {
            nombreComercial: 'Reportes Demo',
            igvPorcentaje: '18.00',
            permitirStockNegativo: false,
            metodosPagoActivos: [
              MetodoPago.EFECTIVO,
              MetodoPago.YAPE,
              MetodoPago.TARJETA,
            ],
          },
        },
        modulos: {
          create: [
            { modulo: CodigoModulo.POS_CORE, activo: true },
            { modulo: CodigoModulo.INVENTARIO_BASE, activo: true },
            { modulo: CodigoModulo.CAJA_TURNOS, activo: true },
            { modulo: CodigoModulo.REPORTES_CORE, activo: true },
          ],
        },
        sucursales: {
          create: {
            nombre: 'Matriz Reportes',
            esMatriz: true,
            estado: EstadoGeneral.ACTIVO,
          },
        },
        usuarios: {
          create: [
            {
              nombre: 'Admin Reportes',
              email: emailAdmin,
              passwordHash: hash,
              rol: RolUsuario.ADMIN,
            },
            {
              nombre: 'Cajero Reportes',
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
      await prisma.unscoped.movimientoInventario.deleteMany({
        where: { empresaId },
      });
      await prisma.unscoped.venta.deleteMany({ where: { empresaId } });
      await prisma.unscoped.movimientoCaja.deleteMany({ where: { empresaId } });
      await prisma.unscoped.cajaTurno.deleteMany({ where: { empresaId } });
      await prisma.unscoped.empresa.deleteMany({ where: { id: empresaId } });
    }
    if (app) {
      await app.close();
    }
  });

  it('computes accurate KPIs, payment method breakdown, top products, critical stock, and overdraft alerts', async () => {
    const loginAdmin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdmin, password: passwordPlain })
      .expect(200);
    const tokenAdmin = loginAdmin.body.tokens.accessToken as string;

    const loginCajero = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailCajero, password: passwordPlain })
      .expect(200);
    const tokenCajero = loginCajero.body.tokens.accessToken as string;

    // Cajero sin REPORTES_VER recibe 403
    await request(app.getHttpServer())
      .get('/api/v1/reportes/core')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(403);

    // Crear 2 productos: Prod A (S/ 40.00, stockMinimo 3) y Prod B (S/ 15.00, stockMinimo 2)
    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        nombre: 'Catalogo Reportes',
        variantes: [
          {
            sku: `REP-A-${suffix}`,
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '20.00',
            precioVenta: '40.00',
            stockMinimo: '3',
          },
          {
            sku: `REP-B-${suffix}`,
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '8.00',
            precioVenta: '15.00',
            stockMinimo: '2',
          },
        ],
      })
      .expect(201);

    const varAId = prodRes.body.variantes[0].id as string;
    const varBId = prodRes.body.variantes[1].id as string;

    // Stock inicial: A=5, B=5
    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ varianteId: varAId, cantidad: '5' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ varianteId: varBId, cantidad: '5' })
      .expect(201);

    // Abrir caja
    await request(app.getHttpServer())
      .post('/api/v1/caja/abrir')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ montoInicial: '100.00' })
      .expect(201);

    // Venta 1: 2*A (80.00) + 1*B (15.00) = 95.00 (EFECTIVO 50 + YAPE 45)
    await request(app.getHttpServer())
      .post('/api/v1/ventas')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        items: [
          { esComodin: false, varianteId: varAId, cantidad: '2' },
          { esComodin: false, varianteId: varBId, cantidad: '1' },
        ],
        pagos: [
          { metodoPago: MetodoPago.EFECTIVO, monto: '50.00' },
          { metodoPago: MetodoPago.YAPE, monto: '45.00' },
        ],
      })
      .expect(201);

    // Venta 2 (luego anulada): 1*B (15.00) -> no debe sumar a KPIs
    const v2Res = await request(app.getHttpServer())
      .post('/api/v1/ventas')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        items: [{ esComodin: false, varianteId: varBId, cantidad: '1' }],
        pagos: [{ metodoPago: MetodoPago.TARJETA, monto: '15.00' }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/ventas/${v2Res.body.id}/anular`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ motivoAnulacion: 'Prueba exclusión en reportes' })
      .expect(201);

    // Venta 3 (sync sobreventa): 4*A (160.00 TARJETA) cuando solo quedan 3*A -> stock A = -1 (<= stockMinimo 3) y COMPLETADO_CON_ALERTAS
    const nowIso = new Date().toISOString();
    await request(app.getHttpServer())
      .post('/api/v1/ventas/sync')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        ventas: [
          {
            clientUuid: '99999999-9999-4999-8999-999999999999',
            fechaEmisionLocal: nowIso,
            items: [{ esComodin: false, varianteId: varAId, cantidad: '4' }],
            pagos: [{ metodoPago: MetodoPago.TARJETA, monto: '160.00' }],
          },
        ],
      })
      .expect(201);

    // Validar rango inválido -> 400
    await request(app.getHttpServer())
      .get('/api/v1/reportes/core?fechaDesde=2026-12-15&fechaHasta=2026-12-01')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(400);

    // Consultar Reportes Core
    const repRes = await request(app.getHttpServer())
      .get('/api/v1/reportes/core')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);

    // Total válido: 95.00 + 160.00 = 255.00 en 2 ventas -> ticket promedio 127.50
    expect(repRes.body.ventasHoy.cantidad).toBe(2);
    expect(repRes.body.ventasHoy.total).toBe('255.00');
    expect(repRes.body.ventasHoy.ticketPromedio).toBe('127.50');
    expect(repRes.body.ventasMes.total).toBe('255.00');

    expect(repRes.body.desgloseMetodosPago).toEqual([
      { metodoPago: MetodoPago.TARJETA, cantidadPagos: 1, total: '160.00' },
      { metodoPago: MetodoPago.EFECTIVO, cantidadPagos: 1, total: '50.00' },
      { metodoPago: MetodoPago.YAPE, cantidadPagos: 1, total: '45.00' },
    ]);

    expect(repRes.body.topProductos[0].sku).toBe(`REP-A-${suffix}`);
    expect(repRes.body.topProductos[0].cantidadVendida).toBe('6');
    expect(repRes.body.topProductos[0].totalVendido).toBe('240.00');

    expect(repRes.body.alertasStockCriticoCount).toBe(1);
    expect(repRes.body.alertasStockCritico[0].sku).toBe(`REP-A-${suffix}`);
    expect(repRes.body.ventasConAlertasCount).toBe(1);
  });
});
