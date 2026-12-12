import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  type ConfiguracionEmpresaDto,
  MetodoPago,
  type UpdateConfiguracionEmpresaInput,
} from '@saas-erp/shared';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ConfiguracionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async getConfiguracion(): Promise<ConfiguracionEmpresaDto> {
    const empresaId = this.requireEmpresaId();

    const cfg = await this.prisma.configuracionEmpresa.findFirst({
      where: { empresaId },
    });

    if (!cfg) {
      const empresa = await this.prisma.unscoped.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { nombre: true, ruc: true },
      });
      const created = await this.prisma.configuracionEmpresa.create({
        data: {
          empresaId,
          razonSocial: empresa.nombre,
          nombreComercial: empresa.nombre,
          ruc: empresa.ruc,
        },
      });
      return this.toDto(created);
    }

    return this.toDto(cfg);
  }

  async updateConfiguracion(
    input: UpdateConfiguracionEmpresaInput,
  ): Promise<ConfiguracionEmpresaDto> {
    const empresaId = this.requireEmpresaId();

    const current = await this.getConfiguracion();

    const updated = await this.prisma.configuracionEmpresa.update({
      where: { id: current.id },
      data: {
        razonSocial: input.razonSocial ?? null,
        nombreComercial: input.nombreComercial,
        ruc: input.ruc ?? null,
        direccionFiscal: input.direccionFiscal ?? null,
        telefono: input.telefono ?? null,
        mensajePieTicket: input.mensajePieTicket,
        colorPrimario: input.colorPrimario,
        monedaSimbolo: input.monedaSimbolo,
        igvPorcentaje: input.igvPorcentaje.toFixed(2),
        limiteDescuentoCajero: input.limiteDescuentoCajero.toFixed(2),
        requiereAutorizacionDescuento: input.requiereAutorizacionDescuento,
        permitirStockNegativo: input.permitirStockNegativo,
        permitirVentaRapidaComodin: input.permitirVentaRapidaComodin,
        metodosPagoActivos: input.metodosPagoActivos,
      },
    });

    // Asegurar uso de empresaId en el contexto aunque ya esté scoped por Prisma
    void empresaId;

    return this.toDto(updated);
  }

  private requireEmpresaId(): string {
    const empresaId = this.tenantContext.getEmpresaId();
    if (!empresaId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Se requiere una empresa activa para consultar configuración',
      });
    }
    return empresaId;
  }

  private toDto(cfg: {
    id: string;
    empresaId: string;
    razonSocial: string | null;
    nombreComercial: string;
    ruc: string | null;
    direccionFiscal: string | null;
    telefono: string | null;
    mensajePieTicket: string;
    logoUrl: string | null;
    colorPrimario: string;
    monedaSimbolo: string;
    igvPorcentaje: { toString(): string };
    limiteDescuentoCajero: { toString(): string };
    requiereAutorizacionDescuento: boolean;
    permitirStockNegativo: boolean;
    permitirVentaRapidaComodin: boolean;
    metodosPagoActivos: unknown[];
    updatedAt: Date;
  }): ConfiguracionEmpresaDto {
    return {
      id: cfg.id,
      empresaId: cfg.empresaId,
      razonSocial: cfg.razonSocial,
      nombreComercial: cfg.nombreComercial,
      ruc: cfg.ruc,
      direccionFiscal: cfg.direccionFiscal,
      telefono: cfg.telefono,
      mensajePieTicket: cfg.mensajePieTicket,
      logoUrl: cfg.logoUrl,
      colorPrimario: cfg.colorPrimario,
      monedaSimbolo: cfg.monedaSimbolo,
      igvPorcentaje: cfg.igvPorcentaje.toString(),
      limiteDescuentoCajero: cfg.limiteDescuentoCajero.toString(),
      requiereAutorizacionDescuento: cfg.requiereAutorizacionDescuento,
      permitirStockNegativo: cfg.permitirStockNegativo,
      permitirVentaRapidaComodin: cfg.permitirVentaRapidaComodin,
      metodosPagoActivos: cfg.metodosPagoActivos as unknown as MetodoPago[],
      updatedAt: cfg.updatedAt.toISOString(),
    };
  }
}
