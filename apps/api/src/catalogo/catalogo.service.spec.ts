import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { EstadoProducto, UnidadMedida } from '@saas-erp/shared';
import type { TenantContextService } from '../common/tenant/tenant-context.service';
import type { PrismaService } from '../prisma/prisma.service';
import { ProductosService } from './productos.service';

describe('ProductosService', () => {
  const empresaId = '11111111-1111-1111-1111-111111111111';

  const makeTenantContext = () =>
    ({
      getEmpresaId: jest.fn().mockReturnValue(empresaId),
    }) as unknown as TenantContextService;

  it('rejects duplicate SKUs within the same create payload', async () => {
    const prisma = {
      categoria: { findUnique: jest.fn() },
      variante: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const service = new ProductosService(prisma, makeTenantContext());

    await expect(
      service.create({
        nombre: 'Camisa Andina',
        esPiezaUnica: false,
        disponiblePos: true,
        disponibleWeb: false,
        estado: EstadoProducto.ACTIVO,
        variantes: [
          {
            sku: 'CAM-01',
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '20',
            precioVenta: '45',
            stockMinimo: '2',
            atributos: { talla: 'M' },
            activo: true,
          },
          {
            sku: 'cam-01',
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: '20',
            precioVenta: '45',
            stockMinimo: '2',
            atributos: { talla: 'L' },
            activo: true,
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects SKU already registered in the same tenant', async () => {
    const prisma = {
      categoria: { findUnique: jest.fn() },
      variante: {
        findMany: jest.fn().mockResolvedValue([{ sku: 'ARROZ-KG' }]),
      },
    } as unknown as PrismaService;

    const service = new ProductosService(prisma, makeTenantContext());

    await expect(
      service.create({
        nombre: 'Arroz Extra Granel',
        esPiezaUnica: false,
        disponiblePos: true,
        disponibleWeb: false,
        estado: EstadoProducto.ACTIVO,
        variantes: [
          {
            sku: 'ARROZ-KG',
            unidadMedida: UnidadMedida.KGM,
            permiteDecimales: true,
            precioCompra: '3.20',
            precioVenta: '4.50',
            stockMinimo: '5.500',
            atributos: {},
            activo: true,
          },
        ],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('creates bulk decimal product and formats Decimal fields cleanly', async () => {
    const now = new Date('2026-12-08T12:00:00.000Z');
    const createdRow = {
      id: 'prod-1',
      empresaId,
      categoriaId: 'cat-1',
      categoria: { id: 'cat-1', nombre: 'Abarrotes' },
      nombre: 'Quinua Orgánica',
      descripcion: 'Venta a granel',
      motivoIconografico: null,
      esPiezaUnica: false,
      disponiblePos: true,
      disponibleWeb: true,
      imagenUrl: null,
      estado: EstadoProducto.ACTIVO,
      createdAt: now,
      updatedAt: now,
      variantes: [
        {
          id: 'var-1',
          empresaId,
          productoId: 'prod-1',
          sku: 'QUINUA-KG',
          codigoBarras: '7750001112223',
          unidadMedida: UnidadMedida.KGM,
          permiteDecimales: true,
          precioCompra: { toString: () => '8.5' },
          precioVenta: { toString: () => '14.9' },
          stockMinimo: { toString: () => '2.500' },
          atributos: { origen: 'Puno', organico: true },
          activo: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    const tx = {
      producto: {
        create: jest.fn().mockResolvedValue({ id: 'prod-1' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(createdRow),
      },
      variante: {
        create: jest.fn().mockResolvedValue({ id: 'var-1' }),
      },
    };

    const prisma = {
      categoria: {
        findUnique: jest.fn().mockResolvedValue({ id: 'cat-1' }),
      },
      variante: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new ProductosService(prisma, makeTenantContext());
    const result = await service.create({
      nombre: 'Quinua Orgánica',
      descripcion: 'Venta a granel',
      categoriaId: 'cat-1',
      esPiezaUnica: false,
      disponiblePos: true,
      disponibleWeb: true,
      estado: EstadoProducto.ACTIVO,
      variantes: [
        {
          sku: 'QUINUA-KG',
          codigoBarras: '7750001112223',
          unidadMedida: UnidadMedida.KGM,
          permiteDecimales: true,
          precioCompra: '8.50',
          precioVenta: '14.90',
          stockMinimo: '2.500',
          atributos: { origen: 'Puno', organico: true },
          activo: true,
        },
      ],
    });

    expect(result.variantes[0].unidadMedida).toBe(UnidadMedida.KGM);
    expect(result.variantes[0].permiteDecimales).toBe(true);
    expect(result.variantes[0].precioCompra).toBe('8.50');
    expect(result.variantes[0].precioVenta).toBe('14.90');
    expect(result.variantes[0].stockMinimo).toBe('2.5');
    expect(result.variantes[0].atributos).toEqual({ origen: 'Puno', organico: true });
  });

  it('throws NotFoundException when archiving nonexistent product', async () => {
    const prisma = {
      producto: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const service = new ProductosService(prisma, makeTenantContext());
    await expect(
      service.updateEstado('missing-id', { estado: EstadoProducto.INACTIVO }),
    ).rejects.toThrow(NotFoundException);
  });
});
