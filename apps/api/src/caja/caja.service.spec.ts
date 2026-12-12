import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EstadoCaja,
  MetodoPago,
  PERMISSIONS,
  TipoMovimientoCaja,
} from '@saas-erp/shared';
import type { TenantContextService } from '../common/tenant/tenant-context.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CajaService } from './caja.service';

describe('CajaService', () => {
  const empresaId = '11111111-1111-1111-1111-111111111111';
  const sucursalId = '22222222-2222-2222-2222-222222222222';
  const usuarioId = '33333333-3333-3333-3333-333333333333';

  const makeTenantContext = (perms: string[] = [PERMISSIONS.CAJA_ABRIR]) =>
    ({
      getEmpresaId: jest.fn().mockReturnValue(empresaId),
      getSucursalId: jest.fn().mockReturnValue(sucursalId),
      getUsuarioId: jest.fn().mockReturnValue(usuarioId),
      getStore: jest.fn().mockReturnValue({
        requestId: 'req-1',
        permisosEfectivos: new Set(perms),
      }),
    }) as unknown as TenantContextService;

  it('computes billeteo total using exact Decimal arithmetic (no float drift)', () => {
    const service = new CajaService(
      {} as PrismaService,
      makeTenantContext(),
    );

    const total = service.calculateBilleteoTotal({
      '200': 1,
      '100': 0,
      '50': 2,
      '20': 1,
      '10': 1,
      '5': 3,
      '2': 2,
      '1': 1,
      '0.50': 3,
      '0.20': 1,
      '0.10': 1,
    });

    // 200 + 100 + 20 + 10 + 15 + 4 + 1 + 1.50 + 0.20 + 0.10 = 351.80
    expect(total.toFixed(2)).toBe('351.80');
  });

  it('prevents opening a second ABIERTA shift for the same user and branch', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: usuarioId }]),
      cajaTurno: {
        findFirst: jest.fn().mockResolvedValue({ id: 'turno-open' }),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new CajaService(prisma, makeTenantContext());

    await expect(
      service.abrirCaja({ montoInicial: '100.00' }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects RETIRO exceeding available cash in drawer', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'turno-1',
          sucursalId,
          usuarioAperturaId: usuarioId,
          estado: EstadoCaja.ABIERTA,
          montoInicial: new Prisma.Decimal('100.00'),
        },
      ]),
      movimientoCaja: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
      venta: {
        aggregate: jest.fn().mockResolvedValue({
          _count: { id: 0 },
          _sum: { totalVenta: null },
        }),
      },
      pagoVenta: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new CajaService(prisma, makeTenantContext());

    await expect(
      service.registrarMovimiento('turno-1', {
        tipo: TipoMovimientoCaja.RETIRO,
        monto: '150.00',
        motivo: 'Retiro a bóveda',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('closes shift with billeteo and calculates exact difference', async () => {
    let savedUpdateData: Record<string, unknown> = {};

    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'turno-1',
          sucursalId,
          usuarioAperturaId: usuarioId,
          estado: EstadoCaja.ABIERTA,
          montoInicial: new Prisma.Decimal('100.00'),
        },
      ]),
      movimientoCaja: {
        groupBy: jest.fn().mockResolvedValue([
          {
            tipo: TipoMovimientoCaja.INGRESO,
            _sum: { monto: new Prisma.Decimal('50.00') },
          },
          {
            tipo: TipoMovimientoCaja.RETIRO,
            _sum: { monto: new Prisma.Decimal('20.00') },
          },
        ]),
      },
      venta: {
        aggregate: jest.fn().mockResolvedValue({
          _count: { id: 2 },
          _sum: { totalVenta: new Prisma.Decimal('200.00') },
        }),
      },
      pagoVenta: {
        groupBy: jest.fn().mockResolvedValue([
          {
            metodoPago: MetodoPago.EFECTIVO,
            _sum: { monto: new Prisma.Decimal('120.00') },
          },
          {
            metodoPago: MetodoPago.YAPE,
            _sum: { monto: new Prisma.Decimal('80.00') },
          },
        ]),
      },
      cajaTurno: {
        update: jest.fn().mockImplementation(({ data }) => {
          savedUpdateData = data;
          return Promise.resolve({ id: 'turno-1' });
        }),
      },
    };

    // Esperado: 100 + 120 + 50 - 20 = 250.00
    const now = new Date('2026-12-09T01:00:00Z');
    const prisma = {
      $transaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
      cajaTurno: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'turno-1',
          empresaId,
          sucursalId,
          usuarioAperturaId: usuarioId,
          usuarioCierreId: usuarioId,
          estado: EstadoCaja.CERRADA,
          montoInicial: new Prisma.Decimal('100.00'),
          fechaApertura: now,
          fechaCierre: now,
          totalEfectivoSistema: new Prisma.Decimal('120.00'),
          totalDigitalSistema: new Prisma.Decimal('80.00'),
          montoCalculadoSistema: new Prisma.Decimal('250.00'),
          efectivoRealCaja: new Prisma.Decimal('248.50'),
          diferencia: new Prisma.Decimal('-1.50'),
          billeteoDetalle: { '200': 1, '20': 2, '5': 1, '2': 1, '1': 1, '0.50': 1 },
          observaciones: 'Faltante menor',
          sucursal: { nombre: 'Matriz' },
          usuarioApertura: { nombre: 'Cajero' },
          usuarioCierre: { nombre: 'Cajero' },
          movimientos: [],
        }),
      },
      unscoped: {
        movimientoCaja: tx.movimientoCaja,
        venta: tx.venta,
        pagoVenta: tx.pagoVenta,
      },
    } as unknown as PrismaService;

    const service = new CajaService(prisma, makeTenantContext());

    const result = await service.cerrarCaja('turno-1', {
      billeteoDetalle: {
        '200': 1,
        '100': 0,
        '50': 0,
        '20': 2,
        '10': 0,
        '5': 1,
        '2': 1,
        '1': 1,
        '0.50': 1,
        '0.20': 0,
        '0.10': 0,
      },
      observaciones: 'Faltante menor',
    });

    // Billeteo = 200 + 40 + 5 + 2 + 1 + 0.50 = 248.50; diferencia = 248.50 - 250.00 = -1.50
    expect(savedUpdateData.totalEfectivoSistema).toBe('120.00');
    expect(savedUpdateData.totalDigitalSistema).toBe('80.00');
    expect(savedUpdateData.montoCalculadoSistema).toBe('250.00');
    expect(savedUpdateData.efectivoRealCaja).toBe('248.50');
    expect(savedUpdateData.diferencia).toBe('-1.50');
    expect(result.diferencia).toBe('-1.50');
  });
});
