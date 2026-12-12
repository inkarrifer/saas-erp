import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CreateSucursalInput,
  createSucursalSchema,
  EstadoGeneral,
  PERMISSIONS,
  sucursalesQuerySchema,
  type UpdateSucursalInput,
  updateSucursalSchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { SucursalesService } from './sucursales.service';

@RequirePermissions(PERMISSIONS.ADMIN_SUCURSALES)
@Controller('sucursales')
export class SucursalesController {
  constructor(private readonly sucursalesService: SucursalesService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(sucursalesQuerySchema))
    query: {
      page: number;
      limit: number;
      search?: string;
      estado?: EstadoGeneral;
    },
  ) {
    return this.sucursalesService.list(query);
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(createSucursalSchema))
    input: CreateSucursalInput,
  ) {
    return this.sucursalesService.create(input);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateSucursalSchema))
    input: UpdateSucursalInput,
  ) {
    return this.sucursalesService.update(id, input);
  }

  @Delete(':id')
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.sucursalesService.archive(id);
  }
}
