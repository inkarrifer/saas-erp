import { randomUUID } from 'node:crypto';
import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { TenantContextService } from './tenant-context.service';

@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  constructor(private readonly tenantContext: TenantContextService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const headerRequestId = req.header('x-request-id');
    const requestId =
      headerRequestId && headerRequestId.trim().length > 0
        ? headerRequestId.trim()
        : randomUUID();

    res.setHeader('x-request-id', requestId);

    this.tenantContext.run({ requestId }, () => {
      next();
    });
  }
}
