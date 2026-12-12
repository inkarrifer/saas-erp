import { useState } from 'react';
import {
  type CategoriaDto,
  EstadoGeneral,
  type InventarioConsolidadoItemDto,
  type InventarioItemDto,
  type InventarioResumenDto,
  type PaginatedResponse,
  PERMISSIONS,
} from '@saas-erp/shared';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRightLeft,
  Boxes,
  Building2,
  DollarSign,
  Grid3x3,
  History,
  Package,
  PackagePlus,
  Search,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import KpiCard from '@/components/KpiCard';
import PageHeader from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiClient, resolveAssetUrl } from '@/lib/api-client';
import { hasPermission, useAuthStore } from '@/stores/auth.store';
import KardexPanel from './KardexPanel';
import MatrizStockModal from './MatrizStockModal';
import MovimientoModal, { type MovimientoModalMode } from './MovimientoModal';
import TransferenciaModal from './TransferenciaModal';

type InventarioTab = 'existencias' | 'consolidado' | 'kardex';

export default function InventarioPage() {
  const user = useAuthStore((s) => s.user);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const sucursalesPermitidas = useAuthStore((s) => s.sucursalesPermitidas);
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const canAdjust = hasPermission(user, [PERMISSIONS.INVENTARIO_AJUSTAR]);
  const canTransfer = hasPermission(user, [PERMISSIONS.INVENTARIO_TRANSFERIR]);

  const sucursalActual = sucursalesPermitidas.find(
    (s) => s.id === sucursalActivaId,
  );

  const [tab, setTab] = useState<InventarioTab>('existencias');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState('');
  const [soloCritico, setSoloCritico] = useState(false);
  const [soloConStock, setSoloConStock] = useState(false);

  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movModalMode, setMovModalMode] =
    useState<MovimientoModalMode>('AJUSTE');
  const [selectedItem, setSelectedItem] = useState<InventarioItemDto | null>(
    null,
  );

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferInitialItem, setTransferInitialItem] =
    useState<InventarioItemDto | null>(null);
  const [matrizItem, setMatrizItem] =
    useState<InventarioConsolidadoItemDto | null>(null);

  const [kardexVarianteId, setKardexVarianteId] = useState<string | null>(null);
  const [kardexVarianteLabel, setKardexVarianteLabel] = useState<string | null>(
    null,
  );

  const categoriasQuery = useQuery({
    queryKey: ['categorias-select'],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<CategoriaDto>>(
        '/categorias',
        { params: { page: 1, limit: 100, estado: EstadoGeneral.ACTIVO } },
      );
      return data.items;
    },
  });

  const resumenQuery = useQuery({
    queryKey: ['inventario-resumen', sucursalActivaId],
    enabled: Boolean(sucursalActivaId),
    queryFn: async () => {
      const { data } = await apiClient.get<InventarioResumenDto>(
        '/inventario/resumen',
      );
      return data;
    },
  });

  const inventarioQuery = useQuery({
    queryKey: [
      'inventario',
      sucursalActivaId,
      page,
      search,
      categoriaFilter,
      soloCritico,
      soloConStock,
    ],
    enabled: Boolean(sucursalActivaId) && tab === 'existencias',
    queryFn: async () => {
      const { data } = await apiClient.get<
        PaginatedResponse<InventarioItemDto>
      >('/inventario', {
        params: {
          page,
          limit: 12,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(categoriaFilter ? { categoriaId: categoriaFilter } : {}),
          ...(soloCritico ? { soloStockCritico: 'true' } : {}),
          ...(soloConStock ? { soloConStock: 'true' } : {}),
        },
      });
      return data;
    },
  });

  const consolidadoQuery = useQuery({
    queryKey: ['inventario-consolidado', page, search, categoriaFilter],
    enabled: Boolean(sucursalActivaId) && tab === 'consolidado',
    queryFn: async () => {
      const { data } = await apiClient.get<
        PaginatedResponse<InventarioConsolidadoItemDto>
      >('/inventario/consolidado', {
        params: {
          page,
          limit: 12,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(categoriaFilter ? { categoriaId: categoriaFilter } : {}),
        },
      });
      return data;
    },
  });

  const openMovModal = (
    item: InventarioItemDto,
    mode: MovimientoModalMode,
  ) => {
    setSelectedItem(item);
    setMovModalMode(mode);
    setMovModalOpen(true);
  };

  const openTransferModal = (item: InventarioItemDto | null) => {
    setTransferInitialItem(item);
    setTransferModalOpen(true);
  };

  const goToVarianteKardex = (item: InventarioItemDto) => {
    setKardexVarianteId(item.varianteId);
    setKardexVarianteLabel(`${item.productoNombre} (${item.sku})`);
    setTab('kardex');
  };

  const resumen = resumenQuery.data;
  const meta = inventarioQuery.data?.meta;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventario Multi-Sucursal"
        subtitle={`Existencias, alertas de stock mínimo, transferencias y Kardex — ${sucursalActual?.nombre ?? 'Sucursal activa'}`}
        icon={Boxes}
        badge={sucursalActual?.nombre ?? 'Sucursal'}
        variant="purple"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/80 p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('existencias');
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'existencias'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <Boxes className="w-3.5 h-3.5" />
                Sucursal Activa
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('consolidado');
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'consolidado'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Todas las Sucursales
              </button>
              <button
                type="button"
                onClick={() => setTab('kardex')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'kardex'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Kardex
              </button>
            </div>

            {canTransfer && sucursalesPermitidas.length > 1 && (
              <Button
                size="sm"
                onClick={() => openTransferModal(null)}
                disabled={!sucursalActivaId}
              >
                <ArrowRightLeft className="w-4 h-4" />
                Transferir
              </Button>
            )}
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="SKUs Activos"
          value={resumen?.totalSkus ?? 0}
          hint="Variantes disponibles en catálogo"
          icon={Package}
          accent="indigo"
        />
        <KpiCard
          label="Stock Crítico"
          value={resumen?.totalStockCritico ?? 0}
          hint="Variantes en o bajo stock mínimo"
          icon={AlertTriangle}
          accent="amber"
        />
        <KpiCard
          label="Valorizado Costo"
          value={`${moneda} ${resumen?.valorCostoTotal ?? '0.00'}`}
          hint="Inventario actual al costo de compra"
          icon={DollarSign}
          accent="purple"
        />
        <KpiCard
          label="Valorizado Venta"
          value={`${moneda} ${resumen?.valorVentaTotal ?? '0.00'}`}
          hint="Potencial de venta en sucursal"
          icon={TrendingUp}
          accent="emerald"
        />
      </div>

      {!sucursalActivaId ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Selecciona una sucursal activa en la barra superior para consultar su inventario.
          </CardContent>
        </Card>
      ) : tab === 'kardex' ? (
        <KardexPanel
          varianteFilterId={kardexVarianteId}
          varianteFilterLabel={kardexVarianteLabel}
          onClearVarianteFilter={() => {
            setKardexVarianteId(null);
            setKardexVarianteLabel(null);
          }}
        />
      ) : tab === 'consolidado' ? (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar por nombre, SKU o código..."
                  className="pl-9"
                />
              </div>
              <select
                value={categoriaFilter}
                onChange={(e) => {
                  setCategoriaFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
              >
                <option value="">Todas las categorías</option>
                {categoriasQuery.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto / SKU</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead className="text-right">Stock Global</TableHead>
                  <TableHead>Desglose por Sucursal</TableHead>
                  {canAdjust && (
                    <TableHead className="text-right">Matriz</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {consolidadoQuery.isLoading && (
                  <TableRow>
                    <TableCell
                      colSpan={canAdjust ? 5 : 4}
                      className="text-center py-8 text-muted-foreground"
                    >
                      Cargando consolidado multi-sucursal...
                    </TableCell>
                  </TableRow>
                )}

                {consolidadoQuery.data?.items.map((item) => {
                  const thumb = resolveAssetUrl(item.productoImagenUrl);
                  return (
                    <TableRow key={item.varianteId}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={item.productoNombre}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-4 h-4 text-muted-foreground opacity-60" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate max-w-[220px]">
                              {item.productoNombre}
                            </div>
                            <div className="text-xs font-mono text-muted-foreground">
                              {item.sku}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {item.categoriaNombre ? (
                          <Badge variant="secondary">
                            {item.categoriaNombre}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          title={item.sucursales
                            .map((s) => `${s.sucursalNombre}: ${s.cantidad}`)
                            .join(' | ')}
                          className="inline-flex items-center gap-1 font-extrabold text-sm tabular-nums px-2.5 py-1 rounded-lg bg-primary/10 text-primary cursor-help"
                        >
                          {item.cantidadTotal} {item.unidadMedida}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          {item.sucursales.map((s) => (
                            <Badge
                              key={s.sucursalId}
                              variant={
                                Number(s.cantidad) > 0 ? 'outline' : 'secondary'
                              }
                              className="text-[11px] font-medium"
                            >
                              {s.sucursalNombre}:{' '}
                              <strong className="ml-1 tabular-nums">
                                {s.cantidad}
                              </strong>
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      {canAdjust && (
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setMatrizItem(item)}
                            title="Ajustar stock por matriz multi-sucursal"
                          >
                            <Grid3x3 className="w-3.5 h-3.5" />
                            Matriz
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {consolidadoQuery.data &&
              consolidadoQuery.data.meta.totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                  <span>
                    Página {consolidadoQuery.data.meta.page} de{' '}
                    {consolidadoQuery.data.meta.totalPages} (
                    {consolidadoQuery.data.meta.total} variantes)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page >= consolidadoQuery.data.meta.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Siguiente
                    </Button>
                  </div>
                </div>
              )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col lg:flex-row gap-3 justify-between">
              <div className="flex flex-col sm:flex-row gap-3 flex-1">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Buscar por nombre, SKU o código..."
                    className="pl-9"
                  />
                </div>

                <select
                  value={categoriaFilter}
                  onChange={(e) => {
                    setCategoriaFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                >
                  <option value="">Todas las categorías</option>
                  {categoriasQuery.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer px-3 py-2 rounded-lg border border-input bg-white dark:bg-[#0f172a]">
                  <input
                    type="checkbox"
                    checked={soloCritico}
                    onChange={(e) => {
                      setSoloCritico(e.target.checked);
                      setPage(1);
                    }}
                  />
                  Solo stock crítico
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer px-3 py-2 rounded-lg border border-input bg-white dark:bg-[#0f172a]">
                  <input
                    type="checkbox"
                    checked={soloConStock}
                    onChange={(e) => {
                      setSoloConStock(e.target.checked);
                      setPage(1);
                    }}
                  />
                  Solo con existencias
                </label>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto / Variante</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead className="text-right">Existencia</TableHead>
                  <TableHead className="text-right">Stock Mín.</TableHead>
                  <TableHead className="text-right">Precio Venta</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventarioQuery.isLoading && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                      Cargando existencias...
                    </TableCell>
                  </TableRow>
                )}

                {!inventarioQuery.isLoading &&
                  inventarioQuery.data?.items.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                        <div className="flex flex-col items-center gap-2">
                          <Boxes className="w-8 h-8 opacity-40" />
                          <span>No hay variantes para mostrar con los filtros actuales</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}

                {inventarioQuery.data?.items.map((item) => {
                  const thumb = resolveAssetUrl(item.productoImagenUrl);
                  const attrEntries = Object.entries(item.atributos ?? {});
                  const hasStock = Number(item.cantidad) > 0;
                  return (
                    <TableRow key={item.varianteId}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={item.productoNombre}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-4 h-4 text-muted-foreground opacity-60" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold truncate max-w-[240px]">
                              {item.productoNombre}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap text-xs text-muted-foreground">
                              <span className="font-mono">{item.sku}</span>
                              {attrEntries.slice(0, 2).map(([k, v]) => (
                                <Badge
                                  key={k}
                                  variant="outline"
                                  className="text-[10px] py-0 px-1.5"
                                >
                                  {k}: {String(v)}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        {item.categoriaNombre ? (
                          <Badge variant="secondary">
                            {item.categoriaNombre}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="inline-flex flex-col items-end gap-0.5">
                          <span className="font-bold tabular-nums">
                            {item.cantidad}{' '}
                            <span className="text-xs font-normal text-muted-foreground">
                              {item.unidadMedida}
                            </span>
                          </span>
                          {item.bajoStockMinimo ? (
                            <Badge variant="destructive" className="text-[10px]">
                              Stock crítico
                            </Badge>
                          ) : !item.tieneRegistroInventario ? (
                            <Badge variant="outline" className="text-[10px]">
                              Sin saldo inicial
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>

                      <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                        {item.stockMinimo} {item.unidadMedida}
                      </TableCell>

                      <TableCell className="text-right tabular-nums font-medium">
                        {moneda} {item.precioVenta}
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          {canAdjust && !item.tieneRegistroInventario && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openMovModal(item, 'SALDO_INICIAL')
                              }
                              title="Registrar saldo inicial"
                            >
                              <PackagePlus className="w-3.5 h-3.5" />
                              Inicial
                            </Button>
                          )}
                          {canAdjust && item.tieneRegistroInventario && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openMovModal(item, 'AJUSTE')}
                              title="Registrar ajuste positivo o negativo"
                            >
                              <SlidersHorizontal className="w-4 h-4" />
                            </Button>
                          )}
                          {canTransfer && hasStock && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openTransferModal(item)}
                              title="Transferir a otra sucursal"
                            >
                              <ArrowRightLeft className="w-4 h-4 text-primary" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => goToVarianteKardex(item)}
                            title="Ver Kardex de esta variante"
                          >
                            <History className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                <span>
                  Página {meta.page} de {meta.totalPages} ({meta.total}{' '}
                  variantes)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={meta.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={meta.page >= meta.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <MovimientoModal
        open={movModalOpen}
        onClose={() => {
          setMovModalOpen(false);
          setSelectedItem(null);
        }}
        item={selectedItem}
        mode={movModalMode}
      />

      <TransferenciaModal
        open={transferModalOpen}
        onClose={() => {
          setTransferModalOpen(false);
          setTransferInitialItem(null);
        }}
        initialItem={transferInitialItem}
      />

      <MatrizStockModal
        open={Boolean(matrizItem)}
        onClose={() => setMatrizItem(null)}
        item={matrizItem}
      />
    </div>
  );
}
