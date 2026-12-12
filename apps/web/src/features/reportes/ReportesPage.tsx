import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  anularVentaSchema,
  type CajaTurnoDto,
  CodigoModulo,
  EstadoCaja,
  EstadoSincronizacion,
  EstadoVenta,
  type PaginatedResponse,
  PERMISSIONS,
  type ReportesCoreDto,
  TipoComprobante,
  type VentaDto,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Calendar,
  CreditCard,
  FileText,
  History,
  Package,
  Printer,
  Receipt,
  Search,
  TrendingUp,
} from 'lucide-react';
import KpiCard from '@/components/KpiCard';
import PageHeader from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import ReporteZModal from '@/features/caja/ReporteZModal';
import Ticket80mmModal from '@/features/pos/Ticket80mmModal';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { hasModule, hasPermission, useAuthStore } from '@/stores/auth.store';

type ReportesTab = 'resumen' | 'ventas' | 'cierres';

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

export default function ReportesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const user = useAuthStore((s) => s.user);
  const modulosActivos = useAuthStore((s) => s.modulosActivos);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const sucursalesPermitidas = useAuthStore((s) => s.sucursalesPermitidas);
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const canAnular = hasPermission(user, [PERMISSIONS.POS_ANULAR_VENTA]);
  const canViewCierres =
    hasModule(user, modulosActivos, [CodigoModulo.CAJA_TURNOS]) &&
    hasPermission(user, [PERMISSIONS.CAJA_VER_HISTORIAL]);

  const sucursalActual = sucursalesPermitidas.find(
    (s) => s.id === sucursalActivaId,
  );

  const initialTabParam = searchParams.get('tab');
  const initialTab: ReportesTab =
    initialTabParam === 'ventas' || initialTabParam === 'cierres'
      ? initialTabParam
      : 'resumen';

  const [tab, setTab] = useState<ReportesTab>(initialTab);

  const today = getLimaToday();
  const [fechaDesde, setFechaDesde] = useState<string>(`${today.slice(0, 7)}-01`);
  const [fechaHasta, setFechaHasta] = useState<string>(today);

  // Filtros de historial de ventas
  const [ventasPage, setVentasPage] = useState(1);
  const [ventasSearch, setVentasSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('');
  const [syncFilter, setSyncFilter] = useState(
    searchParams.get('estadoSincronizacion') ?? '',
  );
  const [comprobanteFilter, setComprobanteFilter] = useState('');

  // Modales
  const [ticketVenta, setTicketVenta] = useState<VentaDto | null>(null);
  const [anularTarget, setAnularTarget] = useState<VentaDto | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [anularError, setAnularError] = useState<string | null>(null);
  const [reporteZTurno, setReporteZTurno] = useState<CajaTurnoDto | null>(null);
  const [cierresPage, setCierresPage] = useState(1);

  useEffect(() => {
    const t = searchParams.get('tab');
    const s = searchParams.get('estadoSincronizacion');
    if (t === 'ventas' || t === 'cierres' || t === 'resumen') {
      setTab(t);
    }
    if (s !== null) {
      setSyncFilter(s);
      setVentasPage(1);
    }
  }, [searchParams]);

  const changeTab = (next: ReportesTab) => {
    setTab(next);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next);
    if (next !== 'ventas') {
      nextParams.delete('estadoSincronizacion');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const resumenQuery = useQuery({
    queryKey: ['reportes-core', sucursalActivaId, fechaDesde, fechaHasta],
    enabled: Boolean(sucursalActivaId),
    queryFn: async () => {
      const { data } = await apiClient.get<ReportesCoreDto>('/reportes/core', {
        params: {
          fechaDesde,
          fechaHasta,
          topLimit: 10,
        },
      });
      return data;
    },
  });

  const ventasQuery = useQuery({
    queryKey: [
      'ventas-historial',
      sucursalActivaId,
      ventasPage,
      ventasSearch,
      estadoFilter,
      syncFilter,
      comprobanteFilter,
      fechaDesde,
      fechaHasta,
    ],
    enabled: Boolean(sucursalActivaId) && tab === 'ventas',
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<VentaDto>>(
        '/ventas',
        {
          params: {
            page: ventasPage,
            limit: 12,
            ...(ventasSearch.trim() ? { search: ventasSearch.trim() } : {}),
            ...(estadoFilter ? { estado: estadoFilter } : {}),
            ...(syncFilter ? { estadoSincronizacion: syncFilter } : {}),
            ...(comprobanteFilter ? { tipoComprobante: comprobanteFilter } : {}),
            ...(fechaDesde ? { fechaDesde } : {}),
            ...(fechaHasta ? { fechaHasta } : {}),
          },
        },
      );
      return data;
    },
  });

  const cierresQuery = useQuery({
    queryKey: ['reportes-cierres', sucursalActivaId, cierresPage],
    enabled:
      Boolean(sucursalActivaId) && canViewCierres && tab === 'cierres',
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<CajaTurnoDto>>(
        '/caja/historial',
        {
          params: {
            page: cierresPage,
            limit: 12,
          },
        },
      );
      return data;
    },
  });

  const anularMutation = useMutation({
    mutationFn: async () => {
      if (!anularTarget) return;
      const parsed = anularVentaSchema.safeParse({ motivoAnulacion });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Motivo inválido');
      }
      const { data } = await apiClient.post<VentaDto>(
        `/ventas/${anularTarget.id}/anular`,
        parsed.data,
      );
      return data;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['ventas-historial'] });
      queryClient.invalidateQueries({ queryKey: ['ventas-turno'] });
      queryClient.invalidateQueries({ queryKey: ['reportes-core'] });
      queryClient.invalidateQueries({ queryKey: ['inventario'] });
      queryClient.invalidateQueries({ queryKey: ['pos-inventario'] });
      queryClient.invalidateQueries({ queryKey: ['caja-activa'] });
      toast({
        title: `Comprobante ${updated?.numeroComprobante ?? ''} anulado`,
        description: 'El stock fue revertido al inventario de la sucursal.',
        variant: 'success',
      });
      setAnularTarget(null);
      setMotivoAnulacion('');
      setAnularError(null);
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err);
      setAnularError(msg);
      toast({
        title: 'No se pudo anular el comprobante',
        description: msg,
        variant: 'error',
      });
    },
  });

  const core = resumenQuery.data;
  const maxMetodoTotal = Math.max(
    1,
    ...(core?.desgloseMetodosPago.map((m) => Number(m.total)) ?? [0]),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reportes Core"
        subtitle={`Indicadores de ventas, historial de comprobantes, anulaciones y Reporte Z — ${sucursalActual?.nombre ?? 'Sucursal activa'}`}
        icon={BarChart3}
        badge={sucursalActual?.nombre ?? 'Sucursal'}
        variant="primary"
        actions={
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/80 p-1">
            <button
              type="button"
              onClick={() => changeTab('resumen')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tab === 'resumen'
                  ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                  : 'text-muted-foreground hover:text-foreground border border-transparent'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Resumen
            </button>
            <button
              type="button"
              onClick={() => changeTab('ventas')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tab === 'ventas'
                  ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                  : 'text-muted-foreground hover:text-foreground border border-transparent'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              Historial de Ventas
            </button>
            {canViewCierres && (
              <button
                type="button"
                onClick={() => changeTab('cierres')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'cierres'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Reportes Z
              </button>
            )}
          </div>
        }
      />

      {/* Barra global de rango de fechas */}
      <Card className="p-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="w-4 h-4 text-muted-foreground" />
            <span className="text-xs font-semibold text-muted-foreground">
              Rango analizado:
            </span>
            <Button
              size="sm"
              variant={
                fechaDesde === today && fechaHasta === today
                  ? 'default'
                  : 'outline'
              }
              onClick={() => {
                setFechaDesde(today);
                setFechaHasta(today);
                setVentasPage(1);
              }}
            >
              Hoy
            </Button>
            <Button
              size="sm"
              variant={
                fechaDesde === addDaysIso(today, -6) && fechaHasta === today
                  ? 'default'
                  : 'outline'
              }
              onClick={() => {
                setFechaDesde(addDaysIso(today, -6));
                setFechaHasta(today);
                setVentasPage(1);
              }}
            >
              Últimos 7 días
            </Button>
            <Button
              size="sm"
              variant={
                fechaDesde === `${today.slice(0, 7)}-01` && fechaHasta === today
                  ? 'default'
                  : 'outline'
              }
              onClick={() => {
                setFechaDesde(`${today.slice(0, 7)}-01`);
                setFechaHasta(today);
                setVentasPage(1);
              }}
            >
              Este Mes
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={fechaDesde}
              onChange={(e) => {
                setFechaDesde(e.target.value);
                setVentasPage(1);
              }}
              className="w-38 h-9 text-xs"
            />
            <span className="text-xs text-muted-foreground">a</span>
            <Input
              type="date"
              value={fechaHasta}
              onChange={(e) => {
                setFechaHasta(e.target.value);
                setVentasPage(1);
              }}
              className="w-38 h-9 text-xs"
            />
          </div>
        </div>
      </Card>

      {!sucursalActivaId ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Selecciona una sucursal activa para visualizar sus reportes.
          </CardContent>
        </Card>
      ) : tab === 'resumen' ? (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Ventas Hoy"
              value={`${moneda} ${core?.ventasHoy.total ?? '0.00'}`}
              hint={`${core?.ventasHoy.cantidad ?? 0} comprobantes • Prom: ${moneda} ${core?.ventasHoy.ticketPromedio ?? '0.00'}`}
              icon={TrendingUp}
              accent="emerald"
            />
            <KpiCard
              label="Ventas del Mes"
              value={`${moneda} ${core?.ventasMes.total ?? '0.00'}`}
              hint={`${core?.ventasMes.cantidad ?? 0} comprobantes acumulados`}
              icon={BarChart3}
              accent="indigo"
            />
            <KpiCard
              label="Ticket Promedio (Rango)"
              value={`${moneda} ${core?.ventasRango.ticketPromedio ?? '0.00'}`}
              hint={`Total rango: ${moneda} ${core?.ventasRango.total ?? '0.00'} (${core?.ventasRango.cantidad ?? 0} vtas)`}
              icon={CreditCard}
              accent="blue"
            />
            <KpiCard
              label="Alertas Operativas"
              value={`${core?.alertasStockCriticoCount ?? 0} / ${core?.ventasConAlertasCount ?? 0}`}
              hint="Stock crítico / Ventas sobreventa"
              icon={AlertTriangle}
              accent="amber"
            />
          </div>

          {core && core.ventasConAlertasCount > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>
                  Hay <strong>{core.ventasConAlertasCount}</strong> venta(s) sincronizadas offline con estado{' '}
                  <strong>COMPLETADO_CON_ALERTAS</strong> en esta sucursal.
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSyncFilter(EstadoSincronizacion.COMPLETADO_CON_ALERTAS);
                  setVentasPage(1);
                  changeTab('ventas');
                }}
              >
                Revisar Comprobantes
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Desglose por Método de Pago */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Desglose por Método de Pago (Rango)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {resumenQuery.isLoading ? (
                  <p className="text-xs text-muted-foreground">Cargando...</p>
                ) : (core?.desgloseMetodosPago.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    Sin pagos registrados en el rango seleccionado.
                  </p>
                ) : (
                  core?.desgloseMetodosPago.map((m) => {
                    const pct = Math.min(
                      100,
                      Math.round((Number(m.total) / maxMetodoTotal) * 100),
                    );
                    return (
                      <div key={m.metodoPago} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>
                            {m.metodoPago}{' '}
                            <span className="text-muted-foreground font-normal">
                              ({m.cantidadPagos} pagos)
                            </span>
                          </span>
                          <span className="tabular-nums">
                            {moneda} {m.total}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Top Productos */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Top Productos Más Vendidos (Rango)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {(core?.topProductos.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    Sin ventas de productos en el rango seleccionado.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto</TableHead>
                        <TableHead className="text-right">Cant.</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {core?.topProductos.map((p, idx) => (
                        <TableRow key={`${p.varianteId ?? p.nombre}-${idx}`}>
                          <TableCell>
                            <div className="font-semibold text-xs">
                              {p.nombre}
                            </div>
                            <div className="text-[11px] font-mono text-muted-foreground">
                              {p.sku ?? 'Comodín'}
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {p.cantidadVendida}
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold tabular-nums">
                            {moneda} {p.totalVendido}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            {/* Alertas Stock Crítico */}
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-base">
                  Alertas de Stock Crítico ({core?.alertasStockCriticoCount ?? 0})
                </CardTitle>
                <Link to="/inventario">
                  <Button size="sm" variant="outline">
                    <Package className="w-3.5 h-3.5" />
                    Ir a Inventario
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                {(core?.alertasStockCritico.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    Todo el catálogo está por encima de su stock mínimo.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto / SKU</TableHead>
                        <TableHead className="text-right">Actual</TableHead>
                        <TableHead className="text-right">Mínimo</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {core?.alertasStockCritico.map((s) => (
                        <TableRow key={s.varianteId}>
                          <TableCell>
                            <div className="font-semibold text-xs">
                              {s.productoNombre}
                            </div>
                            <div className="text-[11px] font-mono text-muted-foreground">
                              {s.sku}
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold text-red-600 tabular-nums">
                            {s.cantidad} {s.unidadMedida}
                          </TableCell>
                          <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                            {s.stockMinimo} {s.unidadMedida}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            {/* Ventas por Día */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Ventas Diarias en el Rango
                </CardTitle>
              </CardHeader>
              <CardContent>
                {(core?.ventasPorDia.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    Sin movimientos diarios en el rango seleccionado.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fecha</TableHead>
                        <TableHead className="text-right">Ventas</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {core?.ventasPorDia.map((d) => (
                        <TableRow key={d.fecha}>
                          <TableCell className="text-xs font-medium">
                            {d.fecha}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {d.cantidad}
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold tabular-nums">
                            {moneda} {d.total}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : tab === 'ventas' ? (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col lg:flex-row gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={ventasSearch}
                  onChange={(e) => {
                    setVentasSearch(e.target.value);
                    setVentasPage(1);
                  }}
                  placeholder="Buscar por comprobante, cliente o producto..."
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={estadoFilter}
                  onChange={(e) => {
                    setEstadoFilter(e.target.value);
                    setVentasPage(1);
                  }}
                  className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-xs"
                >
                  <option value="">Todos los estados</option>
                  <option value={EstadoVenta.COMPLETADA}>COMPLETADA</option>
                  <option value={EstadoVenta.ANULADA}>ANULADA</option>
                </select>

                <select
                  value={syncFilter}
                  onChange={(e) => {
                    setSyncFilter(e.target.value);
                    setVentasPage(1);
                  }}
                  className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-xs"
                >
                  <option value="">Toda sincronización</option>
                  <option value={EstadoSincronizacion.COMPLETADO}>
                    COMPLETADO
                  </option>
                  <option value={EstadoSincronizacion.COMPLETADO_CON_ALERTAS}>
                    COMPLETADO_CON_ALERTAS
                  </option>
                </select>

                <select
                  value={comprobanteFilter}
                  onChange={(e) => {
                    setComprobanteFilter(e.target.value);
                    setVentasPage(1);
                  }}
                  className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-xs"
                >
                  <option value="">Todos los comprobantes</option>
                  {Object.values(TipoComprobante).map((tc) => (
                    <option key={tc} value={tc}>
                      {tc}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Comprobante</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Cliente / Cajero</TableHead>
                  <TableHead>Pagos</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ventasQuery.isLoading && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      Cargando historial de ventas...
                    </TableCell>
                  </TableRow>
                )}

                {!ventasQuery.isLoading &&
                  ventasQuery.data?.items.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                        No se encontraron ventas con los filtros actuales.
                      </TableCell>
                    </TableRow>
                  )}

                {ventasQuery.data?.items.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>
                      <div className="font-mono text-xs font-bold">
                        {v.numeroComprobante ?? v.id.slice(0, 8)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {v.tipoComprobante} ({v.detalles.length} ítems)
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(v.fechaEmision).toLocaleString('es-PE', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-semibold">
                        {v.cliente
                          ? `${v.cliente.nombres} ${v.cliente.apellidos ?? ''}`.trim()
                          : 'Público General'}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Cajero: {v.usuarioNombre}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {v.pagos
                        .map((p) => `${p.metodoPago} (${moneda} ${p.monto})`)
                        .join(' + ')}
                    </TableCell>
                    <TableCell className="text-right font-bold tabular-nums">
                      {moneda} {v.totalVenta}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1 items-start">
                        <Badge
                          variant={
                            v.estado === EstadoVenta.COMPLETADA
                              ? 'default'
                              : 'destructive'
                          }
                        >
                          {v.estado}
                        </Badge>
                        {v.estadoSincronizacion ===
                          EstadoSincronizacion.COMPLETADO_CON_ALERTAS && (
                          <Badge variant="destructive" className="text-[10px]">
                            Sobreventa Offline
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setTicketVenta(v)}
                          title="Ver / Reimprimir Ticket 80mm"
                        >
                          <Printer className="w-4 h-4" />
                        </Button>
                        {canAnular && v.estado === EstadoVenta.COMPLETADA && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setAnularTarget(v);
                              setMotivoAnulacion('');
                              setAnularError(null);
                            }}
                            title="Anular venta y revertir stock"
                          >
                            <Ban className="w-4 h-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {ventasQuery.data && ventasQuery.data.meta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                <span>
                  Página {ventasQuery.data.meta.page} de{' '}
                  {ventasQuery.data.meta.totalPages} (
                  {ventasQuery.data.meta.total} ventas)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ventasPage <= 1}
                    onClick={() => setVentasPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ventasPage >= ventasQuery.data.meta.totalPages}
                    onClick={() => setVentasPage((p) => p + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        /* Cierres / Reportes Z */
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Reportes Z y Turnos de Caja en {sucursalActual?.nombre}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Apertura</TableHead>
                  <TableHead>Cajero</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Esperado</TableHead>
                  <TableHead className="text-right">Contado</TableHead>
                  <TableHead className="text-right">Diferencia</TableHead>
                  <TableHead className="text-right">Reporte Z</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cierresQuery.isLoading && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      Cargando turnos...
                    </TableCell>
                  </TableRow>
                )}

                {cierresQuery.data?.items.map((t) => {
                  const diff = Number(t.diferencia);
                  return (
                    <TableRow key={t.id}>
                      <TableCell className="text-xs">
                        {new Date(t.fechaApertura).toLocaleString('es-PE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </TableCell>
                      <TableCell className="text-xs font-semibold">
                        {t.usuarioAperturaNombre}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            t.estado === EstadoCaja.ABIERTA
                              ? 'secondary'
                              : 'default'
                          }
                        >
                          {t.estado}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {moneda} {t.montoCalculadoSistema}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {t.estado === EstadoCaja.CERRADA
                          ? `${moneda} ${t.efectivoRealCaja}`
                          : '—'}
                      </TableCell>
                      <TableCell
                        className={`text-right text-xs font-bold tabular-nums ${
                          diff === 0
                            ? 'text-emerald-600'
                            : diff > 0
                              ? 'text-amber-600'
                              : 'text-red-600'
                        }`}
                      >
                        {t.estado === EstadoCaja.CERRADA
                          ? `${diff > 0 ? '+' : ''}${moneda} ${t.diferencia}`
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReporteZTurno(t)}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Reporte Z
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {cierresQuery.data && cierresQuery.data.meta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                <span>
                  Página {cierresQuery.data.meta.page} de{' '}
                  {cierresQuery.data.meta.totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cierresPage <= 1}
                    onClick={() => setCierresPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cierresPage >= cierresQuery.data.meta.totalPages}
                    onClick={() => setCierresPage((p) => p + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modal de Anulación Auditable */}
      <ModalPortal
        open={Boolean(anularTarget)}
        onClose={() => setAnularTarget(null)}
        maxWidthClass="max-w-md"
        title="Anular Comprobante"
        description={`Se revertirá el stock al inventario para ${anularTarget?.numeroComprobante ?? ''}.`}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setAnularTarget(null)}
              disabled={anularMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={anularMutation.isPending}
              onClick={() => {
                setAnularError(null);
                anularMutation.mutate();
              }}
            >
              {anularMutation.isPending ? 'Anulando...' : 'Confirmar Anulación'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {anularError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              {anularError}
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Motivo de anulación *
            </label>
            <textarea
              rows={3}
              value={motivoAnulacion}
              onChange={(e) => setMotivoAnulacion(e.target.value)}
              placeholder="Ej. Error de digitación, devolución de mercadería..."
              className="w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>
      </ModalPortal>

      <Ticket80mmModal
        open={Boolean(ticketVenta)}
        onClose={() => setTicketVenta(null)}
        venta={ticketVenta}
      />

      <ReporteZModal
        open={Boolean(reporteZTurno)}
        onClose={() => setReporteZTurno(null)}
        turno={reporteZTurno}
      />
    </div>
  );
}
