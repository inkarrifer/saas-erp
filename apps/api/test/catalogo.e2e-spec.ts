import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CodigoModulo,
  EstadoEmpresa,
  EstadoGeneral,
  EstadoProducto,
  RolUsuario,
  UnidadMedida,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Catálogo (Categorías, Productos, Variantes JSONB y Storage) (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = Date.now().toString(36);
  const passwordPlain = 'Test1234!';

  let empresaAId: string;
  let empresaBId: string;
  const uploadedFiles: string[] = [];

  const emailAdminA = `admin.cat.a.${suffix}@test.local`;
  const emailAdminB = `admin.cat.b.${suffix}@test.local`;
  const emailCajeroA = `cajero.cat.a.${suffix}@test.local`;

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
        nombre: `Cat Emp A ${suffix}`,
        slug: `cat-emp-a-${suffix}`,
        estado: EstadoEmpresa.ACTIVA,
        modulos: {
          create: {
            modulo: CodigoModulo.INVENTARIO_BASE,
            activo: true,
          },
        },
        sucursales: {
          create: {
            nombre: 'Matriz A',
            esMatriz: true,
            estado: EstadoGeneral.ACTIVO,
          },
        },
        usuarios: {
          create: [
            {
              nombre: 'Admin Cat A',
              email: emailAdminA,
              passwordHash: hash,
              rol: RolUsuario.ADMIN,
            },
            {
              nombre: 'Cajero Cat A',
              email: emailCajeroA,
              passwordHash: hash,
              rol: RolUsuario.CAJERO,
            },
          ],
        },
      },
    });
    empresaAId = empA.id;

    // Empresa B sin módulo INVENTARIO_BASE activo inicialmente
    const empB = await prisma.unscoped.empresa.create({
      data: {
        nombre: `Cat Emp B ${suffix}`,
        slug: `cat-emp-b-${suffix}`,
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
            nombre: 'Admin Cat B',
            email: emailAdminB,
            passwordHash: hash,
            rol: RolUsuario.ADMIN,
          },
        },
      },
    });
    empresaBId = empB.id;
  });

  afterAll(async () => {
    for (const key of uploadedFiles) {
      await fs.rm(path.resolve(process.cwd(), 'uploads', key), {
        force: true,
      }).catch(() => undefined);
    }
    if (prisma) {
      await prisma.unscoped.empresa.deleteMany({
        where: { id: { in: [empresaAId, empresaBId] } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('creates categories, NIU and KGM decimal products, uploads image, archives/restores, and isolates tenants', async () => {
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminA, password: passwordPlain })
      .expect(200);
    const tokenA = loginA.body.tokens.accessToken as string;

    const loginCajeroA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailCajeroA, password: passwordPlain })
      .expect(200);
    const tokenCajeroA = loginCajeroA.body.tokens.accessToken as string;

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: emailAdminB, password: passwordPlain })
      .expect(200);
    const tokenB = loginB.body.tokens.accessToken as string;

    // 1. Empresa B sin INVENTARIO_BASE recibe 403 MODULE_DISABLED
    await request(app.getHttpServer())
      .get('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    // 2. Cajero puede listar pero no crear categorías/productos (CATALOGO_GESTIONAR)
    await request(app.getHttpServer())
      .get('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenCajeroA}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/categorias')
      .set('Authorization', `Bearer ${tokenCajeroA}`)
      .send({ nombre: 'Prohibida' })
      .expect(403);

    // 3. Crear categoría en Empresa A
    const catRes = await request(app.getHttpServer())
      .post('/api/v1/categorias')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ nombre: 'Abarrotes', descripcion: 'Granos y secos' })
      .expect(201);
    const categoriaId = catRes.body.id as string;

    // 4. Subir imagen PNG válida
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/productos/imagen')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', pngBuffer, {
        filename: 'producto.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(uploadRes.body.url).toMatch(/^\/uploads\/tenants\//);
    uploadedFiles.push(uploadRes.body.key as string);

    // 5. Crear producto unitario (NIU) con 2 variantes JSONB
    const prodUnitRes = await request(app.getHttpServer())
      .post('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        nombre: 'Polo Algodón Pima',
        categoriaId,
        imagenUrl: uploadRes.body.url,
        disponiblePos: true,
        disponibleWeb: true,
        variantes: [
          {
            sku: `POLO-M-${suffix}`,
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '22.00',
            precioVenta: '49.90',
            stockMinimo: '5',
            atributos: { talla: 'M', color: 'Negro' },
          },
          {
            sku: `POLO-L-${suffix}`,
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '22.00',
            precioVenta: '49.90',
            stockMinimo: '5',
            atributos: { talla: 'L', color: 'Blanco' },
          },
        ],
      })
      .expect(201);

    expect(prodUnitRes.body.variantes).toHaveLength(2);
    expect(prodUnitRes.body.variantes[0].atributos).toEqual({
      talla: 'M',
      color: 'Negro',
    });

    // 6. Crear producto a granel (KGM, permiteDecimales: true)
    const prodGranelRes = await request(app.getHttpServer())
      .post('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        nombre: 'Quinua Perlada Granel',
        categoriaId,
        disponiblePos: true,
        disponibleWeb: false,
        variantes: [
          {
            sku: `QUINUA-KG-${suffix}`,
            codigoBarras: `775000${suffix.slice(-4)}`,
            unidadMedida: UnidadMedida.KGM,
            permiteDecimales: true,
            precioCompra: '7.50',
            precioVenta: '12.80',
            stockMinimo: '2.500',
            atributos: { calidad: 'Exportación' },
          },
        ],
      })
      .expect(201);

    const granelId = prodGranelRes.body.id as string;
    expect(prodGranelRes.body.variantes[0].permiteDecimales).toBe(true);
    expect(prodGranelRes.body.variantes[0].unidadMedida).toBe(UnidadMedida.KGM);

    // 7. Archivar y restaurar producto
    const archivedRes = await request(app.getHttpServer())
      .patch(`/api/v1/productos/${granelId}/estado`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ estado: EstadoProducto.INACTIVO })
      .expect(200);
    expect(archivedRes.body.estado).toBe(EstadoProducto.INACTIVO);

    const restoredRes = await request(app.getHttpServer())
      .patch(`/api/v1/productos/${granelId}/estado`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ estado: EstadoProducto.ACTIVO })
      .expect(200);
    expect(restoredRes.body.estado).toBe(EstadoProducto.ACTIVO);

    // 8. Listado paginado y búsqueda por SKU
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/productos?page=1&limit=10&search=QUINUA-KG-${suffix}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(listRes.body.meta.total).toBe(1);
    expect(listRes.body.items[0].id).toBe(granelId);

    // 9. Activar INVENTARIO_BASE en Empresa B y validar aislamiento estricto
    await prisma.unscoped.empresaModulo.create({
      data: {
        empresaId: empresaBId,
        modulo: CodigoModulo.INVENTARIO_BASE,
        activo: true,
      },
    });

    const listBRes = await request(app.getHttpServer())
      .get('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(listBRes.body.items).toHaveLength(0);

    // Empresa B no puede asociar categoría de Empresa A
    await request(app.getHttpServer())
      .post('/api/v1/productos')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        nombre: 'Intento Cross Tenant',
        categoriaId,
        variantes: [
          {
            sku: `QUINUA-KG-${suffix}`, // Mismo SKU válido en otro tenant
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '1.00',
            precioVenta: '2.00',
            stockMinimo: '0',
          },
        ],
      })
      .expect(400);
  });
});
