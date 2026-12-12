import { Controller, Get } from '@nestjs/common';
import { CodigoModulo } from '@saas-erp/shared';
import { Public } from './common/decorators/public.decorator';

@Controller()
export class AppController {
  @Public()
  @Get()
  getStatus() {
    return {
      service: 'saas-erp-api',
      status: 'ok',
      v1Modules: [
        CodigoModulo.POS_CORE,
        CodigoModulo.INVENTARIO_BASE,
        CodigoModulo.CAJA_TURNOS,
        CodigoModulo.REPORTES_CORE,
      ],
    };
  }
}
