import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AbrirCajaInput,
  abrirCajaSchema,
  type CajaHistorialQuery,
  cajaHistorialQuerySchema,
  type CerrarCajaInput,
  cerrarCajaSchema,
  CodigoModulo,
  PERMISSIONS,
  type RegistrarMovimientoCajaInput,
  registrarMovimientoCajaSchema,
} from '@saas-erp/shared';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RequireBranch } from '../common/decorators/require-branch.decorator';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { CajaService } from './caja.service';

@RequireModule(CodigoModulo.CAJA_TURNOS)
@RequireBranch()
@Controller('caja')
export class CajaController {
  constructor(private readonly cajaService: CajaService) {}

  @RequirePermissions(PERMISSIONS.CAJA_ABRIR)
  @Get('activa')
  getActiva() {
    return this.cajaService.getCajaActiva();
  }

  @RequirePermissions(PERMISSIONS.CAJA_VER_HISTORIAL)
  @Get('historial')
  historial(
    @Query(new ZodValidationPipe(cajaHistorialQuerySchema))
    query: CajaHistorialQuery,
  ) {
    return this.cajaService.listHistorial(query);
  }

  @RequirePermissions(PERMISSIONS.CAJA_ABRIR)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.cajaService.findById(id);
  }

  @RequirePermissions(PERMISSIONS.CAJA_ABRIR)
  @Post('abrir')
  abrir(
    @Body(new ZodValidationPipe(abrirCajaSchema))
    input: AbrirCajaInput,
  ) {
    return this.cajaService.abrirCaja(input);
  }

  @RequirePermissions(PERMISSIONS.CAJA_MOVIMIENTO)
  @Post(':id/movimientos')
  registrarMovimiento(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(registrarMovimientoCajaSchema))
    input: RegistrarMovimientoCajaInput,
  ) {
    return this.cajaService.registrarMovimiento(id, input);
  }

  @RequirePermissions(PERMISSIONS.CAJA_CERRAR)
  @Post(':id/cerrar')
  cerrar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cerrarCajaSchema))
    input: CerrarCajaInput,
  ) {
    return this.cajaService.cerrarCaja(id, input);
  }
}
