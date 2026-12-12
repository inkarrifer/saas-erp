import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CodigoModulo,
  EstadoEmpresa,
  EstadoGeneral,
  RolUsuario,
  TipoMovimientoInventario,
  UnidadMedida,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Inventario Multi-Sucursal, Ajustes, Transferencias Concurrentes y Kardex (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let empresaAId: string;
  let empresaBId: string;
  let sucMatrizId: string;
  let sucNorteId: string;
  let sucEmpresaBId: string;

  const emailAdminA = `admin.inv.a.${suffix}@test.local`;
  const emailAdminB = `admin.inv.b.${suffix}@test.local`;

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

    const empA = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Inv Emp A ${suffix}`,
        slug: `inv-emp-a-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        modulos: {
          create: {
            modulo: CodigoModulo.INVENTARIO_BASE,
            activo: true,
          },
        },
        sucursales: {
          create: [
            {
              nombre: 'Matriz A',
              esMatriz: true,
              estado: EstadoGeneral.ACTIVO,
            },
            {
              nombre: 'Sucursal Norte A',
              esMatriz: false,
              estado: EstadoGeneral.ACTIVO,
            },
          ],
        },
        usuarios: {
          create: {
            nombre: 'Admin Inv A',
            email: emailAdminA,
            passwordHash: hash,
            rol: RolUsuario.ADMIN,
          },
        },
      },
      include: { sucursales: true },
    });
    empresaAId = empA.id;
    sucMatrizId = empA.sucursales.find((s) => s.esMatriz)!.id;
    sucNorteId = empA.sucursales.find((s) => !s.esMatriz)!.id;

    const empB = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Inv Emp B ${suffix}`,
        slug: `inv-emp-b-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        modulos: {
          create: {
            modulo: CodigoModulo.INVENTARIO_BASE,
            activo: true,
          },
        },
        sucursales: {
          create: {
            nombre: 'Matriz B',
            esMatriz: true,
            estado: EstadoGeneral.ACTIVO,
          },
        },
        usuarios: {
          create: {
            nombre: 'Admin Inv B',
            email: emailAdminB,
            passwordHash: hash,
            rol: RolUsuario.ADMIN,
          },
        },
      },
      include: { sucursales: true },
    });
    empresaBId = empB.id;
    sucEmpresaBId = empB.sucursales[0].id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.unscoped.empresa.deleteMany({
        where: { id: { in: [empresaAId, empresaBId] } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('handles initial stock, adjustments, stock alerts, concurrent transfers without race/deadlock, and Kardex consistency', async () => {
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminA, password: passwordPlain })
      .expect(200);
    const tokenA = loginA.body.tokens.accessToken as string;

    // 1. Crear producto unitario (NIU) y producto decimal (KGM)
    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        nombre: 'Pack Prueba Inventario',
        variantes: [
          {
            sku: `INV-NIU-${suffix}`,
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '10.00',
            precioVenta: '20.00',
            stockMinimo: '5',
          },
          {
            sku: `INV-KGM-${suffix}`,
            unidadMedida: UnidadMedida.KGM,
            permiteDecimales: true,
            precioCompra: '4.00',
            precioVenta: '8.00',
            stockMinimo: '2.500',
          },
        ],
      })
      .expect(201);

    const varNiuId = prodRes.body.variantes[0].id as string;
    const varKgmId = prodRes.body.variantes[1].id as string;

    // 2. X-Sucursal-Id obligatorio
    await request(app.getHttpServer())
      .get('/api/v1/inventario')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);

    // 3. Registrar Saldo Inicial en Matriz (10 NIU y 6.500 KGM)
    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .send({ varianteId: varNiuId, cantidad: '10' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .send({ varianteId: varKgmId, cantidad: '6.500' })
      .expect(201);

    // Rechazar saldo inicial duplicado
    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .send({ varianteId: varNiuId, cantidad: '5' })
      .expect(409);

    // Rechazar decimal en NIU
    await request(app.getHttpServer())
      .post('/api/v1/inventario/ajuste')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .send({
        varianteId: varNiuId,
        tipo: TipoMovimientoInventario.AJUSTE_POSITIVO,
        cantidad: '1.5',
        nota: 'Decimal no permitido',
      })
      .expect(400);

    // Ajuste negativo decimal válido en KGM (6.500 - 4.250 = 2.250 <= stockMinimo 2.500 -> alerta crítica)
    await request(app.getHttpServer())
      .post('/api/v1/inventario/ajuste')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .send({
        varianteId: varKgmId,
        tipo: TipoMovimientoInventario.AJUSTE_NEGATIVO,
        cantidad: '4.250',
        nota: 'Consumo interno',
      })
      .expect(201);

    // Verificar filtro soloStockCritico en Matriz
    const criticosRes = await request(app.getHttpServer())
      .get('/api/v1/inventario?soloStockCritico=true')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .expect(200);
    expect(criticosRes.body.items).toHaveLength(1);
    expect(criticosRes.body.items[0].varianteId).toBe(varKgmId);
    expect(criticosRes.body.items[0].cantidad).toBe('2.25');

    // No permitir transferencia hacia sucursal de otra empresa
    await request(app.getHttpServer())
      .post('/api/v1/inventario/transferencia')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .send({
        sucursalDestinoId: sucEmpresaBId,
        items: [{ varianteId: varNiuId, cantidad: '1' }],
      })
      .expect(400);

    // 4. Test de concurrencia A: 2 transferencias simultáneas de 7 NIU desde Matriz (tiene 10) -> Norte
    // Solo 1 debe tener éxito y la otra debe fallar con 409 INSUFFICIENT_STOCK
    const [t1, t2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/inventario/transferencia')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Sucursal-Id', sucMatrizId)
        .send({
          sucursalDestinoId: sucNorteId,
          nota: 'Concurrente 1',
          items: [{ varianteId: varNiuId, cantidad: '7' }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/inventario/transferencia')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Sucursal-Id', sucMatrizId)
        .send({
          sucursalDestinoId: sucNorteId,
          nota: 'Concurrente 2',
          items: [{ varianteId: varNiuId, cantidad: '7' }],
        }),
    ]);

    const statuses = [t1.status, t2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    // 5. Test de concurrencia B: Transferencias opuestas simultáneas (Matriz->Norte y Norte->Matriz)
    // Matriz tiene: 3 NIU, 2.250 KGM | Norte tiene: 7 NIU, 0 KGM
    // Preparamos 2.000 KGM en Norte primero
    await request(app.getHttpServer())
      .post('/api/v1/inventario/saldo-inicial')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucNorteId)
      .send({ varianteId: varKgmId, cantidad: '2.000' })
      .expect(201);

    // Disparamos simultáneamente:
    // - Matriz -> Norte: 2 NIU y 1.000 KGM
    // - Norte -> Matriz: 3 NIU y 0.500 KGM (orden inverso en items)
    const [cross1, cross2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/inventario/transferencia')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Sucursal-Id', sucMatrizId)
        .send({
          sucursalDestinoId: sucNorteId,
          nota: 'Cruzada M->N',
          items: [
            { varianteId: varNiuId, cantidad: '2' },
            { varianteId: varKgmId, cantidad: '1.000' },
          ],
        }),
      request(app.getHttpServer())
        .post('/api/v1/inventario/transferencia')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('X-Sucursal-Id', sucNorteId)
        .send({
          sucursalDestinoId: sucMatrizId,
          nota: 'Cruzada N->M',
          items: [
            { varianteId: varKgmId, cantidad: '0.500' },
            { varianteId: varNiuId, cantidad: '3' },
          ],
        }),
    ]);

    expect(cross1.status).toBe(201);
    expect(cross2.status).toBe(201);

    // Balances esperados:
    // Matriz: NIU = 3 - 2 + 3 = 4 | KGM = 2.250 - 1.000 + 0.500 = 1.750
    // Norte:  NIU = 7 + 2 - 3 = 6 | KGM = 2.000 + 1.000 - 0.500 = 2.500
    const invMatrizRes = await request(app.getHttpServer())
      .get('/api/v1/inventario')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .expect(200);
    const invNorteRes = await request(app.getHttpServer())
      .get('/api/v1/inventario')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucNorteId)
      .expect(200);

    const mNiu = invMatrizRes.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varNiuId,
    );
    const mKgm = invMatrizRes.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varKgmId,
    );
    const nNiu = invNorteRes.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varNiuId,
    );
    const nKgm = invNorteRes.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varKgmId,
    );

    expect(mNiu.cantidad).toBe('4');
    expect(mKgm.cantidad).toBe('1.75');
    expect(nNiu.cantidad).toBe('6');
    expect(nKgm.cantidad).toBe('2.5');

    // 6. Verificar consistencia de Kardex en Matriz (suma de cantidadDelta por variante == stock actual)
    const kardexMatrizNiu = await request(app.getHttpServer())
      .get(`/api/v1/inventario/kardex?varianteId=${varNiuId}&limit=50`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .expect(200);

    const sumNiu = (kardexMatrizNiu.body.items as Array<{ cantidadDelta: string }>).reduce(
      (acc, m) => acc + Number(m.cantidadDelta),
      0,
    );
    expect(sumNiu).toBe(4);

    // 7. Vista consolidada multi-sucursal (Matriz 4 + Norte 6 = 10 NIU; Matriz 1.75 + Norte 2.5 = 4.25 KGM)
    const consolidadoRes = await request(app.getHttpServer())
      .get('/api/v1/inventario/consolidado')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .expect(200);
    const consNiu = consolidadoRes.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varNiuId,
    );
    expect(consNiu.cantidadTotal).toBe('10');
    expect(consNiu.sucursales).toHaveLength(2);

    // 8. Ajuste Matriz auditable: NIU en Matriz -> 12 (+8), Norte -> 5 (-1)
    const matrizRes = await request(app.getHttpServer())
      .post('/api/v1/inventario/ajuste-matriz')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .send({
        varianteId: varNiuId,
        nota: 'Conteo físico multi-sucursal',
        ajustes: [
          { sucursalId: sucMatrizId, cantidadObjetivo: '12' },
          { sucursalId: sucNorteId, cantidadObjetivo: '5' },
        ],
      })
      .expect(201);
    expect(matrizRes.body.movimientosGenerados).toBe(2);

    const consolidadoAfter = await request(app.getHttpServer())
      .get('/api/v1/inventario/consolidado')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Sucursal-Id', sucMatrizId)
      .expect(200);
    const consNiuAfter = consolidadoAfter.body.items.find(
      (i: { varianteId: string }) => i.varianteId === varNiuId,
    );
    expect(consNiuAfter.cantidadTotal).toBe('17');
  });
});
