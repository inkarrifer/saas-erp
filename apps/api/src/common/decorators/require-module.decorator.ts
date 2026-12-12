import { SetMetadata } from '@nestjs/common';
import { CodigoModulo } from '@saas-erp/shared';

export const REQUIRED_MODULES_KEY = 'requiredModules';
export const RequireModule = (...modules: CodigoModulo[]) =>
  SetMetadata(REQUIRED_MODULES_KEY, modules);
