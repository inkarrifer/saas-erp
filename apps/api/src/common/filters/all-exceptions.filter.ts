import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ApiErrorResponse } from '@saas-erp/shared';
import type { Request, Response } from 'express';
import { TenantContextService } from '../tenant/tenant-context.service';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly tenantContext: TenantContextService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId = this.tenantContext.getRequestId();
    const empresaId = this.tenantContext.getEmpresaId();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Ocurrió un error interno inesperado';
    let details: unknown;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
        code = this.defaultCodeForStatus(statusCode);
      } else if (res && typeof res === 'object') {
        const obj = res as Record<string, unknown>;
        code =
          typeof obj.code === 'string'
            ? obj.code
            : this.defaultCodeForStatus(statusCode);

        if (Array.isArray(obj.message)) {
          message = 'Error de validación en los datos enviados';
          details = obj.message;
          if (code === 'BAD_REQUEST') code = 'VALIDATION_ERROR';
        } else if (typeof obj.message === 'string') {
          message = obj.message;
        } else {
          message = exception.message;
        }

        if (obj.details !== undefined) {
          details = obj.details;
        }
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        code = 'UNIQUE_CONFLICT';
        message = 'Ya existe un registro con los mismos datos únicos';
      } else if (exception.code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        code = 'RECORD_NOT_FOUND';
        message = 'Registro no encontrado';
      } else {
        statusCode = HttpStatus.BAD_REQUEST;
        code = 'DATABASE_ERROR';
        message = 'Error al procesar la operación en base de datos';
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        `[${requestId ?? 'no-req'}] empresa=${empresaId ?? 'none'} ${exception.message}`,
        exception.stack,
      );
    }

    if (statusCode >= 500 && exception instanceof HttpException) {
      this.logger.error(
        `[${requestId ?? 'no-req'}] empresa=${empresaId ?? 'none'} status=${statusCode} code=${code} msg=${message}`,
      );
    }

    const body: ApiErrorResponse = {
      statusCode,
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      timestamp: new Date().toISOString(),
      path: request.url,
      ...(requestId ? { requestId } : {}),
    };

    response.status(statusCode).json(body);
  }

  private defaultCodeForStatus(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'BAD_REQUEST';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return 'UNPROCESSABLE_ENTITY';
      case HttpStatus.SERVICE_UNAVAILABLE:
        return 'SERVICE_UNAVAILABLE';
      default:
        return 'INTERNAL_ERROR';
    }
  }
}
