import {
  CodigoModulo,
  EstadoCaja,
  EstadoEmpresa,
  EstadoGeneral,
  EstadoProducto,
  EstadoSincronizacion,
  EstadoVenta,
  MetodoPago,
  Prisma,
  PrismaClient,
  RolUsuario,
  TipoComprobante,
  TipoDocumentoIdentidad,
  TipoMovimientoInventario,
  UnidadMedida,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

interface SeedVariantInput {
  sku: string;
  codigoBarras?: string;
  unidadMedida: UnidadMedida;
  permiteDecimales: boolean;
  precioCompra: string;
  precioVenta: string;
  stockMinimo: string;
  atributos: Record<string, string>;
  stockMatriz: string;
  stockNorte: string;
}

interface SeedProductInput {
  categoria: string;
  nombre: string;
  descripcion: string;
  variantes: SeedVariantInput[];
}

const CATEGORIAS_DEMO = [
  { nombre: 'Bebidas', descripcion: 'Gaseosas, aguas, jugos y rehidratantes' },
  { nombre: 'Abarrotes', descripcion: 'Productos de primera necesidad y despensa' },
  { nombre: 'Lácteos', descripcion: 'Leches, yogures y derivados' },
  { nombre: 'Limpieza', descripcion: 'Detergentes, lejías y cuidado del hogar' },
  { nombre: 'Snacks', descripcion: 'Galletas, chocolates y bocaditos' },
];

const PRODUCTOS_DEMO: SeedProductInput[] = [
  {
    categoria: 'Bebidas',
    nombre: 'Inca Kola',
    descripcion: 'Bebida gaseosa sabor original',
    variantes: [
      {
        sku: 'BEB-INK-500',
        codigoBarras: '7750182001011',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '2.10',
        precioVenta: '3.00',
        stockMinimo: '12.000',
        atributos: { Presentacion: '500 ml' },
        stockMatriz: '48.000',
        stockNorte: '24.000',
      },
      {
        sku: 'BEB-INK-1500',
        codigoBarras: '7750182001028',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '5.40',
        precioVenta: '7.50',
        stockMinimo: '6.000',
        atributos: { Presentacion: '1.5 L' },
        stockMatriz: '18.000',
        stockNorte: '10.000',
      },
    ],
  },
  {
    categoria: 'Bebidas',
    nombre: 'Agua San Mateo Sin Gas 600 ml',
    descripcion: 'Agua mineral natural de manantial',
    variantes: [
      {
        sku: 'BEB-SMT-600',
        codigoBarras: '7750182002018',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '1.20',
        precioVenta: '2.00',
        stockMinimo: '12.000',
        atributos: { Presentacion: '600 ml' },
        stockMatriz: '36.000',
        stockNorte: '20.000',
      },
    ],
  },
  {
    categoria: 'Bebidas',
    nombre: 'Sporade Tropical 500 ml',
    descripcion: 'Bebida rehidratante sabor frutas tropicales',
    variantes: [
      {
        sku: 'BEB-SPO-500',
        codigoBarras: '7750885012345',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '2.00',
        precioVenta: '3.00',
        stockMinimo: '8.000',
        atributos: {},
        stockMatriz: '15.000',
        stockNorte: '5.000',
      },
    ],
  },
  {
    categoria: 'Abarrotes',
    nombre: 'Arroz Costeño Extra (A Granel)',
    descripcion: 'Arroz superior seleccionado por kilogramo',
    variantes: [
      {
        sku: 'ABA-ARR-KG',
        codigoBarras: '7750101000115',
        unidadMedida: UnidadMedida.KGM,
        permiteDecimales: true,
        precioCompra: '3.60',
        precioVenta: '4.80',
        stockMinimo: '10.000',
        atributos: { Venta: 'Por Kg' },
        stockMatriz: '42.500',
        stockNorte: '25.000',
      },
    ],
  },
  {
    categoria: 'Abarrotes',
    nombre: 'Azúcar Rubia Paramonga (A Granel)',
    descripcion: 'Azúcar rubia doméstica por kilogramo',
    variantes: [
      {
        sku: 'ABA-AZU-KG',
        codigoBarras: '7750101000221',
        unidadMedida: UnidadMedida.KGM,
        permiteDecimales: true,
        precioCompra: '3.20',
        precioVenta: '4.20',
        stockMinimo: '10.000',
        atributos: { Venta: 'Por Kg' },
        stockMatriz: '30.000',
        stockNorte: '8.000',
      },
    ],
  },
  {
    categoria: 'Abarrotes',
    nombre: 'Aceite Primor Clásico 900 ml',
    descripcion: 'Aceite vegetal 100% puro',
    variantes: [
      {
        sku: 'ABA-ACE-900',
        codigoBarras: '7750243004129',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '7.50',
        precioVenta: '9.50',
        stockMinimo: '6.000',
        atributos: {},
        stockMatriz: '22.000',
        stockNorte: '14.000',
      },
    ],
  },
  {
    categoria: 'Abarrotes',
    nombre: 'Fideos Don Vittorio Tallarín 500 g',
    descripcion: 'Pasta de sémola de trigo',
    variantes: [
      {
        sku: 'ABA-FID-500',
        codigoBarras: '7750243005119',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '2.50',
        precioVenta: '3.50',
        stockMinimo: '10.000',
        atributos: {},
        stockMatriz: '28.000',
        stockNorte: '16.000',
      },
    ],
  },
  {
    categoria: 'Abarrotes',
    nombre: 'Atún Florida Filete en Aceite 170 g',
    descripcion: 'Conserva de filete de atún',
    variantes: [
      {
        sku: 'ABA-ATU-170',
        codigoBarras: '7751271011204',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '4.60',
        precioVenta: '6.20',
        stockMinimo: '8.000',
        atributos: {},
        stockMatriz: '20.000',
        stockNorte: '12.000',
      },
    ],
  },
  {
    categoria: 'Lácteos',
    nombre: 'Leche Gloria Evaporada Azul 400 g',
    descripcion: 'Leche evaporada entera lata',
    variantes: [
      {
        sku: 'LAC-GLO-400',
        codigoBarras: '7751271001014',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '3.40',
        precioVenta: '4.30',
        stockMinimo: '12.000',
        atributos: {},
        stockMatriz: '40.000',
        stockNorte: '24.000',
      },
    ],
  },
  {
    categoria: 'Lácteos',
    nombre: 'Yogurt Gloria Fresa 1 kg',
    descripcion: 'Yogurt bebible sabor fresa',
    variantes: [
      {
        sku: 'LAC-YOG-1KG',
        codigoBarras: '7751271004503',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '5.50',
        precioVenta: '7.20',
        stockMinimo: '5.000',
        atributos: { Sabor: 'Fresa' },
        stockMatriz: '10.000',
        stockNorte: '6.000',
      },
    ],
  },
  {
    categoria: 'Limpieza',
    nombre: 'Detergente Bolívar Floral',
    descripcion: 'Detergente en polvo con partículas activas',
    variantes: [
      {
        sku: 'LIM-BOL-450',
        codigoBarras: '7750243011011',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '4.20',
        precioVenta: '5.50',
        stockMinimo: '6.000',
        atributos: { Peso: '450 g' },
        stockMatriz: '16.000',
        stockNorte: '9.000',
      },
      {
        sku: 'LIM-BOL-900',
        codigoBarras: '7750243011028',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '8.00',
        precioVenta: '10.50',
        stockMinimo: '4.000',
        atributos: { Peso: '900 g' },
        stockMatriz: '12.000',
        stockNorte: '4.000',
      },
    ],
  },
  {
    categoria: 'Limpieza',
    nombre: 'Lejía Clorox Tradicional 1 L',
    descripcion: 'Desinfectante multiusos',
    variantes: [
      {
        sku: 'LIM-CLO-1L',
        codigoBarras: '7750670001017',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '3.10',
        precioVenta: '4.50',
        stockMinimo: '6.000',
        atributos: {},
        stockMatriz: '14.000',
        stockNorte: '10.000',
      },
    ],
  },
  {
    categoria: 'Snacks',
    nombre: 'Galleta Oreo Original 108 g',
    descripcion: 'Galleta de chocolate rellena de crema',
    variantes: [
      {
        sku: 'SNK-ORE-108',
        codigoBarras: '7622210615015',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '1.80',
        precioVenta: '2.50',
        stockMinimo: '10.000',
        atributos: {},
        stockMatriz: '30.000',
        stockNorte: '18.000',
      },
    ],
  },
  {
    categoria: 'Snacks',
    nombre: 'Chocolate Sublime Clásico 30 g',
    descripcion: 'Chocolate con leche y maní',
    variantes: [
      {
        sku: 'SNK-SUB-30',
        codigoBarras: '7750106001124',
        unidadMedida: UnidadMedida.NIU,
        permiteDecimales: false,
        precioCompra: '1.40',
        precioVenta: '2.00',
        stockMinimo: '12.000',
        atributos: {},
        stockMatriz: '36.000',
        stockNorte: '20.000',
      },
    ],
  },
];

const CLIENTES_DEMO = [
  {
    tipoDocumento: TipoDocumentoIdentidad.DNI,
    numeroDocumento: '45678912',
    nombres: 'María Elena',
    apellidos: 'Quispe Huamán',
    telefono: '987654321',
    email: 'maria.quispe@ejemplo.pe',
    direccion: 'Av. Los Próceres 240, Lima',
  },
  {
    tipoDocumento: TipoDocumentoIdentidad.DNI,
    numeroDocumento: '71234568',
    nombres: 'Carlos Alberto',
    apellidos: 'Mendoza Paredes',
    telefono: '991223344',
    direccion: 'Jr. Unión 512, Lima',
  },
  {
    tipoDocumento: TipoDocumentoIdentidad.RUC,
    numeroDocumento: '20554433221',
    nombres: 'Restaurante El Buen Sabor S.A.C.',
    telefono: '014455667',
    email: 'compras@buensabor.pe',
    direccion: 'Av. Arequipa 1280, Lince',
  },
  {
    tipoDocumento: TipoDocumentoIdentidad.RUC,
    numeroDocumento: '10443322119',
    nombres: 'Bodega San José E.I.R.L.',
    telefono: '955667788',
    direccion: 'Mz B Lt 14 Urb. Las Flores',
  },
];

const DEMO_SALE_CLIENT_UUIDS = [
  'demo-seed-venta-01',
  'demo-seed-venta-02',
  'demo-seed-venta-03',
  'demo-seed-venta-04',
  'demo-seed-venta-05',
];

async function cleanupAccidentalDemoInDemoMype() {
  const demoMype = await prisma.empresa.findUnique({
    where: { slug: 'demo-mype' },
  });
  if (!demoMype) return;

  const skus = PRODUCTOS_DEMO.flatMap((p) => p.variantes.map((v) => v.sku));
  const docs = CLIENTES_DEMO.map((c) => c.numeroDocumento);

  await prisma.venta.deleteMany({
    where: {
      empresaId: demoMype.id,
      clientUuid: { in: DEMO_SALE_CLIENT_UUIDS },
    },
  });

  await prisma.cajaTurno.deleteMany({
    where: {
      empresaId: demoMype.id,
      observaciones: 'Turno demo seed (cierre histórico)',
    },
  });

  await prisma.cliente.deleteMany({
    where: {
      empresaId: demoMype.id,
      numeroDocumento: { in: docs },
    },
  });

  const seededVars = await prisma.variante.findMany({
    where: { empresaId: demoMype.id, sku: { in: skus } },
    select: { id: true, productoId: true },
  });

  if (seededVars.length > 0) {
    const prodIds = [...new Set(seededVars.map((v) => v.productoId))];
    await prisma.producto.deleteMany({
      where: { empresaId: demoMype.id, id: { in: prodIds } },
    });
  }

  for (const cat of CATEGORIAS_DEMO) {
    const foundCat = await prisma.categoria.findUnique({
      where: { empresaId_nombre: { empresaId: demoMype.id, nombre: cat.nombre } },
      include: { _count: { select: { productos: true } } },
    });
    if (foundCat && foundCat._count.productos === 0) {
      await prisma.categoria.delete({ where: { id: foundCat.id } });
    }
  }
}

async function main() {
  // Limpia cualquier dato sembrado previamente en demo-mype para mantener ese tenant intacto
  await cleanupAccidentalDemoInDemoMype();

  const planPro = await prisma.plan.findUnique({ where: { codigo: 'PRO_ERP' } });
  if (!planPro) {
    throw new Error(
      'No existe el plan PRO_ERP. Ejecuta primero `pnpm --filter @saas-erp/api prisma:seed`.',
    );
  }

  const passwordSeed = process.env.SEED_DEFAULT_PASSWORD || 'Demo1234!';
  const passwordHash = await bcrypt.hash(passwordSeed, 10);

  // 1. Tenant QA independiente ("bodega-qa")
  const empresa = await prisma.empresa.upsert({
    where: { slug: 'bodega-qa' },
    update: {
      nombre: 'Bodega & Minimarket QA S.A.C.',
      ruc: '20609988776',
      estado: EstadoEmpresa.ACTIVA,
      planId: planPro.id,
    },
    create: {
      nombre: 'Bodega & Minimarket QA S.A.C.',
      ruc: '20609988776',
      slug: 'bodega-qa',
      estado: EstadoEmpresa.ACTIVA,
      planId: planPro.id,
    },
  });

  const modulosV1 = [
    CodigoModulo.POS_CORE,
    CodigoModulo.INVENTARIO_BASE,
    CodigoModulo.CAJA_TURNOS,
    CodigoModulo.REPORTES_CORE,
  ];
  for (const modulo of modulosV1) {
    await prisma.empresaModulo.upsert({
      where: { empresaId_modulo: { empresaId: empresa.id, modulo } },
      update: { activo: true },
      create: { empresaId: empresa.id, modulo, activo: true },
    });
  }

  await prisma.configuracionEmpresa.upsert({
    where: { empresaId: empresa.id },
    update: {
      razonSocial: 'BODEGA & MINIMARKET QA S.A.C.',
      nombreComercial: 'Bodega QA',
      ruc: '20609988776',
      direccionFiscal: 'Av. El Sol 450, Lima',
      telefono: '988777666',
      colorPrimario: '#0f766e',
      monedaSimbolo: 'S/',
      igvPorcentaje: '18.00',
      limiteDescuentoCajero: '60.00',
      permitirVentaRapidaComodin: true,
      metodosPagoActivos: [
        MetodoPago.EFECTIVO,
        MetodoPago.TARJETA,
        MetodoPago.YAPE,
        MetodoPago.PLIN,
      ],
    },
    create: {
      empresaId: empresa.id,
      razonSocial: 'BODEGA & MINIMARKET QA S.A.C.',
      nombreComercial: 'Bodega QA',
      ruc: '20609988776',
      direccionFiscal: 'Av. El Sol 450, Lima',
      telefono: '988777666',
      colorPrimario: '#0f766e',
      monedaSimbolo: 'S/',
      igvPorcentaje: '18.00',
      limiteDescuentoCajero: '60.00',
      permitirVentaRapidaComodin: true,
      metodosPagoActivos: [
        MetodoPago.EFECTIVO,
        MetodoPago.TARJETA,
        MetodoPago.YAPE,
        MetodoPago.PLIN,
      ],
    },
  });

  // 2. Sucursales QA
  let sucursalMatriz = await prisma.sucursal.findFirst({
    where: { empresaId: empresa.id, esMatriz: true },
  });
  if (!sucursalMatriz) {
    sucursalMatriz = await prisma.sucursal.create({
      data: {
        empresaId: empresa.id,
        nombre: 'Tienda Central QA',
        direccion: 'Av. El Sol 450, Lima',
        esMatriz: true,
        estado: EstadoGeneral.ACTIVO,
      },
    });
  }

  let sucursalNorte = await prisma.sucursal.findFirst({
    where: { empresaId: empresa.id, nombre: 'Sucursal Norte QA' },
  });
  if (!sucursalNorte) {
    sucursalNorte = await prisma.sucursal.create({
      data: {
        empresaId: empresa.id,
        nombre: 'Sucursal Norte QA',
        direccion: 'Av. Túpac Amaru 820, Lima Norte',
        esMatriz: false,
        estado: EstadoGeneral.ACTIVO,
      },
    });
  }

  // 3. Usuarios QA (Admin, Cajero, Almacenero)
  const adminUser = await prisma.usuario.upsert({
    where: { email: 'admin@bodegaqa.local' },
    update: {
      empresaId: empresa.id,
      nombre: 'Admin Bodega QA',
      rol: RolUsuario.ADMIN,
      activo: true,
    },
    create: {
      empresaId: empresa.id,
      nombre: 'Admin Bodega QA',
      email: 'admin@bodegaqa.local',
      passwordHash,
      rol: RolUsuario.ADMIN,
      activo: true,
    },
  });

  const cajeroUser = await prisma.usuario.upsert({
    where: { email: 'cajero@bodegaqa.local' },
    update: {
      empresaId: empresa.id,
      nombre: 'Cajero Bodega QA',
      rol: RolUsuario.CAJERO,
      activo: true,
    },
    create: {
      empresaId: empresa.id,
      nombre: 'Cajero Bodega QA',
      email: 'cajero@bodegaqa.local',
      passwordHash,
      rol: RolUsuario.CAJERO,
      activo: true,
    },
  });

  const almaceneroUser = await prisma.usuario.upsert({
    where: { email: 'almacenero@bodegaqa.local' },
    update: {
      empresaId: empresa.id,
      nombre: 'Almacenero Bodega QA',
      rol: RolUsuario.ALMACENERO,
      activo: true,
    },
    create: {
      empresaId: empresa.id,
      nombre: 'Almacenero Bodega QA',
      email: 'almacenero@bodegaqa.local',
      passwordHash,
      rol: RolUsuario.ALMACENERO,
      activo: true,
    },
  });

  for (const assign of [
    { usuarioId: cajeroUser.id, sucursalId: sucursalMatriz.id, pred: true },
    { usuarioId: cajeroUser.id, sucursalId: sucursalNorte.id, pred: false },
    { usuarioId: almaceneroUser.id, sucursalId: sucursalMatriz.id, pred: true },
    { usuarioId: almaceneroUser.id, sucursalId: sucursalNorte.id, pred: false },
  ]) {
    await prisma.usuarioSucursal.upsert({
      where: {
        usuarioId_sucursalId: {
          usuarioId: assign.usuarioId,
          sucursalId: assign.sucursalId,
        },
      },
      update: { esPredeterminada: assign.pred },
      create: {
        empresaId: empresa.id,
        usuarioId: assign.usuarioId,
        sucursalId: assign.sucursalId,
        esPredeterminada: assign.pred,
      },
    });
  }

  // 4. Categorías idempotentes
  const categoriaMap = new Map<string, string>();
  for (const cat of CATEGORIAS_DEMO) {
    const row = await prisma.categoria.upsert({
      where: {
        empresaId_nombre: { empresaId: empresa.id, nombre: cat.nombre },
      },
      update: { descripcion: cat.descripcion },
      create: {
        empresaId: empresa.id,
        nombre: cat.nombre,
        descripcion: cat.descripcion,
      },
    });
    categoriaMap.set(cat.nombre, row.id);
  }

  // 5. Productos, Variantes, Inventario y Kardex SALDO_INICIAL
  const varianteBySku = new Map<
    string,
    {
      id: string;
      nombre: string;
      sku: string;
      precioVenta: Prisma.Decimal;
      precioCompra: Prisma.Decimal;
    }
  >();
  let productosCreados = 0;

  for (const prodInput of PRODUCTOS_DEMO) {
    const firstSku = prodInput.variantes[0].sku;
    const existingFirstVar = await prisma.variante.findUnique({
      where: { empresaId_sku: { empresaId: empresa.id, sku: firstSku } },
    });

    let productoId: string;
    if (existingFirstVar) {
      productoId = existingFirstVar.productoId;
    } else {
      const createdProd = await prisma.producto.create({
        data: {
          empresaId: empresa.id,
          categoriaId: categoriaMap.get(prodInput.categoria) ?? null,
          nombre: prodInput.nombre,
          descripcion: prodInput.descripcion,
          disponiblePos: true,
          estado: EstadoProducto.ACTIVO,
        },
      });
      productoId = createdProd.id;
      productosCreados++;
    }

    for (const vInput of prodInput.variantes) {
      const variante = await prisma.variante.upsert({
        where: { empresaId_sku: { empresaId: empresa.id, sku: vInput.sku } },
        update: {
          codigoBarras: vInput.codigoBarras ?? null,
          unidadMedida: vInput.unidadMedida,
          permiteDecimales: vInput.permiteDecimales,
          precioCompra: vInput.precioCompra,
          precioVenta: vInput.precioVenta,
          stockMinimo: vInput.stockMinimo,
          atributos: vInput.atributos,
        },
        create: {
          empresaId: empresa.id,
          productoId,
          sku: vInput.sku,
          codigoBarras: vInput.codigoBarras ?? null,
          unidadMedida: vInput.unidadMedida,
          permiteDecimales: vInput.permiteDecimales,
          precioCompra: vInput.precioCompra,
          precioVenta: vInput.precioVenta,
          stockMinimo: vInput.stockMinimo,
          atributos: vInput.atributos,
          activo: true,
        },
      });

      varianteBySku.set(vInput.sku, {
        id: variante.id,
        nombre: prodInput.nombre,
        sku: vInput.sku,
        precioVenta: variante.precioVenta,
        precioCompra: variante.precioCompra,
      });

      for (const target of [
        { sucursalId: sucursalMatriz.id, stock: vInput.stockMatriz },
        { sucursalId: sucursalNorte.id, stock: vInput.stockNorte },
      ]) {
        const invExists = await prisma.inventario.findUnique({
          where: {
            varianteId_sucursalId: {
              varianteId: variante.id,
              sucursalId: target.sucursalId,
            },
          },
        });
        if (!invExists) {
          await prisma.$transaction(async (tx) => {
            await tx.inventario.create({
              data: {
                empresaId: empresa.id,
                varianteId: variante.id,
                sucursalId: target.sucursalId,
                cantidad: target.stock,
              },
            });
            await tx.movimientoInventario.create({
              data: {
                empresaId: empresa.id,
                varianteId: variante.id,
                sucursalId: target.sucursalId,
                usuarioId: adminUser.id,
                tipo: TipoMovimientoInventario.SALDO_INICIAL,
                cantidadDelta: target.stock,
                stockAnterior: '0.000',
                stockNuevo: target.stock,
                costoUnitario: vInput.precioCompra,
                nota: 'Carga inicial seed-demo QA',
              },
            });
          });
        }
      }
    }
  }

  // 6. Clientes idempotentes
  const clientesIds: string[] = [];
  for (const cli of CLIENTES_DEMO) {
    const saved = await prisma.cliente.upsert({
      where: {
        empresaId_numeroDocumento: {
          empresaId: empresa.id,
          numeroDocumento: cli.numeroDocumento,
        },
      },
      update: {
        nombres: cli.nombres,
        apellidos: cli.apellidos ?? null,
        telefono: cli.telefono ?? null,
        email: cli.email ?? null,
        direccion: cli.direccion ?? null,
      },
      create: {
        empresaId: empresa.id,
        tipoDocumento: cli.tipoDocumento,
        numeroDocumento: cli.numeroDocumento,
        nombres: cli.nombres,
        apellidos: cli.apellidos ?? null,
        telefono: cli.telefono ?? null,
        email: cli.email ?? null,
        direccion: cli.direccion ?? null,
      },
    });
    clientesIds.push(saved.id);
  }

  // 7. Turno histórico cerrado + Ventas demo recientes
  const demoShiftObs = 'Turno demo seed (cierre histórico)';
  let closedShift = await prisma.cajaTurno.findFirst({
    where: {
      empresaId: empresa.id,
      sucursalId: sucursalMatriz.id,
      observaciones: demoShiftObs,
    },
  });

  const sampleSalesSpec: Array<{
    clientUuid: string;
    hoursAgo: number;
    tipoComprobante: TipoComprobante;
    numeroComprobante: string;
    clienteIdx: number | null;
    items: Array<{ sku: string; qty: string }>;
    metodoPago: MetodoPago;
  }> = [
    {
      clientUuid: 'demo-seed-venta-01',
      hoursAgo: 26,
      tipoComprobante: TipoComprobante.TICKET,
      numeroComprobante: 'TK-QA-0001',
      clienteIdx: null,
      items: [
        { sku: 'BEB-INK-1500', qty: '2.000' },
        { sku: 'SNK-ORE-108', qty: '3.000' },
      ],
      metodoPago: MetodoPago.EFECTIVO,
    },
    {
      clientUuid: 'demo-seed-venta-02',
      hoursAgo: 24,
      tipoComprobante: TipoComprobante.BOLETA,
      numeroComprobante: 'B001-QA-0002',
      clienteIdx: 0,
      items: [
        { sku: 'ABA-ARR-KG', qty: '2.500' },
        { sku: 'ABA-ACE-900', qty: '1.000' },
        { sku: 'LAC-GLO-400', qty: '3.000' },
      ],
      metodoPago: MetodoPago.YAPE,
    },
    {
      clientUuid: 'demo-seed-venta-03',
      hoursAgo: 20,
      tipoComprobante: TipoComprobante.FACTURA,
      numeroComprobante: 'F001-QA-0003',
      clienteIdx: 2,
      items: [
        { sku: 'ABA-ARR-KG', qty: '10.000' },
        { sku: 'ABA-AZU-KG', qty: '5.000' },
        { sku: 'LIM-BOL-900', qty: '2.000' },
      ],
      metodoPago: MetodoPago.TARJETA,
    },
    {
      clientUuid: 'demo-seed-venta-04',
      hoursAgo: 5,
      tipoComprobante: TipoComprobante.TICKET,
      numeroComprobante: 'TK-QA-0004',
      clienteIdx: 1,
      items: [
        { sku: 'BEB-INK-500', qty: '4.000' },
        { sku: 'SNK-SUB-30', qty: '2.000' },
      ],
      metodoPago: MetodoPago.PLIN,
    },
    {
      clientUuid: 'demo-seed-venta-05',
      hoursAgo: 2,
      tipoComprobante: TipoComprobante.TICKET,
      numeroComprobante: 'TK-QA-0005',
      clienteIdx: null,
      items: [
        { sku: 'LAC-YOG-1KG', qty: '1.000' },
        { sku: 'ABA-ATU-170', qty: '2.000' },
        { sku: 'ABA-FID-500', qty: '2.000' },
      ],
      metodoPago: MetodoPago.EFECTIVO,
    },
  ];

  if (!closedShift) {
    const yesterdayStart = new Date(Date.now() - 28 * 3600 * 1000);
    const yesterdayEnd = new Date(Date.now() - 18 * 3600 * 1000);
    closedShift = await prisma.cajaTurno.create({
      data: {
        empresaId: empresa.id,
        sucursalId: sucursalMatriz.id,
        usuarioAperturaId: adminUser.id,
        usuarioCierreId: adminUser.id,
        estado: EstadoCaja.CERRADA,
        montoInicial: '100.00',
        fechaApertura: yesterdayStart,
        fechaCierre: yesterdayEnd,
        totalEfectivoSistema: '0.00',
        totalDigitalSistema: '0.00',
        montoCalculadoSistema: '100.00',
        efectivoRealCaja: '100.00',
        diferencia: '0.00',
        observaciones: demoShiftObs,
      },
    });
  }

  let ventasCreadas = 0;
  let turnoEfectivoAdd = new Prisma.Decimal(0);
  let turnoDigitalAdd = new Prisma.Decimal(0);

  for (const spec of sampleSalesSpec) {
    const existingSale = await prisma.venta.findUnique({
      where: {
        empresaId_clientUuid: {
          empresaId: empresa.id,
          clientUuid: spec.clientUuid,
        },
      },
    });
    if (existingSale) continue;

    let totalVenta = new Prisma.Decimal(0);
    const detallesData = spec.items.map((it) => {
      const v = varianteBySku.get(it.sku);
      if (!v) throw new Error(`SKU no encontrado en seed-demo: ${it.sku}`);
      const qtyDec = new Prisma.Decimal(it.qty);
      const lineSub = v.precioVenta.mul(qtyDec).toDecimalPlaces(2);
      totalVenta = totalVenta.add(lineSub);
      return {
        varianteId: v.id,
        skuSnapshot: v.sku,
        nombreSnapshot: v.nombre,
        esComodin: false,
        cantidad: qtyDec,
        precioUnitario: v.precioVenta,
        costoUnitarioSnap: v.precioCompra,
        subtotal: lineSub,
      };
    });

    const subtotal = totalVenta.div(new Prisma.Decimal('1.18')).toDecimalPlaces(2);
    const igv = totalVenta.sub(subtotal);
    const fechaEmision = new Date(Date.now() - spec.hoursAgo * 3600 * 1000);

    await prisma.venta.create({
      data: {
        empresaId: empresa.id,
        sucursalId: sucursalMatriz.id,
        cajaTurnoId: closedShift.id,
        usuarioId: adminUser.id,
        clienteId:
          spec.clienteIdx !== null ? clientesIds[spec.clienteIdx] : null,
        clientUuid: spec.clientUuid,
        tipoComprobante: spec.tipoComprobante,
        numeroComprobante: spec.numeroComprobante,
        subtotal,
        descuento: '0.00',
        igv,
        totalVenta,
        estado: EstadoVenta.COMPLETADA,
        estadoSincronizacion: EstadoSincronizacion.COMPLETADO,
        fechaEmision,
        fechaEmisionLocal: fechaEmision,
        detalles: { create: detallesData },
        pagos: {
          create: [
            {
              metodoPago: spec.metodoPago,
              monto: totalVenta,
            },
          ],
        },
      },
    });

    if (spec.metodoPago === MetodoPago.EFECTIVO) {
      turnoEfectivoAdd = turnoEfectivoAdd.add(totalVenta);
    } else {
      turnoDigitalAdd = turnoDigitalAdd.add(totalVenta);
    }
    ventasCreadas++;
  }

  if (ventasCreadas > 0) {
    const newEfectivo = closedShift.totalEfectivoSistema.add(turnoEfectivoAdd);
    const newDigital = closedShift.totalDigitalSistema.add(turnoDigitalAdd);
    const newCalc = closedShift.montoInicial.add(newEfectivo);
    await prisma.cajaTurno.update({
      where: { id: closedShift.id },
      data: {
        totalEfectivoSistema: newEfectivo,
        totalDigitalSistema: newDigital,
        montoCalculadoSistema: newCalc,
        efectivoRealCaja: newCalc,
        diferencia: '0.00',
      },
    });
  }

  console.log(
    `Seed QA completado para tenant "${empresa.slug}": 2 sucursales, 3 usuarios, ${CATEGORIAS_DEMO.length} categorías, ${productosCreados} productos nuevos (${varianteBySku.size} variantes totales), ${CLIENTES_DEMO.length} clientes, ${ventasCreadas} ventas demo nuevas.`,
  );
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed-demo:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
