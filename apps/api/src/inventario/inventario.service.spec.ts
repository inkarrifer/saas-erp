import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EstadoProducto,
  TipoMovimientoInventario,
  UnidadMedida,
} from '@saas-erp/shared';
import type { TenantContextService } from '../common/tenant/tenant-context.service';
import type { PrismaService } from '../prisma/prisma.service';
import { InventarioService } from './inventario.service';

describe('InventarioService', () => {
  const empresaId = '11111111-1111-1111-1111-111111111111';
  const sucursalOrigenId = '22222222-2222-2222-2222-222222222222';
  const sucursalDestinoId = '33333333-3333-3333-3333-333333333333';
  const usuarioId = '44444444-4444-4444-4444-444444444444';

  const makeTenantContext = () =>
    ({
      getEmpresaId: jest.fn().mockReturnValue(empresaId),
      getSucursalId: jest.fn().mockReturnValue(sucursalOrigenId),
      getUsuarioId: jest.fn().mockReturnValue(usuarioId),
    }) as unknown as TenantContextService;

  it('rejects decimal quantity when variante.permiteDecimales is false', async () => {
    const prisma = {
      variante: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'var-1',
          sku: 'POLO-M',
          unidadMedida: UnidadMedida.NIU,
          permiteDecimales: false,
          precioCompra: new Prisma.Decimal('20.00'),
          activo: true,
          producto: { id: 'p-1', nombre: 'Polo', estado: EstadoProducto.ACTIVO },
        }),
      },
    } as unknown as PrismaService;

    const service = new InventarioService(prisma, makeTenantContext());

    await expect(
      service.registrarAjuste({
        varianteId: 'var-1',
        tipo: TipoMovimientoInventario.AJUSTE_POSITIVO,
        cantidad: '1.5',
        nota: 'Prueba decimal no permitido',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects AJUSTE_NEGATIVO when stock is insufficient', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'inv-1',
          varianteId: 'var-1',
          sucursalId: sucursalOrigenId,
          cantidad: new Prisma.Decimal('3.000'),
        },
      ]),
    };

    const prisma = {
      variante: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'var-1',
          sku: 'QUINUA-KG',
          unidadMedida: UnidadMedida.KGM,
          permiteDecimales: true,
          precioCompra: new Prisma.Decimal('8.00'),
          activo: true,
          producto: { id: 'p-1', nombre: 'Quinua', estado: EstadoProducto.ACTIVO },
        }),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new InventarioService(prisma, makeTenantContext());

    await expect(
      service.registrarAjuste({
        varianteId: 'var-1',
        tipo: TipoMovimientoInventario.AJUSTE_NEGATIVO,
        cantidad: '4.500',
        nota: 'Merma',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects SALDO_INICIAL if movements already exist', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'inv-1',
          varianteId: 'var-1',
          sucursalId: sucursalOrigenId,
          cantidad: new Prisma.Decimal('0.000'),
        },
      ]),
      movimientoInventario: {
        count: jest.fn().mockResolvedValue(2),
      },
    };

    const prisma = {
      variante: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'var-1',
          sku: 'SKU-1',
          unidadMedida: UnidadMedida.NIU,
          permiteDecimales: false,
          precioCompra: new Prisma.Decimal('10.00'),
          activo: true,
          producto: { id: 'p-1', nombre: 'Prod', estado: EstadoProducto.ACTIVO },
        }),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new InventarioService(prisma, makeTenantContext());

    await expect(
      service.registrarSaldoInicial({
        varianteId: 'var-1',
        cantidad: '10',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects transferring to the same active branch', async () => {
    const prisma = {} as unknown as PrismaService;
    const service = new InventarioService(prisma, makeTenantContext());

    await expect(
      service.transferirEntreSucursales({
        sucursalDestinoId: sucursalOrigenId,
        items: [{ varianteId: 'var-1', cantidad: '1' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('locks variants in ascending deterministic order during transfer', async () => {
    const varA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const varB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const lockOrder: string[] = [];

    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockImplementation((query: Prisma.Sql) => {
        const vals = query.values;
        const vId = String(vals[1]);
        const sId = String(vals[2]);
        lockOrder.push(`${vId}:${sId}`);
        return Promise.resolve([
          {
            id: `inv-${vId}-${sId}`,
            varianteId: vId,
            sucursalId: sId,
            cantidad: new Prisma.Decimal('10.000'),
          },
        ]);
      }),
      inventario: {
        update: jest.fn().mockResolvedValue({}),
      },
      movimientoInventario: {
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: `mov-${data.varianteId}-${data.tipo}`,
            empresaId,
            varianteId: data.varianteId,
            sucursalId: data.sucursalId,
            usuarioId,
            tipo: data.tipo,
            cantidadDelta: data.cantidadDelta,
            stockAnterior: data.stockAnterior,
            stockNuevo: data.stockNuevo,
            costoUnitario: data.costoUnitario,
            referenciaId: data.referenciaId,
            nota: data.nota,
            createdAt: new Date('2026-12-08T12:00:00Z'),
            variante: {
              sku: data.varianteId === varA ? 'SKU-A' : 'SKU-B',
              unidadMedida: UnidadMedida.NIU,
              producto: { id: 'p-1', nombre: 'Prod' },
            },
            sucursal: { nombre: 'Sucursal' },
            usuario: { nombre: 'Admin' },
          }),
        ),
      },
    };

    const prisma = {
      sucursal: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ id: sucursalOrigenId, nombre: 'Matriz' })
          .mockResolvedValueOnce({ id: sucursalDestinoId, nombre: 'Norte' }),
      },
      variante: {
        findUnique: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve({
            id: where.id,
            sku: where.id === varA ? 'SKU-A' : 'SKU-B',
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: new Prisma.Decimal('5.00'),
            activo: true,
            producto: { id: 'p-1', nombre: 'Prod', estado: EstadoProducto.ACTIVO },
          }),
        ),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new InventarioService(prisma, makeTenantContext());

    // Pasamos varB antes que varA para comprobar ordenamiento ascendente de bloqueos
    const res = await service.transferirEntreSucursales({
      sucursalDestinoId,
      items: [
        { varianteId: varB, cantidad: '2' },
        { varianteId: varA, cantidad: '3' },
      ],
    });

    expect(res.totalItems).toBe(2);
    expect(lockOrder).toEqual([
      `${varA}:${sucursalOrigenId}`,
      `${varA}:${sucursalDestinoId}`,
      `${varB}:${sucursalOrigenId}`,
      `${varB}:${sucursalDestinoId}`,
    ]);
  });
});
