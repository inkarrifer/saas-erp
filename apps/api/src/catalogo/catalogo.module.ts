import { Module } from '@nestjs/common';
import { CategoriasController } from './categorias.controller';
import { CategoriasService } from './categorias.service';
import { ProductosController } from './productos.controller';
import { ProductosService } from './productos.service';

@Module({
  controllers: [CategoriasController, ProductosController],
  providers: [CategoriasService, ProductosService],
  exports: [CategoriasService, ProductosService],
})
export class CatalogoModule {}
