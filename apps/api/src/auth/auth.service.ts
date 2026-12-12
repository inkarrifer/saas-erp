import { createHash, randomBytes } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  type AuthLoginResponse,
  type AuthMeResponse,
  type AuthSucursalDto,
  CodigoModulo,
  EstadoEmpresa,
  EstadoGeneral,
  MetodoPago,
  RolUsuario,
  resolveUserPermissions,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import type { LoginDto } from './dto/login.dto';
import type { LogoutDto } from './dto/logout.dto';
import type { RefreshTokenDto } from './dto/refresh-token.dto';

interface RequestMeta {
  userAgent?: string;
  ip?: string;
}

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)(s|m|h|d)$/i.exec(duration.trim());
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  switch (unit) {
    case 's':
      return amount * 1000;
    case 'm':
      return amount * 60 * 1000;
    case 'h':
      return amount * 60 * 60 * 1000;
    case 'd':
      return amount * 24 * 60 * 60 * 1000;
    default:
      return 7 * 24 * 60 * 60 * 1000;
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(dto: LoginDto, meta: RequestMeta): Promise<AuthLoginResponse> {
    const user = await this.prisma.unscoped.usuario.findUnique({
      where: { email: dto.email },
      include: { empresa: true },
    });

    if (!user || !user.activo) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Credenciales inválidas o usuario inactivo',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Credenciales inválidas o usuario inactivo',
      });
    }

    this.assertEmpresaActive(user.empresaId, user.empresa?.estado);

    const session = await this.buildSessionData(user.id);
    const tokens = await this.issueTokens(
      {
        id: user.id,
        email: user.email,
        rol: user.rol as unknown as RolUsuario,
        empresaId: user.empresaId,
      },
      meta,
    );

    return { ...session, tokens };
  }

  async refresh(
    dto: RefreshTokenDto,
    meta: RequestMeta,
  ): Promise<AuthLoginResponse> {
    const tokenHash = hashToken(dto.refreshToken);
    const existing = await this.prisma.unscoped.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        usuario: {
          include: { empresa: true },
        },
      },
    });

    if (!existing) {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_INVALID',
        message: 'Refresh token inválido',
      });
    }

    // Detección de reuso: si un token ya rotado/revocado vuelve a enviarse,
    // revocar toda la familia de tokens activos del usuario.
    if (existing.revokedAt !== null) {
      await this.prisma.unscoped.refreshToken.updateMany({
        where: { usuarioId: existing.usuarioId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSED',
        message: 'Token de refresco reutilizado; sesiones revocadas por seguridad',
      });
    }

    if (existing.expiresAt <= new Date()) {
      await this.prisma.unscoped.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_EXPIRED',
        message: 'El refresh token ha expirado',
      });
    }

    if (!existing.usuario.activo) {
      throw new UnauthorizedException({
        code: 'USER_INACTIVE',
        message: 'Usuario inactivo',
      });
    }

    this.assertEmpresaActive(
      existing.usuario.empresaId,
      existing.usuario.empresa?.estado,
    );

    const rawNewRefreshToken = randomBytes(48).toString('hex');
    const newHash = hashToken(rawNewRefreshToken);
    const refreshExpiresIn = this.configService.get<string>(
      'JWT_REFRESH_EXPIRES_IN',
      '7d',
    );
    const newExpiresAt = new Date(
      Date.now() + parseDurationToMs(refreshExpiresIn),
    );

    await this.prisma.unscoped.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          usuarioId: existing.usuarioId,
          tokenHash: newHash,
          userAgent: meta.userAgent,
          ip: meta.ip,
          expiresAt: newExpiresAt,
        },
      });

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: {
          revokedAt: new Date(),
          replacedByTokenId: created.id,
        },
      });
    });

    const accessExpiresIn = this.configService.get<string>(
      'JWT_EXPIRES_IN',
      '15m',
    );
    const accessToken = await this.signAccessToken({
      id: existing.usuario.id,
      email: existing.usuario.email,
      rol: existing.usuario.rol as unknown as RolUsuario,
      empresaId: existing.usuario.empresaId,
    });

    const session = await this.buildSessionData(existing.usuarioId);

    return {
      ...session,
      tokens: {
        accessToken,
        refreshToken: rawNewRefreshToken,
        expiresIn: accessExpiresIn,
      },
    };
  }

  async logout(usuarioId: string, dto: LogoutDto): Promise<{ ok: true }> {
    const now = new Date();
    if (dto.all) {
      await this.prisma.unscoped.refreshToken.updateMany({
        where: { usuarioId, revokedAt: null },
        data: { revokedAt: now },
      });
      return { ok: true };
    }

    if (dto.refreshToken) {
      await this.prisma.unscoped.refreshToken.updateMany({
        where: {
          usuarioId,
          tokenHash: hashToken(dto.refreshToken),
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    }

    return { ok: true };
  }

  async me(usuarioId: string): Promise<AuthMeResponse> {
    return this.buildSessionData(usuarioId);
  }

  private assertEmpresaActive(
    empresaId: string | null,
    estado?: string,
  ): void {
    if (
      empresaId &&
      (estado === EstadoEmpresa.SUSPENDIDA ||
        estado === EstadoEmpresa.CANCELADA)
    ) {
      throw new ForbiddenException({
        code: 'TENANT_SUSPENDED',
        message: 'La cuenta de la empresa se encuentra suspendida o cancelada',
      });
    }
  }

  private async signAccessToken(user: {
    id: string;
    email: string;
    rol: RolUsuario;
    empresaId: string | null;
  }): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      rol: user.rol,
      empresaId: user.empresaId,
    });
  }

  private async issueTokens(
    user: {
      id: string;
      email: string;
      rol: RolUsuario;
      empresaId: string | null;
    },
    meta: RequestMeta,
  ) {
    const accessExpiresIn = this.configService.get<string>(
      'JWT_EXPIRES_IN',
      '15m',
    );
    const refreshExpiresIn = this.configService.get<string>(
      'JWT_REFRESH_EXPIRES_IN',
      '7d',
    );

    const accessToken = await this.signAccessToken(user);
    const rawRefreshToken = randomBytes(48).toString('hex');

    await this.prisma.unscoped.refreshToken.create({
      data: {
        usuarioId: user.id,
        tokenHash: hashToken(rawRefreshToken),
        userAgent: meta.userAgent,
        ip: meta.ip,
        expiresAt: new Date(Date.now() + parseDurationToMs(refreshExpiresIn)),
      },
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: accessExpiresIn,
    };
  }

  private async buildSessionData(usuarioId: string): Promise<AuthMeResponse> {
    const user = await this.prisma.unscoped.usuario.findUnique({
      where: { id: usuarioId },
      include: {
        empresa: {
          include: {
            configuracion: true,
            modulos: { where: { activo: true } },
            sucursales: {
              where: { estado: EstadoGeneral.ACTIVO },
              orderBy: [{ esMatriz: 'desc' }, { nombre: 'asc' }],
            },
          },
        },
        sucursalesAsignadas: {
          include: { sucursal: true },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'USER_NOT_FOUND',
        message: 'Usuario no encontrado',
      });
    }

    const rol = user.rol as unknown as RolUsuario;
    const permisosEfectivos = Array.from(
      resolveUserPermissions(rol, user.permisosExtra, user.permisosDenegados),
    );

    let sucursalesPermitidas: AuthSucursalDto[] = [];
    if (user.empresa) {
      if (rol === RolUsuario.ADMIN) {
        sucursalesPermitidas = user.empresa.sucursales.map((s) => ({
          id: s.id,
          nombre: s.nombre,
          esMatriz: s.esMatriz,
          esPredeterminada: s.esMatriz,
        }));
      } else {
        sucursalesPermitidas = user.sucursalesAsignadas
          .filter((a) => a.sucursal.estado === EstadoGeneral.ACTIVO)
          .map((a) => ({
            id: a.sucursal.id,
            nombre: a.sucursal.nombre,
            esMatriz: a.sucursal.esMatriz,
            esPredeterminada: a.esPredeterminada,
          }));
      }
    }

    const cfg = user.empresa?.configuracion;

    return {
      user: {
        id: user.id,
        nombre: user.nombre,
        email: user.email,
        rol,
        empresaId: user.empresaId,
        avatarUrl: user.avatarUrl,
        permisosEfectivos,
      },
      empresa: user.empresa
        ? {
            id: user.empresa.id,
            nombre: user.empresa.nombre,
            ruc: user.empresa.ruc,
            slug: user.empresa.slug,
            estado: user.empresa.estado as unknown as EstadoEmpresa,
          }
        : null,
      configuracion: cfg
        ? {
            nombreComercial: cfg.nombreComercial,
            monedaSimbolo: cfg.monedaSimbolo,
            colorPrimario: cfg.colorPrimario,
            igvPorcentaje: cfg.igvPorcentaje.toString(),
            limiteDescuentoCajero: cfg.limiteDescuentoCajero.toString(),
            requiereAutorizacionDescuento: cfg.requiereAutorizacionDescuento,
            permitirStockNegativo: cfg.permitirStockNegativo,
            permitirVentaRapidaComodin: cfg.permitirVentaRapidaComodin,
            metodosPagoActivos:
              cfg.metodosPagoActivos as unknown as MetodoPago[],
            logoUrl: cfg.logoUrl,
            mensajePieTicket: cfg.mensajePieTicket,
          }
        : null,
      modulosActivos: user.empresa
        ? user.empresa.modulos.map((m) => m.modulo as unknown as CodigoModulo)
        : [],
      sucursalesPermitidas,
    };
  }
}
