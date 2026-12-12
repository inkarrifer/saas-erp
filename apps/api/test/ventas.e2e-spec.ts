import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CodigoModulo,
  EstadoCaja,
  EstadoEmpresa,
  EstadoGeneral,
  EstadoSincronizacion,
  EstadoVenta,
  MetodoPago,
  RolUsuario,
  TipoComprobante,
  TipoMovimientoInventario,
  UnidadMedida,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Motor Transaccional de Ventas Online (POST /ventas + Anulación + Concurrencia) (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let empresaId: string;
  let sucursalId: string;
  let cajeroId: string;

  const emailAdmin = `admin.vta.${suffix}@test.local`;
  const emailCajero = `cajero.vta.${suffix}@test.local`;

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
        nombre: `Ventas Emp ${suffix}`,
        slug: `ventas-emp-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        configuracion: {
          create: {
            nombreComercial: 'Ventas Demo',
            igvPorcentaje: '18.00',
            limiteDescuentoCajero: '20.00',
            requiereAutorizacionDescuento: false,
            permitirStockNegativo: false,
            permitirVentaRapidaComodin: true,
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
          ],
        },
        sucursales: {
          create: {
            nombre: 'Matriz Ventas',
            esMatriz: true,
            estado: EstadoGeneral.ACTIVO,
          },
        },
        usuarios: {
          create: [
            {
              nombre: 'Admin Ventas',
              email: emailAdmin,
              passwordHash: hash,
              rol: RolUsuario.ADMIN,
            },
            {
              nombre: 'Cajero Ventas',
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
      await prisma.unscoped.movimientoInventario.deleteMany({ where: { empresaId } });
      await prisma.unscoped.venta.deleteMany({ where: { empresaId } });
      await prisma.unscoped.movimientoCaja.deleteMany({ where: { empresaId } });
      await prisma.unscoped.cajaTurno.deleteMany({ where: { empresaId } });
      await prisma.unscoped.empresa.deleteMany({ where: { id: empresaId } });
    }
    if (app) {
      await app.close();
    }
  });

  it('enforces open caja, ignores tampered client prices, handles mixed payments + comodin + decimal, prevents concurrent oversell, and reverses stock on anulación', async () => {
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

    // 1. Crear producto unitario (S/ 25.00) y producto decimal (S/ 10.00/kg)
    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        nombre: 'Productos POS Test',
        variantes: [
          {
            sku: `POS-NIU-${suffix}`,
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '12.00',
            precioVenta: '25.00',
            stockMinimo: '1',
          },
          {
            sku: `POS-KGM-${suffix}`,
            unidadMedida: UnidadMedida.KGM,
            permiteDecimales: true,
            precioCompra: '6.00',
            precioVenta: '10.00',
            stockMinimo: '1.000',
          },
        ],
      })
      .expect(201);

    const varNiuId = prodRes.body.variantes[0].id as string;
    const varKgmId = prodRes.body.variantes[1].id as string;

    // Cargar stock inicial: 4 NIU y 5.000 KGM
    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ varianteId: varNiuId, cantidad: '4' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ varianteId: varKgmId, cantidad: '5.000' })
      .expect(201);

    // 2. Venta bloqueada sin turno de caja abierto (409 CAJA_NOT_OPEN)
    await request(app.getHttpServer())
      .post('/api/v1/ventas')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        items: [{ esComodin: false, varianteId: varNiuId, cantidad: '1' }],
        pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '25.00' }],
      })
      .expect(409);

    // 3. Cajero abre caja con S/ 100.00
    const cajaRes = await request(app.getHttpServer())
      .post('/api/v1/caja/abrir')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ montoInicial: '100.00' })
      .expect(201);
    const cajaTurnoId = cajaRes.body.id as string;

    // 4. Validación de manipulación de precio desde cliente: envía precioUnitario=0.01 y pago 0.02
    const tamperRes = await request(app.getHttpServer())
      .post('/api/v1/ventas')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        items: [
          {
            esComodin: false,
            varianteId: varNiuId,
            cantidad: '2',
            precioUnitario: '0.01',
          },
        ],
        pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '0.02' }],
      })
      .expect(400);
    expect(tamperRes.body.code).toBe('PAYMENT_SUM_MISMATCH');

    // 5. Descuento sobre tope del cajero (20%) bloqueado
    await request(app.getHttpServer())
      .post('/api/v1/ventas')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        items: [{ esComodin: false, varianteId: varNiuId, cantidad: '1' }],
        descuentoTipo: 'PORCENTAJE',
        descuentoValor: '25',
        pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '18.75' }],
      })
      .expect(403);

    // 6. Venta mixta completa: 1.500 kg KGM (S/ 15.00) + Comodín (S/ 5.00) = S/ 20.00, desc 10% = S/ 2.00 => Total S/ 18.00
    // Pagos mixtos: EFECTIVO S/ 10.00 (recibido S/ 20.00 -> vuelto S/ 10.00) + YAPE S/ 8.00
    const saleMixedRes = await request(app.getHttpServer())
      .post('/api/v1/ventas')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        tipoComprobante: TipoComprobante.NOTA_VENTA,
        items: [
          { esComodin: false, varianteId: varKgmId, cantidad: '1.500' },
          {
            esComodin: true,
            nombre: 'Empaque regalo',
            cantidad: '1',
            precioUnitario: '5.00',
          },
        ],
        descuentoTipo: 'PORCENTAJE',
        descuentoValor: '10',
        pagos: [
          { metodoPago: MetodoPago.EFECTIVO, monto: '10.00' },
          { metodoPago: MetodoPago.YAPE, monto: '8.00', referencia: 'OP-991' },
        ],
        montoRecibidoEfectivo: '20.00',
      })
      .expect(201);

    const mixedVentaId = saleMixedRes.body.id as string;
    expect(saleMixedRes.body.totalVenta).toBe('18.00');
    expect(saleMixedRes.body.descuento).toBe('2.00');
    expect(saleMixedRes.body.vueltoCalculado).toBe('10.00');
    expect(saleMixedRes.body.detalles).toHaveLength(2);
    expect(saleMixedRes.body.pagos).toHaveLength(2);

    // 7. Concurrencia por el último stock: quedan 4 NIU; lanzamos 2 ventas simultáneas de 3 NIU cada una
    const [conc1, conc2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/ventas')
        .set('Authorization', `Bearer ${tokenCajero}`)
        .set('X-Sucursal-Id', sucursalId)
        .send({
          items: [{ esComodin: false, varianteId: varNiuId, cantidad: '3' }],
          pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '75.00' }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/ventas')
        .set('Authorization', `Bearer ${tokenCajero}`)
        .set('X-Sucursal-Id', sucursalId)
        .send({
          items: [{ esComodin: false, varianteId: varNiuId, cantidad: '3' }],
          pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '75.00' }],
        }),
    ]);

    const concStatuses = [conc1.status, conc2.status].sort((a, b) => a - b);
    expect(concStatuses).toEqual([201, 409]);

    const winnerVentaId =
      conc1.status === 201
        ? (conc1.body.id as string)
        : (conc2.body.id as string);

    // Debe quedar 1 NIU y 3.5 KGM
    const invAfterSales = await request(app.getHttpServer())
      .get('/api/v1/inventario')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    const niuAfterSale = invAfterSales.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varNiuId,
    );
    const kgmAfterSale = invAfterSales.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varKgmId,
    );
    expect(niuAfterSale.cantidad).toBe('1');
    expect(kgmAfterSale.cantidad).toBe('3.5');

    // 8. Anulación: Cajero NO puede anular (403); Admin SÍ anula y revierte stock
    await request(app.getHttpServer())
      .post(`/api/v1/ventas/${winnerVentaId}/anular`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ motivoAnulacion: 'Intento cajero' })
      .expect(403);

    const anularRes = await request(app.getHttpServer())
      .post(`/api/v1/ventas/${winnerVentaId}/anular`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ motivoAnulacion: 'Error de digitación de cliente' })
      .expect(201);

    expect(anularRes.body.estado).toBe(EstadoVenta.ANULADA);
    expect(anularRes.body.motivoAnulacion).toBe('Error de digitación de cliente');

    // Doble anulación rechazada
    await request(app.getHttpServer())
      .post(`/api/v1/ventas/${winnerVentaId}/anular`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ motivoAnulacion: 'Reintento' })
      .expect(409);

    // Stock NIU revertido a 4 + movimiento ANULACION_VENTA en Kardex
    const invAfterAnul = await request(app.getHttpServer())
      .get('/api/v1/inventario')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    const niuRestored = invAfterAnul.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varNiuId,
    );
    expect(niuRestored.cantidad).toBe('4');

    const kardexRes = await request(app.getHttpServer())
      .get(`/api/v1/inventario/kardex?varianteId=${varNiuId}&tipo=${TipoMovimientoInventario.ANULACION_VENTA}`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    expect(kardexRes.body.items).toHaveLength(1);
    expect(kardexRes.body.items[0].cantidadDelta).toBe('3');

    // 9. Listado paginado y detalle
    const listVentas = await request(app.getHttpServer())
      .get('/api/v1/ventas?page=1&limit=10')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    expect(listVentas.body.meta.total).toBe(2);

    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/ventas/${mixedVentaId}`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    expect(detailRes.body.id).toBe(mixedVentaId);

    // 10. Offline Sync Idempotente + Sobreventa (COMPLETADO_CON_ALERTAS) + fechaEmisionLocal
    // Quedan 4 NIU; sincronizamos lote con:
    // - Venta 1 (2 NIU = S/ 50.00 YAPE) -> COMPLETADO
    // - Venta 2 (4 NIU = S/ 100.00 EFECTIVO -> deja stock -2) -> COMPLETADO_CON_ALERTAS
    const clientUuid1 = '11111111-1111-4111-8111-111111111111';
    const clientUuid2 = '22222222-2222-4222-8222-222222222222';
    const localTime1 = '2026-12-09T10:15:00.000Z';
    const localTime2 = '2026-12-09T10:20:00.000Z';

    const syncRes1 = await request(app.getHttpServer())
      .post('/api/v1/ventas/sync')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        ventas: [
          {
            clientUuid: clientUuid1,
            fechaEmisionLocal: localTime1,
            cajaTurnoId,
            items: [{ esComodin: false, varianteId: varNiuId, cantidad: '2' }],
            pagos: [{ metodoPago: MetodoPago.YAPE, monto: '50.00' }],
          },
          {
            clientUuid: clientUuid2,
            fechaEmisionLocal: localTime2,
            cajaTurnoId,
            items: [{ esComodin: false, varianteId: varNiuId, cantidad: '4' }],
            pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '100.00' }],
          },
        ],
      })
      .expect(201);

    expect(syncRes1.body.syncedCount).toBe(2);
    expect(syncRes1.body.alreadySyncedCount).toBe(0);
    expect(syncRes1.body.alertCount).toBe(1);
    expect(syncRes1.body.results[0].estadoSincronizacion).toBe(
      EstadoSincronizacion.COMPLETADO,
    );
    expect(syncRes1.body.results[1].estadoSincronizacion).toBe(
      EstadoSincronizacion.COMPLETADO_CON_ALERTAS,
    );
    expect(syncRes1.body.results[1].hasStockAlert).toBe(true);

    // Reenvío idempotente de los mismos clientUuid -> ALREADY_SYNCED sin duplicar ni descontar otra vez
    const syncRes2 = await request(app.getHttpServer())
      .post('/api/v1/ventas/sync')
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({
        ventas: [
          {
            clientUuid: clientUuid1,
            fechaEmisionLocal: localTime1,
            cajaTurnoId,
            items: [{ esComodin: false, varianteId: varNiuId, cantidad: '2' }],
            pagos: [{ metodoPago: MetodoPago.YAPE, monto: '50.00' }],
          },
          {
            clientUuid: clientUuid2,
            fechaEmisionLocal: localTime2,
            cajaTurnoId,
            items: [{ esComodin: false, varianteId: varNiuId, cantidad: '4' }],
            pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '100.00' }],
          },
        ],
      })
      .expect(201);

    expect(syncRes2.body.syncedCount).toBe(0);
    expect(syncRes2.body.alreadySyncedCount).toBe(2);
    expect(syncRes2.body.results[0].status).toBe('ALREADY_SYNCED');
    expect(syncRes2.body.results[1].status).toBe('ALREADY_SYNCED');

    // Verificar fechaEmisionLocal preservada y stock -2
    const syncedVenta2 = await request(app.getHttpServer())
      .get(`/api/v1/ventas/${syncRes1.body.results[1].ventaId}`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    expect(syncedVenta2.body.fechaEmisionLocal).toBe(localTime2);

    const invAfterSync = await request(app.getHttpServer())
      .get('/api/v1/inventario')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .set('X-Sucursal-Id', sucursalId)
      .expect(200);
    const niuAfterSync = invAfterSync.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varNiuId,
    );
    expect(niuAfterSync.cantidad).toBe('-2');

    // 11. Verificar cuadre de caja:
    // Inicial 100.00 + Venta mixta (EFECTIVO 10.00 + YAPE 8.00) + Sync (YAPE 50.00 + EFECTIVO 100.00)
    // Total EFECTIVO = 110.00 | Total DIGITAL = 58.00 | Esperado = 210.00
    const closeCaja = await request(app.getHttpServer())
      .post(`/api/v1/caja/${cajaTurnoId}/cerrar`)
      .set('Authorization', `Bearer ${tokenCajero}`)
      .set('X-Sucursal-Id', sucursalId)
      .send({ efectivoRealCaja: '210.00' })
      .expect(201);
    expect(closeCaja.body.estado).toBe(EstadoCaja.CERRADA);
    expect(closeCaja.body.totalEfectivoSistema).toBe('110.00');
    expect(closeCaja.body.totalDigitalSistema).toBe('58.00');
    expect(closeCaja.body.montoCalculadoSistema).toBe('210.00');
    expect(closeCaja.body.diferencia).toBe('0.00');
  });
});
