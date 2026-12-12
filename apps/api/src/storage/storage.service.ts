import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { UploadAssetResponseDto } from '@saas-erp/shared';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';

export interface UploadImageFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

function matchesImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }

  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  return false;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly s3Client: S3Client | null;
  private readonly bucketName: string;
  private readonly publicUrl: string;
  private readonly accountId: string;
  private readonly nodeEnv: string;

  constructor(private readonly configService: ConfigService) {
    this.accountId = (this.configService.get<string>('R2_ACCOUNT_ID') ?? '').trim();
    const accessKeyId = (
      this.configService.get<string>('R2_ACCESS_KEY_ID') ?? ''
    ).trim();
    const secretAccessKey = (
      this.configService.get<string>('R2_SECRET_ACCESS_KEY') ?? ''
    ).trim();
    this.bucketName = (
      this.configService.get<string>('R2_BUCKET_NAME') ?? 'saas-erp-assets'
    ).trim();
    this.publicUrl = (
      this.configService.get<string>('R2_PUBLIC_URL') ?? ''
    ).trim();
    this.nodeEnv = (
      this.configService.get<string>('NODE_ENV') ?? 'development'
    ).trim();

    if (
      this.accountId &&
      accessKeyId &&
      secretAccessKey &&
      this.bucketName
    ) {
      this.s3Client = new S3Client({
        region: 'auto',
        endpoint: `https://${this.accountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
    } else {
      this.s3Client = null;
      this.logger.warn(
        'Credenciales Cloudflare R2 incompletas; se usará almacenamiento local controlado solo en desarrollo.',
      );
    }
  }

  async uploadImage(
    empresaId: string,
    folder: 'productos' | 'logos' | 'avatares',
    file: UploadImageFile,
  ): Promise<UploadAssetResponseDto> {
    if (!file || !file.buffer) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Debe adjuntar un archivo de imagen',
      });
    }

    const ext = ALLOWED_IMAGE_MIME[file.mimetype];
    if (!ext) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: 'Solo se permiten imágenes JPEG, PNG o WEBP',
      });
    }

    if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'La imagen no debe exceder 5 MB',
      });
    }

    if (!matchesImageMagicBytes(file.buffer, file.mimetype)) {
      throw new BadRequestException({
        code: 'INVALID_IMAGE_CONTENT',
        message: 'El contenido del archivo no corresponde a una imagen válida',
      });
    }

    const key = `tenants/${empresaId}/${folder}/${randomUUID()}.${ext}`;

    if (this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );

      const base = this.publicUrl
        ? this.publicUrl.replace(/\/+$/, '')
        : `https://${this.bucketName}.${this.accountId}.r2.dev`;

      return {
        url: `${base}/${key}`,
        key,
        provider: 'r2',
        mimeType: file.mimetype,
        size: file.size,
      };
    }

    if (this.nodeEnv === 'production') {
      throw new ServiceUnavailableException({
        code: 'STORAGE_NOT_CONFIGURED',
        message: 'El almacenamiento Cloudflare R2 no está configurado en producción',
      });
    }

    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const targetPath = path.resolve(uploadsRoot, key);
    if (!targetPath.startsWith(uploadsRoot + path.sep)) {
      throw new BadRequestException({
        code: 'INVALID_UPLOAD_PATH',
        message: 'Ruta de destino inválida',
      });
    }

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, file.buffer);

    return {
      url: `/uploads/${key}`,
      key,
      provider: 'local',
      mimeType: file.mimetype,
      size: file.size,
    };
  }
}
