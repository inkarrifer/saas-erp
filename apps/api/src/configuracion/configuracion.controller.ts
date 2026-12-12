import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  PERMISSIONS,
  type UpdateConfiguracionEmpresaInput,
  updateConfiguracionEmpresaSchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ConfiguracionService } from './configuracion.service';

@RequirePermissions(PERMISSIONS.ADMIN_CONFIGURACION)
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly configuracionService: ConfiguracionService) {}

  @Get()
  getConfiguracion() {
    return this.configuracionService.getConfiguracion();
  }

  @Patch()
  updateConfiguracion(
    @Body(new ZodValidationPipe(updateConfiguracionEmpresaSchema))
    input: UpdateConfiguracionEmpresaInput,
  ) {
    return this.configuracionService.updateConfiguracion(input);
  }
}
