import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  clientesQuerySchema,
  type CreateClienteInput,
  createClienteSchema,
  PERMISSIONS,
  TipoDocumentoIdentidad,
  type UpdateClienteInput,
  updateClienteSchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ClientesService } from './clientes.service';

@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientesService: ClientesService) {}

  @RequirePermissions(PERMISSIONS.CLIENTES_VER)
  @Get()
  list(
    @Query(new ZodValidationPipe(clientesQuerySchema))
    query: {
      page: number;
      limit: number;
      search?: string;
      tipoDocumento?: TipoDocumentoIdentidad;
    },
  ) {
    return this.clientesService.list(query);
  }

  @RequirePermissions(PERMISSIONS.CLIENTES_GESTIONAR)
  @Post()
  create(
    @Body(new ZodValidationPipe(createClienteSchema)) input: CreateClienteInput,
  ) {
    return this.clientesService.create(input);
  }

  @RequirePermissions(PERMISSIONS.CLIENTES_GESTIONAR)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateClienteSchema)) input: UpdateClienteInput,
  ) {
    return this.clientesService.update(id, input);
  }
}
