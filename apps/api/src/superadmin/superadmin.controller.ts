import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type CreateEmpresaInput,
  createEmpresaSchema,
  type CreatePlanInput,
  createPlanSchema,
  empresasQuerySchema,
  EstadoEmpresa,
  type UpdateEmpresaEstadoInput,
  updateEmpresaEstadoSchema,
  type UpdateEmpresaModulosInput,
  updateEmpresaModulosSchema,
  type UpdatePlanInput,
  updatePlanSchema,
} from '@saas-erp/shared';
import { SuperAdminOnly } from '../common/decorators/super-admin.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { SuperAdminService } from './superadmin.service';

@SuperAdminOnly()
@Controller('superadmin')
export class SuperAdminController {
  constructor(private readonly superAdminService: SuperAdminService) {}

  @Get('metrics')
  getMetrics() {
    return this.superAdminService.getMetrics();
  }

  @Get('plans')
  listPlans() {
    return this.superAdminService.listPlans();
  }

  @Post('plans')
  createPlan(
    @Body(new ZodValidationPipe(createPlanSchema)) input: CreatePlanInput,
  ) {
    return this.superAdminService.createPlan(input);
  }

  @Patch('plans/:id')
  updatePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePlanSchema)) input: UpdatePlanInput,
  ) {
    return this.superAdminService.updatePlan(id, input);
  }

  @Get('empresas')
  listEmpresas(
    @Query(new ZodValidationPipe(empresasQuerySchema))
    query: {
      page: number;
      limit: number;
      search?: string;
      estado?: EstadoEmpresa;
    },
  ) {
    return this.superAdminService.listEmpresas(query);
  }

  @Post('empresas')
  createEmpresa(
    @Body(new ZodValidationPipe(createEmpresaSchema)) input: CreateEmpresaInput,
  ) {
    return this.superAdminService.createEmpresa(input);
  }

  @Patch('empresas/:id/estado')
  updateEmpresaEstado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateEmpresaEstadoSchema))
    input: UpdateEmpresaEstadoInput,
  ) {
    return this.superAdminService.updateEmpresaEstado(id, input);
  }

  @Put('empresas/:id/modulos')
  updateEmpresaModulos(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateEmpresaModulosSchema))
    input: UpdateEmpresaModulosInput,
  ) {
    return this.superAdminService.updateEmpresaModulos(id, input);
  }
}
