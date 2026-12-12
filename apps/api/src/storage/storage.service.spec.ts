import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { StorageService } from './storage.service';

function makeConfig(overrides: Record<string, string> = {}) {
  return {
    get: (key: string) => overrides[key] ?? '',
  } as unknown as ConfigService;
}

describe('StorageService', () => {
  const createdFiles: string[] = [];

  afterEach(async () => {
    for (const filePath of createdFiles.splice(0)) {
      await fs.rm(filePath, { force: true }).catch(() => undefined);
    }
  });

  it('rejects unsupported MIME types', async () => {
    const service = new StorageService(makeConfig({ NODE_ENV: 'test' }));
    await expect(
      service.uploadImage('emp-1', 'productos', {
        buffer: Buffer.from('<svg></svg>'),
        mimetype: 'image/svg+xml',
        size: 11,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects files whose magic bytes do not match declared MIME', async () => {
    const service = new StorageService(makeConfig({ NODE_ENV: 'test' }));
    await expect(
      service.uploadImage('emp-1', 'productos', {
        buffer: Buffer.from('not-really-a-png-file-at-all'),
        mimetype: 'image/png',
        size: 28,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('saves valid PNG to controlled local uploads folder in dev/test fallback', async () => {
    const service = new StorageService(makeConfig({ NODE_ENV: 'test' }));
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);

    const res = await service.uploadImage('11111111-1111-1111-1111-111111111111', 'productos', {
      buffer: pngHeader,
      mimetype: 'image/png',
      size: pngHeader.length,
    });

    expect(res.provider).toBe('local');
    expect(res.url).toMatch(/^\/uploads\/tenants\/11111111-1111-1111-1111-111111111111\/productos\/.+\.png$/);
    const absolute = path.resolve(process.cwd(), 'uploads', res.key);
    createdFiles.push(absolute);
    const stat = await fs.stat(absolute);
    expect(stat.size).toBe(pngHeader.length);
  });

  it('fails in production when R2 credentials are missing', async () => {
    const service = new StorageService(makeConfig({ NODE_ENV: 'production' }));
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);

    await expect(
      service.uploadImage('emp-1', 'productos', {
        buffer: pngHeader,
        mimetype: 'image/png',
        size: pngHeader.length,
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});
