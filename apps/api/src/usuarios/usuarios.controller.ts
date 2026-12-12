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
  type CreateUsuarioInput,
  createUsuarioSchema,
  PERMISSIONS,
  RolUsuario,
  type UpdateUsuarioInput,
  updateUsuarioSchema,
  usuariosQuerySchema,
} from '@saas-erp/shared';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { UsuariosService } from './usuarios.service';

@RequirePermissions(PERMISSIONS.ADMIN_USUARIOS)
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(usuariosQuerySchema))
    query: {
      page: number;
      limit: number;
      search?: string;
      rol?: RolUsuario;
      activo?: boolean;
    },
  ) {
    return this.usuariosService.list(query);
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(createUsuarioSchema)) input: CreateUsuarioInput,
  ) {
    return this.usuariosService.create(input);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateUsuarioSchema)) input: UpdateUsuarioInput,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.usuariosService.update(id, input, actor.id);
  }

  @Delete(':id')
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.usuariosService.archive(id, actor.id);
  }
}
