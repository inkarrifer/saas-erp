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
  type CategoriasQuery,
  categoriasQuerySchema,
  CodigoModulo,
  type CreateCategoriaInput,
  createCategoriaSchema,
  PERMISSIONS,
  type UpdateCategoriaInput,
  updateCategoriaSchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { CategoriasService } from './categorias.service';

@RequireModule(CodigoModulo.INVENTARIO_BASE)
@Controller('categorias')
export class CategoriasController {
  constructor(private readonly categoriasService: CategoriasService) {}

  @RequirePermissions(PERMISSIONS.CATALOGO_VER)
  @Get()
  list(
    @Query(new ZodValidationPipe(categoriasQuerySchema))
    query: CategoriasQuery,
  ) {
    return this.categoriasService.list(query);
  }

  @RequirePermissions(PERMISSIONS.CATALOGO_GESTIONAR)
  @Post()
  create(
    @Body(new ZodValidationPipe(createCategoriaSchema))
    input: CreateCategoriaInput,
  ) {
    return this.categoriasService.create(input);
  }

  @RequirePermissions(PERMISSIONS.CATALOGO_GESTIONAR)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCategoriaSchema))
    input: UpdateCategoriaInput,
  ) {
    return this.categoriasService.update(id, input);
  }
}
