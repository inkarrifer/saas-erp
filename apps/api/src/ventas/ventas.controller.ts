import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AnularVentaInput,
  anularVentaSchema,
  CodigoModulo,
  type CreateVentaInput,
  createVentaSchema,
  PERMISSIONS,
  type SyncVentasBatchInput,
  syncVentasBatchSchema,
  type VentasQuery,
  ventasQuerySchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireBranch } from '../common/decorators/require-branch.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { VentasService } from './ventas.service';

@RequireModule(CodigoModulo.POS_CORE)
@RequireBranch()
@Controller('ventas')
export class VentasController {
  constructor(private readonly ventasService: VentasService) {}

  @RequirePermissions(PERMISSIONS.POS_VENDER)
  @Get()
  list(
    @Query(new ZodValidationPipe(ventasQuerySchema))
    query: VentasQuery,
  ) {
    return this.ventasService.list(query);
  }

  @RequirePermissions(PERMISSIONS.POS_VENDER)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.ventasService.findById(id);
  }

  @RequirePermissions(PERMISSIONS.POS_VENDER)
  @Post('sync')
  syncBatch(
    @Body(new ZodValidationPipe(syncVentasBatchSchema))
    input: SyncVentasBatchInput,
  ) {
    return this.ventasService.syncBatch(input);
  }

  @RequirePermissions(PERMISSIONS.POS_VENDER)
  @Post()
  create(
    @Body(new ZodValidationPipe(createVentaSchema))
    input: CreateVentaInput,
  ) {
    return this.ventasService.create(input);
  }

  @RequirePermissions(PERMISSIONS.POS_ANULAR_VENTA)
  @Post(':id/anular')
  anular(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(anularVentaSchema))
    input: AnularVentaInput,
  ) {
    return this.ventasService.anular(id, input);
  }
}
