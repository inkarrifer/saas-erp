import { Link } from 'react-router-dom';
import {
  type CajaTurnoDto,
  CodigoModulo,
  type InventarioResumenDto,
  PERMISSIONS,
  type ReportesCoreDto,
  RolUsuario,
} from '@saas-erp/shared';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  Calculator,
  DollarSign,
  LayoutDashboard,
  Package,
  Shield,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import KpiCard from '@/components/KpiCard';
import PageHeader from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { hasModule, hasPermission, useAuthStore } from '@/stores/auth.store';

function getLimaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
  }).format(new Date());
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const empresa = useAuthStore((s) => s.empresa);
  const configuracion = useAuthStore((s) => s.configuracion);
  const modulosActivos = useAuthStore((s) => s.modulosActivos);
  const sucursalesPermitidas = useAuthStore((s) => s.sucursalesPermitidas);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);

  const moneda = configuracion?.monedaSimbolo || 'S/';
  const sucursalActiva = sucursalesPermitidas.find(
    (s) => s.id === sucursalActivaId,
  );

  const isSuperAdmin = user?.rol === RolUsuario.SUPER_ADMIN && !empresa;
  const canPos =
    hasModule(user, modulosActivos, [CodigoModulo.POS_CORE]) &&
    hasPermission(user, [PERMISSIONS.POS_VENDER]);
  const canCaja =
    hasModule(user, modulosActivos, [CodigoModulo.CAJA_TURNOS]) &&
    hasPermission(user, [PERMISSIONS.CAJA_ABRIR]);
  const canCatalogo =
    hasModule(user, modulosActivos, [CodigoModulo.INVENTARIO_BASE]) &&
    hasPermission(user, [PERMISSIONS.CATALOGO_VER]);
  const canInventario =
    hasModule(user, modulosActivos, [CodigoModulo.INVENTARIO_BASE]) &&
    hasPermission(user, [PERMISSIONS.INVENTARIO_VER]);
  const canReportes =
    hasModule(user, modulosActivos, [CodigoModulo.REPORTES_CORE]) &&
    hasPermission(user, [PERMISSIONS.REPORTES_VER]);

  const today = getLimaToday();
  const sevenDaysAgo = addDaysIso(today, -6);

  const reportesQuery = useQuery({
    queryKey: ['dashboard-reportes', sucursalActivaId, sevenDaysAgo, today],
    enabled: Boolean(sucursalActivaId) && canReportes,
    queryFn: async () => {
      const { data } = await apiClient.get<ReportesCoreDto>('/reportes/core', {
        params: { fechaDesde: sevenDaysAgo, fechaHasta: today, topLimit: 5 },
      });
      return data;
    },
  });

  const cajaQuery = useQuery({
    queryKey: ['caja-activa', sucursalActivaId],
    enabled: Boolean(sucursalActivaId) && canCaja,
    queryFn: async () => {
      const { data } = await apiClient.get<{ caja: CajaTurnoDto | null }>(
        '/caja/activa',
      );
      return data.caja;
    },
  });

  const invResumenQuery = useQuery({
    queryKey: ['inventario-resumen', sucursalActivaId],
    enabled: Boolean(sucursalActivaId) && canInventario && !canReportes,
    queryFn: async () => {
      const { data } = await apiClient.get<InventarioResumenDto>(
        '/inventario/resumen',
      );
      return data;
    },
  });

  const rep = reportesQuery.data;
  const caja = cajaQuery.data;
  const invRes = invResumenQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={empresa ? `Resumen — ${empresa.nombre}` : 'Panel de Plataforma'}
        subtitle={`Hola, ${user?.nombre ?? ''} (${user?.rol ?? ''}) — ${sucursalActiva ? `Sucursal: ${sucursalActiva.nombre}` : 'Vista global'}`}
        icon={LayoutDashboard}
        badge={sucursalActiva ? sucursalActiva.nombre : user?.rol}
        variant="primary"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canPos && (
              <Link to="/pos">
                <Button size="sm">
                  <ShoppingCart className="w-4 h-4" />
                  Ir al POS
                </Button>
              </Link>
            )}
            {canCaja && (
              <Link to="/caja">
                <Button size="sm" variant="outline">
                  <Calculator className="w-4 h-4" />
                  Caja
                </Button>
              </Link>
            )}
            {canInventario && (
              <Link to="/inventario">
                <Button size="sm" variant="outline">
                  <Boxes className="w-4 h-4" />
                  Inventario
                </Button>
              </Link>
            )}
            {canCatalogo && (
              <Link to="/productos">
                <Button size="sm" variant="outline">
                  <Package className="w-4 h-4" />
                  Productos
                </Button>
              </Link>
            )}
            {canReportes && (
              <Link to="/reportes">
                <Button size="sm" variant="outline">
                  <BarChart3 className="w-4 h-4" />
                  Reportes
                </Button>
              </Link>
            )}
            {isSuperAdmin && (
              <Link to="/superadmin">
                <Button size="sm">
                  <Shield className="w-4 h-4" />
                  Gestionar Plataforma
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {isSuperAdmin ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Administración SaaS Multi-Tenant</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              Administra empresas clientes, planes comerciales (`BASIC_POS`, `PRO_ERP`) y módulos habilitados desde el panel de plataforma.
            </p>
            <Link to="/superadmin">
              <Button>
                Abrir Panel SuperAdmin
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : canReportes ? (
        /* Vista Gerencial / Supervisor (con REPORTES_CORE) */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Ventas Hoy"
              value={`${moneda} ${rep?.ventasHoy.total ?? '0.00'}`}
              hint={`${rep?.ventasHoy.cantidad ?? 0} comprobantes hoy`}
              icon={TrendingUp}
              accent="emerald"
            />
            <KpiCard
              label="Ventas del Mes"
              value={`${moneda} ${rep?.ventasMes.total ?? '0.00'}`}
              hint={`${rep?.ventasMes.cantidad ?? 0} comprobantes en el mes`}
              icon={BarChart3}
              accent="indigo"
            />
            <KpiCard
              label="Mi Turno de Caja"
              value={caja ? `${moneda} ${caja.montoCalculadoSistema}` : 'Cerrada'}
              hint={
                caja
                  ? `${caja.cantidadVentas} ventas en turno activo`
                  : 'Sin turno abierto en esta sucursal'
              }
              icon={Calculator}
              accent="teal"
            />
            <KpiCard
              label="Alertas Operativas"
              value={`${rep?.alertasStockCriticoCount ?? 0} / ${rep?.ventasConAlertasCount ?? 0}`}
              hint="Stock crítico / Ventas sobreventa"
              icon={AlertTriangle}
              accent="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-base">
                  Top 5 Productos (Últimos 7 días)
                </CardTitle>
                <Link to="/reportes">
                  <Button size="sm" variant="ghost">
                    Ver todo <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(rep?.topProductos.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    Sin ventas registradas en los últimos 7 días.
                  </p>
                ) : (
                  rep?.topProductos.map((p, idx) => (
                    <div
                      key={`${p.varianteId ?? p.nombre}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800/80 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{p.nombre}</div>
                        <div className="text-muted-foreground font-mono text-[11px]">
                          {p.sku ?? 'Comodín'} • Cant: {p.cantidadVendida}
                        </div>
                      </div>
                      <span className="font-bold tabular-nums shrink-0">
                        {moneda} {p.totalVendido}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-base">
                  Stock Crítico en {sucursalActiva?.nombre ?? 'Sucursal'}
                </CardTitle>
                <Link to="/inventario">
                  <Button size="sm" variant="ghost">
                    Reponer <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(rep?.alertasStockCritico.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    No hay productos en stock crítico actualmente.
                  </p>
                ) : (
                  rep?.alertasStockCritico.slice(0, 5).map((item) => (
                    <div
                      key={item.varianteId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          {item.productoNombre}
                        </div>
                        <div className="text-muted-foreground font-mono text-[11px]">
                          {item.sku} • Mín: {item.stockMinimo} {item.unidadMedida}
                        </div>
                      </div>
                      <Badge variant="destructive" className="tabular-nums">
                        {item.cantidad} {item.unidadMedida}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : canCaja ? (
        /* Vista Operativa de Cajero */
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiCard
            label="Estado de Caja"
            value={caja ? 'ABIERTA' : 'CERRADA'}
            hint={
              caja
                ? `Fondo inicial: ${moneda} ${caja.montoInicial}`
                : 'Abre turno para cobrar en POS'
            }
            icon={Calculator}
            accent={caja ? 'emerald' : 'amber'}
          />
          <KpiCard
            label="Esperado en Gaveta"
            value={`${moneda} ${caja?.montoCalculadoSistema ?? '0.00'}`}
            hint={`${caja?.cantidadVentas ?? 0} ventas en turno`}
            icon={DollarSign}
            accent="teal"
          />
          <KpiCard
            label="Ventas Digitales Turno"
            value={`${moneda} ${caja?.totalDigitalSistema ?? '0.00'}`}
            hint="Yape, Plin, Tarjeta y otros"
            icon={TrendingUp}
            accent="indigo"
          />
        </div>
      ) : canInventario ? (
        /* Vista Operativa de Almacenero */
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <KpiCard
            label="SKUs Activos"
            value={invRes?.totalSkus ?? 0}
            icon={Package}
            accent="indigo"
          />
          <KpiCard
            label="Stock Crítico"
            value={invRes?.totalStockCritico ?? 0}
            icon={AlertTriangle}
            accent="amber"
          />
          <KpiCard
            label="Valorizado Costo"
            value={`${moneda} ${invRes?.valorCostoTotal ?? '0.00'}`}
            icon={DollarSign}
            accent="purple"
          />
          <KpiCard
            label="Valorizado Venta"
            value={`${moneda} ${invRes?.valorVentaTotal ?? '0.00'}`}
            icon={TrendingUp}
            accent="emerald"
          />
        </div>
      ) : null}
    </div>
  );
}
