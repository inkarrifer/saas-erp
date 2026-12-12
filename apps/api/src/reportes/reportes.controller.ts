import { Controller, Get, Query } from '@nestjs/common';
import {
  CodigoModulo,
  PERMISSIONS,
  type ReportesResumenQuery,
  reportesResumenQuerySchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireBranch } from '../common/decorators/require-branch.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ReportesService } from './reportes.service';

@RequireModule(CodigoModulo.REPORTES_CORE)
@RequireBranch()
@RequirePermissions(PERMISSIONS.REPORTES_VER)
@Controller('reportes')
export class ReportesController {
  constructor(private readonly reportesService: ReportesService) {}

  @Get('core')
  getCoreResumen(
    @Query(new ZodValidationPipe(reportesResumenQuerySchema))
    query: ReportesResumenQuery,
  ) {
    return this.reportesService.getCoreResumen(query);
  }
}
