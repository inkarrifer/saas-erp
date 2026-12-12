import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EstadoProducto,
  MetodoPago,
  PERMISSIONS,
  TipoComprobante,
  UnidadMedida,
} from '@saas-erp/shared';
import type { TenantContextService } from '../common/tenant/tenant-context.service';
import type { PrismaService } from '../prisma/prisma.service';
import { VentasService } from './ventas.service';

describe('VentasService', () => {
  const empresaId = '11111111-1111-1111-1111-111111111111';
  const sucursalId = '22222222-2222-2222-2222-222222222222';
  const usuarioId = '33333333-3333-3333-3333-333333333333';

  const makeTenantContext = (perms: string[] = [PERMISSIONS.POS_VENDER]) =>
    ({
      getEmpresaId: jest.fn().mockReturnValue(empresaId),
      getSucursalId: jest.fn().mockReturnValue(sucursalId),
      getUsuarioId: jest.fn().mockReturnValue(usuarioId),
      getStore: jest.fn().mockReturnValue({
        requestId: 'req-1',
        permisosEfectivos: new Set(perms),
      }),
    }) as unknown as TenantContextService;

  it('rejects sale when user has no ABIERTA CajaTurno in branch', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new VentasService(prisma, makeTenantContext());

    await expect(
      service.create({
        tipoComprobante: TipoComprobante.TICKET,
        items: [{ esComodin: false, varianteId: 'v-1', cantidad: '1' }],
        descuentoTipo: 'MONTO',
        descuentoValor: '0',
        pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '10.00' }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects comodín item when permitirVentaRapidaComodin is false', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'caja-1' }]),
      configuracionEmpresa: {
        findUnique: jest.fn().mockResolvedValue({
          igvPorcentaje: new Prisma.Decimal('18.00'),
          limiteDescuentoCajero: new Prisma.Decimal('60.00'),
          requiereAutorizacionDescuento: false,
          permitirStockNegativo: false,
          permitirVentaRapidaComodin: false,
          metodosPagoActivos: [MetodoPago.EFECTIVO],
        }),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new VentasService(
      prisma,
      makeTenantContext([PERMISSIONS.POS_VENDER, PERMISSIONS.POS_VENTA_COMODIN]),
    );

    await expect(
      service.create({
        tipoComprobante: TipoComprobante.TICKET,
        items: [
          {
            esComodin: true,
            nombre: 'Bolsa especial',
            cantidad: '1',
            precioUnitario: '5.00',
          },
        ],
        descuentoTipo: 'MONTO',
        descuentoValor: '0',
        pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '5.00' }],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects discount exceeding limiteDescuentoCajero when user lacks POS_DESCUENTO_EXTRA', async () => {
    const varId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ id: 'caja-1' }])
        .mockResolvedValueOnce([
          {
            id: 'inv-1',
            varianteId: varId,
            sucursalId,
            cantidad: new Prisma.Decimal('10.000'),
          },
        ]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      configuracionEmpresa: {
        findUnique: jest.fn().mockResolvedValue({
          igvPorcentaje: new Prisma.Decimal('18.00'),
          limiteDescuentoCajero: new Prisma.Decimal('20.00'),
          requiereAutorizacionDescuento: false,
          permitirStockNegativo: false,
          permitirVentaRapidaComodin: true,
          metodosPagoActivos: [MetodoPago.EFECTIVO],
        }),
      },
      variante: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: varId,
            sku: 'SKU-1',
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: new Prisma.Decimal('10.00'),
            precioVenta: new Prisma.Decimal('100.00'),
            activo: true,
            producto: { id: 'p-1', nombre: 'Prod', estado: EstadoProducto.ACTIVO },
          },
        ]),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new VentasService(
      prisma,
      makeTenantContext([PERMISSIONS.POS_VENDER]),
    );

    await expect(
      service.create({
        tipoComprobante: TipoComprobante.TICKET,
        items: [{ esComodin: false, varianteId: varId, cantidad: '1' }],
        descuentoTipo: 'PORCENTAJE',
        descuentoValor: '35',
        pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '65.00' }],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('ignores client-manipulated price on catalog items and rejects mismatched payment sum', async () => {
    const varB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const varA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const lockedOrder: string[] = [];

    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ id: 'caja-1' }])
        .mockImplementation((query: Prisma.Sql) => {
          const vId = String(query.values[1]);
          lockedOrder.push(vId);
          return Promise.resolve([
            {
              id: `inv-${vId}`,
              varianteId: vId,
              sucursalId,
              cantidad: new Prisma.Decimal('10.000'),
            },
          ]);
        }),
      $executeRaw: jest.fn().mockResolvedValue(1),
      configuracionEmpresa: {
        findUnique: jest.fn().mockResolvedValue({
          igvPorcentaje: new Prisma.Decimal('18.00'),
          limiteDescuentoCajero: new Prisma.Decimal('60.00'),
          requiereAutorizacionDescuento: false,
          permitirStockNegativo: false,
          permitirVentaRapidaComodin: true,
          metodosPagoActivos: [MetodoPago.EFECTIVO],
        }),
      },
      variante: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: varA,
            sku: 'SKU-A',
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: new Prisma.Decimal('10.00'),
            precioVenta: new Prisma.Decimal('50.00'),
            activo: true,
            producto: { id: 'p-1', nombre: 'Prod A', estado: EstadoProducto.ACTIVO },
          },
          {
            id: varB,
            sku: 'SKU-B',
            unidadMedida: UnidadMedida.NIU,
            permiteDecimales: false,
            precioCompra: new Prisma.Decimal('10.00'),
            precioVenta: new Prisma.Decimal('30.00'),
            activo: true,
            producto: { id: 'p-2', nombre: 'Prod B', estado: EstadoProducto.ACTIVO },
          },
        ]),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new VentasService(prisma, makeTenantContext());

    // Cliente intenta pagar solo 2.00 (como si precioUnitario fuera 1.00) -> debe rechazar por PAYMENT_SUM_MISMATCH
    await expect(
      service.create({
        tipoComprobante: TipoComprobante.TICKET,
        items: [
          {
            esComodin: false,
            varianteId: varB,
            cantidad: '1',
            precioUnitario: '1.00',
          } as never,
          {
            esComodin: false,
            varianteId: varA,
            cantidad: '1',
            precioUnitario: '1.00',
          } as never,
        ],
        descuentoTipo: 'MONTO',
        descuentoValor: '0',
        pagos: [{ metodoPago: MetodoPago.EFECTIVO, monto: '2.00' }],
      }),
    ).rejects.toThrow(BadRequestException);

    // Verifica que además el bloqueo fue ordenado ascendentemente: varA antes de varB
    expect(lockedOrder).toEqual([varA, varB]);
  });
});
