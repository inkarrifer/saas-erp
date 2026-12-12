import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns ok when database responds', async () => {
    const mockPrisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    const controller = moduleRef.get(HealthController);
    const res = await controller.check();

    expect(res.status).toBe('ok');
    expect(res.database).toBe('up');
    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('throws ServiceUnavailableException when database query fails', async () => {
    const mockPrisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('connection refused')),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    const controller = moduleRef.get(HealthController);
    await expect(controller.check()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
