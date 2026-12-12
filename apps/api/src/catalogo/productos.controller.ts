import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CodigoModulo,
  type CreateProductoInput,
  createProductoSchema,
  PERMISSIONS,
  type ProductosQuery,
  productosQuerySchema,
  type UpdateProductoEstadoInput,
  updateProductoEstadoSchema,
  type UpdateProductoInput,
  updateProductoSchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { StorageService } from '../storage/storage.service';
import { ProductosService } from './productos.service';

@RequireModule(CodigoModulo.INVENTARIO_BASE)
@Controller('productos')
export class ProductosController {
  constructor(
    private readonly productosService: ProductosService,
    private readonly storageService: StorageService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @RequirePermissions(PERMISSIONS.CATALOGO_VER)
  @Get()
  list(
    @Query(new ZodValidationPipe(productosQuerySchema))
    query: ProductosQuery,
  ) {
    return this.productosService.list(query);
  }

  @RequirePermissions(PERMISSIONS.CATALOGO_VER)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productosService.findById(id);
  }

  @RequirePermissions(PERMISSIONS.CATALOGO_GESTIONAR)
  @Post('imagen')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
    }),
  )
  uploadImagen(@UploadedFile() file: Express.Multer.File) {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para subir imágenes',
      });
    }
    return this.storageService.uploadImage(empresaId, 'productos', file);
  }

  @RequirePermissions(PERMISSIONS.CATALOGO_GESTIONAR)
  @Post()
  create(
    @Body(new ZodValidationPipe(createProductoSchema))
    input: CreateProductoInput,
  ) {
    return this.productosService.create(input);
  }

  @RequirePermissions(PERMISSIONS.CATALOGO_GESTIONAR)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateProductoSchema))
    input: UpdateProductoInput,
  ) {
    return this.productosService.update(id, input);
  }

  @RequirePermissions(PERMISSIONS.CATALOGO_GESTIONAR)
  @Patch(':id/estado')
  updateEstado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateProductoEstadoSchema))
    input: UpdateProductoEstadoInput,
  ) {
    return this.productosService.updateEstado(id, input);
  }
}
