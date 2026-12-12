import { Test } from '@nestjs/testing';
import { CodigoModulo } from '@saas-erp/shared';
import { AppController } from './app.controller';

describe('AppController', () => {
  it('returns service status with V1 modules from @saas-erp/shared', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AppController],
    }).compile();

    const controller = moduleRef.get(AppController);
    const result = controller.getStatus();

    expect(result.service).toBe('saas-erp-api');
    expect(result.status).toBe('ok');
    expect(result.v1Modules).toEqual([
      CodigoModulo.POS_CORE,
      CodigoModulo.INVENTARIO_BASE,
      CodigoModulo.CAJA_TURNOS,
      CodigoModulo.REPORTES_CORE,
    ]);
  });
});
