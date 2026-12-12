import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  type AjusteInventarioInput,
  ajusteInventarioSchema,
  type AjusteMatrizInventarioInput,
  ajusteMatrizInventarioSchema,
  CodigoModulo,
  type InventarioQuery,
  inventarioQuerySchema,
  type KardexQuery,
  kardexQuerySchema,
  PERMISSIONS,
  type SaldoInicialInput,
  saldoInicialSchema,
  type TransferenciaInventarioInput,
  transferenciaInventarioSchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireBranch } from '../common/decorators/require-branch.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { InventarioService } from './inventario.service';

@RequireModule(CodigoModulo.INVENTARIO_BASE)
@RequireBranch()
@Controller('inventario')
export class InventarioController {
  constructor(private readonly inventarioService: InventarioService) {}

  @RequirePermissions(PERMISSIONS.INVENTARIO_VER)
  @Get()
  list(
    @Query(new ZodValidationPipe(inventarioQuerySchema))
    query: InventarioQuery,
  ) {
    return this.inventarioService.listInventario(query);
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_VER)
  @Get('resumen')
  resumen() {
    return this.inventarioService.getResumen();
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_VER)
  @Get('consolidado')
  consolidado(
    @Query(new ZodValidationPipe(inventarioQuerySchema))
    query: InventarioQuery,
  ) {
    return this.inventarioService.listConsolidado(query);
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_TRANSFERIR)
  @Get('sucursales-destino')
  sucursalesDestino() {
    return this.inventarioService.listSucursalesDestino();
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_VER)
  @Get('kardex')
  kardex(
    @Query(new ZodValidationPipe(kardexQuerySchema))
    query: KardexQuery,
  ) {
    return this.inventarioService.listKardex(query);
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_AJUSTAR)
  @Post('saldo-inicial')
  saldoInicial(
    @Body(new ZodValidationPipe(saldoInicialSchema))
    input: SaldoInicialInput,
  ) {
    return this.inventarioService.registrarSaldoInicial(input);
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_AJUSTAR)
  @Post('ajuste')
  ajuste(
    @Body(new ZodValidationPipe(ajusteInventarioSchema))
    input: AjusteInventarioInput,
  ) {
    return this.inventarioService.registrarAjuste(input);
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_AJUSTAR)
  @Post('ajuste-matriz')
  ajusteMatriz(
    @Body(new ZodValidationPipe(ajusteMatrizInventarioSchema))
    input: AjusteMatrizInventarioInput,
  ) {
    return this.inventarioService.ajusteMatriz(input);
  }

  @RequirePermissions(PERMISSIONS.INVENTARIO_TRANSFERIR)
  @Post('transferencia')
  transferencia(
    @Body(new ZodValidationPipe(transferenciaInventarioSchema))
    input: TransferenciaInventarioInput,
  ) {
    return this.inventarioService.transferirEntreSucursales(input);
  }
}
