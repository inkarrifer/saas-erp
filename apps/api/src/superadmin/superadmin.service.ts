import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CodigoModulo,
  type CreateEmpresaInput,
  type CreatePlanInput,
  type EmpresaListItemDto,
  EstadoEmpresa,
  EstadoGeneral,
  type PaginatedResponse,
  type PlanDto,
  RolUsuario,
  type UpdateEmpresaEstadoInput,
  type UpdateEmpresaModulosInput,
  type UpdatePlanInput,
} from '@saas-erp/shared';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SuperAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getMetrics() {
    const [totalEmpresas, activas, trial, suspendidas, planesActivos] =
      await Promise.all([
        this.prisma.unscoped.empresa.count(),
        this.prisma.unscoped.empresa.count({
          where: { estado: EstadoEmpresa.ACTIVA },
        }),
        this.prisma.unscoped.empresa.count({
          where: { estado: EstadoEmpresa.TRIAL },
        }),
        this.prisma.unscoped.empresa.count({
          where: { estado: EstadoEmpresa.SUSPENDIDA },
        }),
        this.prisma.unscoped.plan.count({ where: { activo: true } }),
      ]);

    return {
      totalEmpresas,
      activas,
      trial,
      suspendidas,
      planesActivos,
    };
  }

  async listPlans(): Promise<PlanDto[]> {
    const plans = await this.prisma.unscoped.plan.findMany({
      orderBy: { precioMensual: 'asc' },
      include: { _count: { select: { empresas: true } } },
    });

    return plans.map((p) => ({
      id: p.id,
      codigo: p.codigo,
      nombre: p.nombre,
      precioMensual: p.precioMensual.toString(),
      maxSucursales: p.maxSucursales,
      maxUsuarios: p.maxUsuarios,
      modulosBase: p.modulosBase as unknown as CodigoModulo[],
      activo: p.activo,
      createdAt: p.createdAt.toISOString(),
      _count: p._count,
    }));
  }

  async createPlan(input: CreatePlanInput): Promise<PlanDto> {
    const created = await this.prisma.unscoped.plan.create({
      data: {
        codigo: input.codigo,
        nombre: input.nombre,
        precioMensual: input.precioMensual.toFixed(2),
        maxSucursales: input.maxSucursales,
        maxUsuarios: input.maxUsuarios,
        modulosBase: input.modulosBase,
        activo: input.activo ?? true,
      },
      include: { _count: { select: { empresas: true } } },
    });

    return {
      id: created.id,
      codigo: created.codigo,
      nombre: created.nombre,
      precioMensual: created.precioMensual.toString(),
      maxSucursales: created.maxSucursales,
      maxUsuarios: created.maxUsuarios,
      modulosBase: created.modulosBase as unknown as CodigoModulo[],
      activo: created.activo,
      createdAt: created.createdAt.toISOString(),
      _count: created._count,
    };
  }

  async updatePlan(id: string, input: UpdatePlanInput): Promise<PlanDto> {
    const existing = await this.prisma.unscoped.plan.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'PLAN_NOT_FOUND',
        message: 'Plan no encontrado',
      });
    }

    const updated = await this.prisma.unscoped.plan.update({
      where: { id },
      data: {
        ...(input.codigo !== undefined ? { codigo: input.codigo } : {}),
        ...(input.nombre !== undefined ? { nombre: input.nombre } : {}),
        ...(input.precioMensual !== undefined
          ? { precioMensual: input.precioMensual.toFixed(2) }
          : {}),
        ...(input.maxSucursales !== undefined
          ? { maxSucursales: input.maxSucursales }
          : {}),
        ...(input.maxUsuarios !== undefined
          ? { maxUsuarios: input.maxUsuarios }
          : {}),
        ...(input.modulosBase !== undefined
          ? { modulosBase: input.modulosBase }
          : {}),
        ...(input.activo !== undefined ? { activo: input.activo } : {}),
      },
      include: { _count: { select: { empresas: true } } },
    });

    return {
      id: updated.id,
      codigo: updated.codigo,
      nombre: updated.nombre,
      precioMensual: updated.precioMensual.toString(),
      maxSucursales: updated.maxSucursales,
      maxUsuarios: updated.maxUsuarios,
      modulosBase: updated.modulosBase as unknown as CodigoModulo[],
      activo: updated.activo,
      createdAt: updated.createdAt.toISOString(),
      _count: updated._count,
    };
  }

  async listEmpresas(query: {
    page: number;
    limit: number;
    search?: string;
    estado?: EstadoEmpresa;
  }): Promise<PaginatedResponse<EmpresaListItemDto>> {
    const where = {
      ...(query.estado ? { estado: query.estado } : {}),
      ...(query.search
        ? {
            OR: [
              { nombre: { contains: query.search, mode: 'insensitive' as const } },
              { slug: { contains: query.search, mode: 'insensitive' as const } },
              { ruc: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.unscoped.empresa.count({ where }),
      this.prisma.unscoped.empresa.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          plan: { select: { id: true, codigo: true, nombre: true } },
          modulos: { select: { modulo: true, activo: true } },
          _count: { select: { sucursales: true, usuarios: true } },
        },
      }),
    ]);

    return {
      items: rows.map((e) => ({
        id: e.id,
        nombre: e.nombre,
        ruc: e.ruc,
        slug: e.slug,
        estado: e.estado as unknown as EstadoEmpresa,
        planId: e.planId,
        plan: e.plan,
        modulos: e.modulos.map((m) => ({
          modulo: m.modulo as unknown as CodigoModulo,
          activo: m.activo,
        })),
        createdAt: e.createdAt.toISOString(),
        _count: e._count,
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async createEmpresa(input: CreateEmpresaInput): Promise<EmpresaListItemDto> {
    const existingEmail = await this.prisma.unscoped.usuario.findUnique({
      where: { email: input.adminEmail },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'El correo del administrador ya está registrado',
      });
    }

    let planModulos: CodigoModulo[] = [
      CodigoModulo.POS_CORE,
      CodigoModulo.INVENTARIO_BASE,
      CodigoModulo.CAJA_TURNOS,
      CodigoModulo.REPORTES_CORE,
    ];
    let resolvedPlanId: string | null = null;

    if (input.planId) {
      const plan = await this.prisma.unscoped.plan.findUnique({
        where: { id: input.planId },
      });
      if (!plan) {
        throw new BadRequestException({
          code: 'PLAN_NOT_FOUND',
          message: 'El plan seleccionado no existe',
        });
      }
      resolvedPlanId = plan.id;
      planModulos = plan.modulosBase as unknown as CodigoModulo[];
    }

    const activeModulos =
      input.modulos && input.modulos.length > 0 ? input.modulos : planModulos;

    const passwordHash = await bcrypt.hash(input.adminPassword, 10);

    const created = await this.prisma.unscoped.$transaction(async (tx) => {
      const empresa = await tx.empresa.create({
        data: {
          nombre: input.nombre,
          ruc: input.ruc || null,
          slug: input.slug,
          estado: input.estado ?? EstadoEmpresa.TRIAL,
          planId: resolvedPlanId,
          configuracion: {
            create: {
              razonSocial: input.nombre,
              nombreComercial: input.nombreComercial || input.nombre,
              ruc: input.ruc || null,
            },
          },
          modulos: {
            create: activeModulos.map((modulo) => ({
              modulo,
              activo: true,
            })),
          },
          sucursales: {
            create: {
              nombre: input.sucursalNombre || 'Sucursal Principal',
              esMatriz: true,
              estado: EstadoGeneral.ACTIVO,
            },
          },
        },
        include: {
          plan: { select: { id: true, codigo: true, nombre: true } },
          modulos: { select: { modulo: true, activo: true } },
        },
      });

      await tx.usuario.create({
        data: {
          empresaId: empresa.id,
          nombre: input.adminNombre,
          email: input.adminEmail,
          passwordHash,
          rol: RolUsuario.ADMIN,
          activo: true,
        },
      });

      const counts = await tx.empresa.findUniqueOrThrow({
        where: { id: empresa.id },
        select: {
          _count: { select: { sucursales: true, usuarios: true } },
        },
      });

      return { ...empresa, _count: counts._count };
    });

    return {
      id: created.id,
      nombre: created.nombre,
      ruc: created.ruc,
      slug: created.slug,
      estado: created.estado as unknown as EstadoEmpresa,
      planId: created.planId,
      plan: created.plan,
      modulos: created.modulos.map((m) => ({
        modulo: m.modulo as unknown as CodigoModulo,
        activo: m.activo,
      })),
      createdAt: created.createdAt.toISOString(),
      _count: created._count,
    };
  }

  async updateEmpresaEstado(
    id: string,
    input: UpdateEmpresaEstadoInput,
  ): Promise<EmpresaListItemDto> {
    const existing = await this.prisma.unscoped.empresa.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'EMPRESA_NOT_FOUND',
        message: 'Empresa no encontrada',
      });
    }

    const updated = await this.prisma.unscoped.empresa.update({
      where: { id },
      data: {
        ...(input.estado !== undefined ? { estado: input.estado } : {}),
        ...(input.planId !== undefined ? { planId: input.planId } : {}),
      },
      include: {
        plan: { select: { id: true, codigo: true, nombre: true } },
        modulos: { select: { modulo: true, activo: true } },
        _count: { select: { sucursales: true, usuarios: true } },
      },
    });

    return {
      id: updated.id,
      nombre: updated.nombre,
      ruc: updated.ruc,
      slug: updated.slug,
      estado: updated.estado as unknown as EstadoEmpresa,
      planId: updated.planId,
      plan: updated.plan,
      modulos: updated.modulos.map((m) => ({
        modulo: m.modulo as unknown as CodigoModulo,
        activo: m.activo,
      })),
      createdAt: updated.createdAt.toISOString(),
      _count: updated._count,
    };
  }

  async updateEmpresaModulos(
    id: string,
    input: UpdateEmpresaModulosInput,
  ): Promise<EmpresaListItemDto> {
    const existing = await this.prisma.unscoped.empresa.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'EMPRESA_NOT_FOUND',
        message: 'Empresa no encontrada',
      });
    }

    await this.prisma.unscoped.$transaction(async (tx) => {
      for (const item of input.modulos) {
        await tx.empresaModulo.upsert({
          where: {
            empresaId_modulo: {
              empresaId: id,
              modulo: item.modulo,
            },
          },
          update: { activo: item.activo },
          create: {
            empresaId: id,
            modulo: item.modulo,
            activo: item.activo,
          },
        });
      }
    });

    const updated = await this.prisma.unscoped.empresa.findUniqueOrThrow({
      where: { id },
      include: {
        plan: { select: { id: true, codigo: true, nombre: true } },
        modulos: { select: { modulo: true, activo: true } },
        _count: { select: { sucursales: true, usuarios: true } },
      },
    });

    return {
      id: updated.id,
      nombre: updated.nombre,
      ruc: updated.ruc,
      slug: updated.slug,
      estado: updated.estado as unknown as EstadoEmpresa,
      planId: updated.planId,
      plan: updated.plan,
      modulos: updated.modulos.map((m) => ({
        modulo: m.modulo as unknown as CodigoModulo,
        activo: m.activo,
      })),
      createdAt: updated.createdAt.toISOString(),
      _count: updated._count,
    };
  }
}
