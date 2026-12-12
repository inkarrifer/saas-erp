import {
  CodigoModulo,
  EstadoEmpresa,
  EstadoGeneral,
  MetodoPago,
  PrismaClient,
  RolUsuario,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordSeed = process.env.SEED_DEFAULT_PASSWORD || 'Demo1234!';
  const passwordHash = await bcrypt.hash(passwordSeed, 10);

  // 1. Planes base
  const planBasic = await prisma.plan.upsert({
    where: { codigo: 'BASIC_POS' },
    update: {
      nombre: 'Plan POS Básico',
      precioMensual: '49.00',
      maxSucursales: 1,
      maxUsuarios: 3,
      modulosBase: [
        CodigoModulo.POS_CORE,
        CodigoModulo.INVENTARIO_BASE,
        CodigoModulo.CAJA_TURNOS,
      ],
      activo: true,
    },
    create: {
      codigo: 'BASIC_POS',
      nombre: 'Plan POS Básico',
      precioMensual: '49.00',
      maxSucursales: 1,
      maxUsuarios: 3,
      modulosBase: [
        CodigoModulo.POS_CORE,
        CodigoModulo.INVENTARIO_BASE,
        CodigoModulo.CAJA_TURNOS,
      ],
      activo: true,
    },
  });

  const planPro = await prisma.plan.upsert({
    where: { codigo: 'PRO_ERP' },
    update: {
      nombre: 'Plan Pro Mini-ERP',
      precioMensual: '99.00',
      maxSucursales: 5,
      maxUsuarios: 15,
      modulosBase: [
        CodigoModulo.POS_CORE,
        CodigoModulo.INVENTARIO_BASE,
        CodigoModulo.CAJA_TURNOS,
        CodigoModulo.REPORTES_CORE,
        CodigoModulo.COMPRAS_KARDEX,
      ],
      activo: true,
    },
    create: {
      codigo: 'PRO_ERP',
      nombre: 'Plan Pro Mini-ERP',
      precioMensual: '99.00',
      maxSucursales: 5,
      maxUsuarios: 15,
      modulosBase: [
        CodigoModulo.POS_CORE,
        CodigoModulo.INVENTARIO_BASE,
        CodigoModulo.CAJA_TURNOS,
        CodigoModulo.REPORTES_CORE,
        CodigoModulo.COMPRAS_KARDEX,
      ],
      activo: true,
    },
  });

  // 2. SuperAdmin de plataforma
  await prisma.usuario.upsert({
    where: { email: 'superadmin@saas-erp.local' },
    update: {
      nombre: 'Super Administrador',
      rol: RolUsuario.SUPER_ADMIN,
      activo: true,
    },
    create: {
      email: 'superadmin@saas-erp.local',
      nombre: 'Super Administrador',
      passwordHash,
      rol: RolUsuario.SUPER_ADMIN,
      activo: true,
    },
  });

  // 3. Empresa Demo MYPE
  const empresaDemo = await prisma.empresa.upsert({
    where: { slug: 'demo-mype' },
    update: {
      nombre: 'Demo MYPE S.A.C.',
      ruc: '20601234567',
      estado: EstadoEmpresa.ACTIVA,
      planId: planPro.id,
    },
    create: {
      nombre: 'Demo MYPE S.A.C.',
      ruc: '20601234567',
      slug: 'demo-mype',
      estado: EstadoEmpresa.ACTIVA,
      planId: planPro.id,
    },
  });

  // 4. Módulos V1 activos para Empresa Demo
  const modulosV1 = [
    CodigoModulo.POS_CORE,
    CodigoModulo.INVENTARIO_BASE,
    CodigoModulo.CAJA_TURNOS,
    CodigoModulo.REPORTES_CORE,
  ];

  for (const modulo of modulosV1) {
    await prisma.empresaModulo.upsert({
      where: {
        empresaId_modulo: {
          empresaId: empresaDemo.id,
          modulo,
        },
      },
      update: { activo: true },
      create: {
        empresaId: empresaDemo.id,
        modulo,
        activo: true,
      },
    });
  }

  // 5. Configuración de Empresa Demo
  await prisma.configuracionEmpresa.upsert({
    where: { empresaId: empresaDemo.id },
    update: {
      razonSocial: 'DEMO MYPE S.A.C.',
      nombreComercial: 'Demo MYPE',
      ruc: '20601234567',
      direccionFiscal: 'Av. Principal 123, Lima',
      telefono: '999888777',
      colorPrimario: '#4f46e5',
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
      empresaId: empresaDemo.id,
      razonSocial: 'DEMO MYPE S.A.C.',
      nombreComercial: 'Demo MYPE',
      ruc: '20601234567',
      direccionFiscal: 'Av. Principal 123, Lima',
      telefono: '999888777',
      colorPrimario: '#4f46e5',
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

  // 6. Sucursales idempotentes
  let sucursalMatriz = await prisma.sucursal.findFirst({
    where: { empresaId: empresaDemo.id, esMatriz: true },
  });
  if (!sucursalMatriz) {
    sucursalMatriz = await prisma.sucursal.create({
      data: {
        empresaId: empresaDemo.id,
        nombre: 'Sucursal Principal (Matriz)',
        direccion: 'Av. Principal 123, Lima',
        esMatriz: true,
        estado: EstadoGeneral.ACTIVO,
      },
    });
  }

  let sucursalNorte = await prisma.sucursal.findFirst({
    where: { empresaId: empresaDemo.id, nombre: 'Sucursal Norte' },
  });
  if (!sucursalNorte) {
    sucursalNorte = await prisma.sucursal.create({
      data: {
        empresaId: empresaDemo.id,
        nombre: 'Sucursal Norte',
        direccion: 'Jr. Comercio 456, Lima Norte',
        esMatriz: false,
        estado: EstadoGeneral.ACTIVO,
      },
    });
  }

  // 7. Usuarios demo del tenant
  await prisma.usuario.upsert({
    where: { email: 'admin@demomype.local' },
    update: {
      empresaId: empresaDemo.id,
      nombre: 'Admin Demo MYPE',
      rol: RolUsuario.ADMIN,
      activo: true,
    },
    create: {
      empresaId: empresaDemo.id,
      nombre: 'Admin Demo MYPE',
      email: 'admin@demomype.local',
      passwordHash,
      rol: RolUsuario.ADMIN,
      activo: true,
    },
  });

  const cajeroDemo = await prisma.usuario.upsert({
    where: { email: 'cajero@demomype.local' },
    update: {
      empresaId: empresaDemo.id,
      nombre: 'Cajero Demo MYPE',
      rol: RolUsuario.CAJERO,
      activo: true,
    },
    create: {
      empresaId: empresaDemo.id,
      nombre: 'Cajero Demo MYPE',
      email: 'cajero@demomype.local',
      passwordHash,
      rol: RolUsuario.CAJERO,
      activo: true,
    },
  });

  // 8. Asignación dinámica multi-sucursal para cajero demo
  await prisma.usuarioSucursal.upsert({
    where: {
      usuarioId_sucursalId: {
        usuarioId: cajeroDemo.id,
        sucursalId: sucursalMatriz.id,
      },
    },
    update: { esPredeterminada: true },
    create: {
      empresaId: empresaDemo.id,
      usuarioId: cajeroDemo.id,
      sucursalId: sucursalMatriz.id,
      esPredeterminada: true,
    },
  });

  await prisma.usuarioSucursal.upsert({
    where: {
      usuarioId_sucursalId: {
        usuarioId: cajeroDemo.id,
        sucursalId: sucursalNorte.id,
      },
    },
    update: { esPredeterminada: false },
    create: {
      empresaId: empresaDemo.id,
      usuarioId: cajeroDemo.id,
      sucursalId: sucursalNorte.id,
      esPredeterminada: false,
    },
  });

  console.log(
    `Seed completado: planes (${planBasic.codigo}, ${planPro.codigo}), empresa ${empresaDemo.slug} con 2 sucursales y usuarios demo.`,
  );
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
