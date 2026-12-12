import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  type CajaTurnoDto,
  type CategoriaDto,
  CodigoModulo,
  EstadoGeneral,
  EstadoProducto,
  type InventarioItemDto,
  type PaginatedResponse,
  PERMISSIONS,
  type ProductoDto,
  TipoComprobante,
  type VarianteDto,
  type VentaDto,
} from '@saas-erp/shared';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calculator,
  CloudOff,
  LayoutGrid,
  List,
  Minus,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useOfflinePosStatus } from '@/hooks/useOfflinePosStatus';
import { apiClient, resolveAssetUrl } from '@/lib/api-client';
import {
  getPosSnapshot,
  type PosOfflineSnapshot,
  savePosSnapshot,
} from '@/lib/offline-db';
import { hasModule, hasPermission, useAuthStore } from '@/stores/auth.store';
import {
  calcLineSubtotalCents,
  type DescuentoTipo,
  formatCents,
  usePosStore,
} from '@/stores/pos.store';
import ClienteExpressModal from './ClienteExpressModal';
import ComodinModal from './ComodinModal';
import PaymentModal from './PaymentModal';
import Ticket80mmModal from './Ticket80mmModal';
import VariantModal from './VariantModal';
import VentasTurnoModal from './VentasTurnoModal';

type ViewMode = 'grid' | 'list';

export default function PosPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const empresaId = useAuthStore((s) => s.empresa?.id ?? null);
  const configuracion = useAuthStore((s) => s.configuracion);
  const modulosActivos = useAuthStore((s) => s.modulosActivos);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const sucursalesPermitidas = useAuthStore((s) => s.sucursalesPermitidas);

  const {
    isOnline,
    offlineSalesCount,
    syncAlertsCount,
    queuedSales,
    isSyncing,
    syncNow,
    dismissAlerts,
  } = useOfflinePosStatus();

  const [offlineSnapshot, setOfflineSnapshot] =
    useState<PosOfflineSnapshot | null>(null);

  const moneda = configuracion?.monedaSimbolo || 'S/';
  const permitirStockNegativo = configuracion?.permitirStockNegativo ?? false;
  const permitirComodin =
    (configuracion?.permitirVentaRapidaComodin ?? true) &&
    hasPermission(user, [PERMISSIONS.POS_VENTA_COMODIN]);
  const hasExtraDiscountPerm = hasPermission(user, [
    PERMISSIONS.POS_DESCUENTO_EXTRA,
  ]);
  const hasInventarioModule = hasModule(user, modulosActivos, [
    CodigoModulo.INVENTARIO_BASE,
  ]);
  const hasCajaModule = hasModule(user, modulosActivos, [
    CodigoModulo.CAJA_TURNOS,
  ]);

  const sucursalActual = sucursalesPermitidas.find(
    (s) => s.id === sucursalActivaId,
  );

  const [search, setSearch] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const [variantModalProduct, setVariantModalProduct] =
    useState<ProductoDto | null>(null);
  const [comodinModalOpen, setComodinModalOpen] = useState(false);
  const [clienteModalOpen, setClienteModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [ventasTurnoOpen, setVentasTurnoOpen] = useState(false);
  const [completedVenta, setCompletedVenta] = useState<VentaDto | null>(null);

  const items = usePosStore((s) => s.items);
  const cliente = usePosStore((s) => s.cliente);
  const tipoComprobante = usePosStore((s) => s.tipoComprobante);
  const descuentoTipo = usePosStore((s) => s.descuentoTipo);
  const descuentoValor = usePosStore((s) => s.descuentoValor);
  const syncSucursal = usePosStore((s) => s.syncSucursal);
  const addCatalogItem = usePosStore((s) => s.addCatalogItem);
  const addComodinItem = usePosStore((s) => s.addComodinItem);
  const updateItemCantidad = usePosStore((s) => s.updateItemCantidad);
  const stepItemCantidad = usePosStore((s) => s.stepItemCantidad);
  const removeItem = usePosStore((s) => s.removeItem);
  const setCliente = usePosStore((s) => s.setCliente);
  const setTipoComprobante = usePosStore((s) => s.setTipoComprobante);
  const setDescuento = usePosStore((s) => s.setDescuento);
  const clearCart = usePosStore((s) => s.clearCart);

  useEffect(() => {
    syncSucursal(sucursalActivaId);
  }, [sucursalActivaId, syncSucursal]);

  useEffect(() => {
    if (!empresaId || !sucursalActivaId) {
      setOfflineSnapshot(null);
      return;
    }
    getPosSnapshot(empresaId, sucursalActivaId).then((snap) => {
      setOfflineSnapshot(snap ?? null);
    });
  }, [empresaId, sucursalActivaId, offlineSalesCount]);

  const cajaQuery = useQuery({
    queryKey: ['caja-activa', sucursalActivaId],
    enabled: Boolean(sucursalActivaId) && hasCajaModule && isOnline,
    queryFn: async () => {
      const { data } = await apiClient.get<{ caja: CajaTurnoDto | null }>(
        '/caja/activa',
      );
      return data.caja;
    },
  });

  const categoriasQuery = useQuery({
    queryKey: ['pos-categorias'],
    enabled: hasInventarioModule && isOnline,
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<CategoriaDto>>(
        '/categorias',
        { params: { page: 1, limit: 100, estado: EstadoGeneral.ACTIVO } },
      );
      return data.items;
    },
  });

  const productosQuery = useQuery({
    queryKey: ['pos-productos', categoriaId],
    enabled: hasInventarioModule && isOnline,
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<ProductoDto>>(
        '/productos',
        {
          params: {
            page: 1,
            limit: 100,
            estado: EstadoProducto.ACTIVO,
            disponiblePos: 'true',
            ...(categoriaId ? { categoriaId } : {}),
          },
        },
      );
      return data.items;
    },
  });

  const inventarioQuery = useQuery({
    queryKey: ['pos-inventario', sucursalActivaId],
    enabled: Boolean(sucursalActivaId) && hasInventarioModule && isOnline,
    queryFn: async () => {
      const { data } = await apiClient.get<
        PaginatedResponse<InventarioItemDto>
      >('/inventario', { params: { page: 1, limit: 100 } });
      return data.items;
    },
  });

  // Guardar snapshot particionado empresaId:sucursalId cuando hay red
  useEffect(() => {
    if (
      !isOnline ||
      !empresaId ||
      !sucursalActivaId ||
      categoriaId !== '' ||
      !productosQuery.data ||
      !categoriasQuery.data
    ) {
      return;
    }

    const baseStock: Record<string, string> = {};
    for (const row of inventarioQuery.data ?? []) {
      baseStock[row.varianteId] = row.cantidad;
    }
    // Mantener descuento visual de ventas aún en cola offline
    for (const qSale of queuedSales) {
      for (const item of qSale.payload.items) {
        if (item.esComodin) continue;
        const curr = Number(baseStock[item.varianteId] ?? '0');
        const qty = Number(item.cantidad) || 0;
        baseStock[item.varianteId] = Number((curr - qty).toFixed(3)).toString();
      }
    }

    savePosSnapshot({
      empresaId,
      sucursalId: sucursalActivaId,
      productos: productosQuery.data,
      categorias: categoriasQuery.data,
      stockByVariante: baseStock,
      cajaActiva: cajaQuery.data ?? null,
    });
  }, [
    isOnline,
    empresaId,
    sucursalActivaId,
    categoriaId,
    productosQuery.data,
    categoriasQuery.data,
    inventarioQuery.data,
    cajaQuery.data,
    queuedSales,
  ]);

  const effectiveCategorias = useMemo(
    () => categoriasQuery.data ?? offlineSnapshot?.categorias ?? [],
    [categoriasQuery.data, offlineSnapshot],
  );

  const effectiveProductos = useMemo(() => {
    if (productosQuery.data) return productosQuery.data;
    const snap = offlineSnapshot?.productos ?? [];
    if (!categoriaId) return snap;
    return snap.filter((p) => p.categoriaId === categoriaId);
  }, [productosQuery.data, offlineSnapshot, categoriaId]);

  const stockByVariante = useMemo(() => {
    const map: Record<string, string> = {};
    if (inventarioQuery.data) {
      for (const row of inventarioQuery.data) {
        map[row.varianteId] = row.cantidad;
      }
      for (const qSale of queuedSales) {
        for (const item of qSale.payload.items) {
          if (item.esComodin) continue;
          const curr = Number(map[item.varianteId] ?? '0');
          const qty = Number(item.cantidad) || 0;
          map[item.varianteId] = Number((curr - qty).toFixed(3)).toString();
        }
      }
      return map;
    }
    return offlineSnapshot?.stockByVariante ?? {};
  }, [inventarioQuery.data, offlineSnapshot, queuedSales]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = effectiveProductos;
    if (!q) return list;
    return list.filter((p) => {
      if (p.nombre.toLowerCase().includes(q)) return true;
      if (p.motivoIconografico?.toLowerCase().includes(q)) return true;
      return p.variantes.some(
        (v) =>
          v.activo &&
          (v.sku.toLowerCase().includes(q) ||
            (v.codigoBarras ?? '').toLowerCase().includes(q)),
      );
    });
  }, [effectiveProductos, search]);

  const handleAddVariante = (
    producto: ProductoDto,
    variante: VarianteDto,
    cantidad = '1',
  ) => {
    const stockStr = stockByVariante[variante.id];
    const inCartQty = Number(
      items.find((i) => i.key === variante.id)?.cantidad ?? '0',
    );
    const nextQty = inCartQty + (Number(cantidad) || 1);

    if (
      !permitirStockNegativo &&
      stockStr !== undefined &&
      nextQty > Number(stockStr)
    ) {
      toast({
        title: 'Stock insuficiente',
        description: `${producto.nombre} (${variante.sku}) solo tiene ${stockStr} ${variante.unidadMedida} disponibles.`,
        variant: 'error',
      });
      return;
    }

    const attrsLabel = Object.values(variante.atributos ?? {}).join(' / ');
    addCatalogItem({
      varianteId: variante.id,
      sku: variante.sku,
      nombre: attrsLabel
        ? `${producto.nombre} (${attrsLabel})`
        : producto.nombre,
      unidadMedida: variante.unidadMedida,
      permiteDecimales: variante.permiteDecimales,
      precioUnitario: variante.precioVenta,
      stockDisponible: stockStr,
      cantidadInicial: cantidad,
    });
  };

  const handleProductClick = (producto: ProductoDto) => {
    const activeVariants = producto.variantes.filter((v) => v.activo);
    if (activeVariants.length === 0) return;
    if (activeVariants.length === 1 && !activeVariants[0].permiteDecimales) {
      handleAddVariante(producto, activeVariants[0], '1');
      return;
    }
    setVariantModalProduct(producto);
  };

  const findAndAddByCode = (rawCode: string): boolean => {
    const code = rawCode.trim().toLowerCase();
    if (!code) return false;

    for (const p of effectiveProductos) {
      const exactVar = p.variantes.find(
        (v) =>
          v.activo &&
          (v.sku.toLowerCase() === code ||
            (v.codigoBarras ?? '').toLowerCase() === code),
      );
      if (exactVar) {
        handleAddVariante(p, exactVar, '1');
        return true;
      }
    }
    return false;
  };

  const scanHandlerRef = useRef({
    findAndAddByCode,
    toast,
  });
  scanHandlerRef.current = { findAndAddByCode, toast };

  const hasOpenModal = Boolean(
    variantModalProduct ||
      comodinModalOpen ||
      clienteModalOpen ||
      paymentModalOpen ||
      ventasTurnoOpen ||
      completedVenta,
  );

  // Listener global para lectores de código de barras HID (ráfaga rápida + Enter sin foco en el buscador)
  useEffect(() => {
    if (hasOpenModal) return;

    let buffer = '';
    let lastKeyTime = 0;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        buffer = '';
        return;
      }

      const now = Date.now();
      if (now - lastKeyTime > 80) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter') {
        const scanned = buffer.trim();
        buffer = '';
        if (scanned.length < 3) return;
        e.preventDefault();

        const added = scanHandlerRef.current.findAndAddByCode(scanned);
        if (added) {
          setSearch('');
        } else {
          setSearch(scanned);
          scanHandlerRef.current.toast({
            title: 'Código no encontrado',
            description: `No hay un producto con SKU o código "${scanned}".`,
            variant: 'error',
          });
        }
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [hasOpenModal]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = search.trim();
    if (!code) return;

    if (findAndAddByCode(code)) {
      e.preventDefault();
      setSearch('');
    }
  };

  // Totales del carrito en centavos
  const brutoCents = useMemo(
    () =>
      items.reduce(
        (acc, item) =>
          acc + calcLineSubtotalCents(item.precioUnitario, item.cantidad),
        0,
      ),
    [items],
  );

  const descuentoNum = Number(descuentoValor) || 0;
  const descuentoCents = useMemo(() => {
    if (descuentoNum <= 0 || brutoCents <= 0) return 0;
    if (descuentoTipo === 'PORCENTAJE') {
      return Math.round((brutoCents * Math.min(100, descuentoNum)) / 100);
    }
    return Math.round(descuentoNum * 100);
  }, [brutoCents, descuentoTipo, descuentoNum]);

  const totalCents = Math.max(0, brutoCents - descuentoCents);
  const igvPct = Number(configuracion?.igvPorcentaje ?? '18');
  const subtotalNetoCents =
    igvPct > 0
      ? Math.round(totalCents / (1 + igvPct / 100))
      : totalCents;
  const igvCents = totalCents - subtotalNetoCents;

  // Validación de tope de descuento y autorización
  const limiteCajeroPct = Number(configuracion?.limiteDescuentoCajero ?? '60');
  const requiereAuthDesc = configuracion?.requiereAutorizacionDescuento ?? false;
  const descuentoPctEfectivo =
    brutoCents > 0 ? (descuentoCents / brutoCents) * 100 : 0;

  let discountError: string | null = null;
  if (descuentoCents > brutoCents) {
    discountError = 'El descuento supera el subtotal de la venta';
  } else if (descuentoCents > 0 && !hasExtraDiscountPerm) {
    if (requiereAuthDesc) {
      discountError = 'Tu empresa requiere autorización de supervisor para descuentos';
    } else if (descuentoPctEfectivo > limiteCajeroPct) {
      discountError = `Descuento (${descuentoPctEfectivo.toFixed(1)}%) supera tu límite (${limiteCajeroPct}%)`;
    }
  }

  const invalidQtyItem = items.find((i) => (Number(i.cantidad) || 0) <= 0);
  const cajaActiva = isOnline
    ? cajaQuery.data
    : (cajaQuery.data ?? offlineSnapshot?.cajaActiva ?? null);
  const isCajaOpen = !hasCajaModule || Boolean(cajaActiva);
  const canCharge =
    Boolean(sucursalActivaId) &&
    isCajaOpen &&
    items.length > 0 &&
    !invalidQtyItem &&
    !discountError;

  return (
    <div className="space-y-3">
      <PageHeader
        title="Punto de Venta"
        icon={ShoppingCart}
        badge={
          cajaActiva ? (
            <span className="inline-flex items-center gap-1">
              <Calculator className="w-3 h-3" /> Caja Abierta ({moneda}{' '}
              {cajaActiva.montoCalculadoSistema})
            </span>
          ) : (
            'Caja Cerrada'
          )
        }
        variant="emerald"
        className="sm:py-1.5 sm:px-3.5"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={isOnline ? 'secondary' : 'destructive'}
              className="gap-1 py-1 px-2.5"
            >
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                  En línea
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  Modo Offline
                </>
              )}
            </Badge>

            {offlineSalesCount > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={syncNow}
                disabled={isSyncing || !isOnline}
                className="border-amber-400 text-amber-700 dark:text-amber-300"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                />
                Sincronizar ({offlineSalesCount})
              </Button>
            )}

            {syncAlertsCount > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={async () => {
                  await dismissAlerts();
                  const canViewReportes =
                    hasModule(user, modulosActivos, [
                      CodigoModulo.REPORTES_CORE,
                    ]) && hasPermission(user, [PERMISSIONS.REPORTES_VER]);
                  if (canViewReportes) {
                    navigate(
                      '/reportes?tab=ventas&estadoSincronizacion=COMPLETADO_CON_ALERTAS',
                    );
                  } else {
                    setVentasTurnoOpen(true);
                  }
                }}
                title="Ver comprobantes sincronizados con alerta de sobreventa (COMPLETADO_CON_ALERTAS)"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {syncAlertsCount} Alerta(s) Sobreventa
              </Button>
            )}

            {isOnline && cajaActiva && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setVentasTurnoOpen(true)}
              >
                <Receipt className="w-4 h-4" />
                Ventas del Turno
              </Button>
            )}

            {permitirComodin && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setComodinModalOpen(true)}
              >
                <Zap className="w-4 h-4 text-amber-500" />
                Venta Rápida
              </Button>
            )}
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/80 p-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Vista Grid"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Vista Compacta"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        }
      />

      {/* Alerta de Modo Offline sin snapshot */}
      {!isOnline && effectiveProductos.length === 0 && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 flex items-center gap-2.5 text-sm text-red-800 dark:text-red-300">
          <CloudOff className="w-5 h-5 shrink-0" />
          <span>
            Estás sin conexión y no hay catálogo en caché para esta sucursal. Conéctate una vez para descargar el catálogo local.
          </span>
        </div>
      )}

      {/* Alerta de Caja Cerrada bloqueando cobro */}
      {!cajaQuery.isLoading && hasCajaModule && !cajaActiva && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>
              <strong>Turno de caja cerrado:</strong> Debes abrir caja en{' '}
              <strong>{sucursalActual?.nombre}</strong> antes de poder cobrar
              ventas.
            </span>
          </div>
          <Link to="/caja">
            <Button size="sm" variant="default">
              <Calculator className="w-4 h-4" />
              Abrir Caja
            </Button>
          </Link>
        </div>
      )}

      {/* Layout principal POS: Catálogo (izq) + Carrito (der) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Panel Catálogo */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-3">
          <Card className="p-3.5 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Buscar producto por nombre, SKU o escanear código de barras (Enter)..."
                className="pl-9 h-11"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setCategoriaId('')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  categoriaId === ''
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-slate-100 dark:bg-slate-800 text-muted-foreground hover:text-foreground'
                }`}
              >
                Todas
              </button>
              {effectiveCategorias.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoriaId(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    categoriaId === cat.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-slate-100 dark:bg-slate-800 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {cat.nombre}
                </button>
              ))}
            </div>
          </Card>

          {/* Productos Grid / Lista */}
          <div className="max-h-[calc(100vh-225px)] overflow-y-auto custom-scrollbar pr-1">
            {productosQuery.isLoading ? (
              <Card className="p-10 text-center text-sm text-muted-foreground">
                Cargando catálogo POS...
              </Card>
            ) : filteredProducts.length === 0 ? (
              <Card className="p-10 text-center text-sm text-muted-foreground space-y-2">
                <Package className="w-8 h-8 mx-auto opacity-40" />
                <p>No hay productos disponibles para POS con el filtro actual.</p>
              </Card>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {filteredProducts.map((p) => {
                  const activeVars = p.variantes.filter((v) => v.activo);
                  const firstVar = activeVars[0];
                  if (!firstVar) return null;
                  const thumb = resolveAssetUrl(p.imagenUrl);
                  const singleStock =
                    activeVars.length === 1
                      ? stockByVariante[firstVar.id]
                      : undefined;
                  const outOfStock =
                    !permitirStockNegativo &&
                    singleStock !== undefined &&
                    Number(singleStock) <= 0;

                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => handleProductClick(p)}
                      className={`group text-left rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111827] p-3 shadow-sm hover:border-primary/60 hover:shadow-md transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                        outOfStock ? 'opacity-50 cursor-not-allowed' : ''
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden relative">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={p.nombre}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <Package className="w-7 h-7 text-muted-foreground opacity-45" />
                          )}
                          {activeVars.length > 1 && (
                            <Badge className="absolute top-1.5 right-1.5 text-[10px]">
                              {activeVars.length} var.
                            </Badge>
                          )}
                        </div>
                        <div className="font-semibold text-xs sm:text-sm line-clamp-2 leading-tight">
                          {p.nombre}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1">
                        <span className="font-extrabold text-sm text-primary tabular-nums">
                          {moneda} {firstVar.precioVenta}
                        </span>
                        {singleStock !== undefined && (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              Number(singleStock) <= 0
                                ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-muted-foreground'
                            }`}
                          >
                            {singleStock} {firstVar.unidadMedida}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredProducts.map((p) => {
                  const activeVars = p.variantes.filter((v) => v.activo);
                  const firstVar = activeVars[0];
                  if (!firstVar) return null;
                  const singleStock =
                    activeVars.length === 1
                      ? stockByVariante[firstVar.id]
                      : undefined;
                  const outOfStock =
                    !permitirStockNegativo &&
                    singleStock !== undefined &&
                    Number(singleStock) <= 0;

                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => handleProductClick(p)}
                      className={`w-full text-left rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111827] px-3.5 py-2.5 hover:border-primary/60 transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        outOfStock ? 'opacity-50 cursor-not-allowed' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">
                          {p.nombre}
                        </div>
                        <div className="text-xs text-muted-foreground flex items-center gap-2">
                          <span className="font-mono">{firstVar.sku}</span>
                          {p.categoria && <span>• {p.categoria.nombre}</span>}
                          {activeVars.length > 1 && (
                            <Badge variant="outline" className="text-[10px]">
                              {activeVars.length} variantes
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {singleStock !== undefined && (
                          <Badge
                            variant={
                              Number(singleStock) <= 0
                                ? 'destructive'
                                : 'secondary'
                            }
                          >
                            {singleStock} {firstVar.unidadMedida}
                          </Badge>
                        )}
                        <span className="font-extrabold text-sm text-primary tabular-nums">
                          {moneda} {firstVar.precioVenta}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Panel Carrito & Cobro */}
        <Card className="lg:col-span-5 xl:col-span-4 p-4 space-y-4 sticky top-4">
          {/* Cliente Express & Comprobante */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setClienteModalOpen(true)}
              className="h-10 px-3 rounded-lg border border-input bg-slate-50/70 dark:bg-slate-900/40 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-xs font-semibold truncate cursor-pointer"
            >
              {cliente ? (
                <>
                  <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">{cliente.nombres}</span>
                </>
              ) : (
                <>
                  <Users className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span className="truncate">Público General</span>
                </>
              )}
            </button>

            <select
              value={tipoComprobante}
              onChange={(e) =>
                setTipoComprobante(e.target.value as TipoComprobante)
              }
              className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-2.5 text-xs font-semibold"
            >
              {Object.values(TipoComprobante).map((tc) => (
                <option key={tc} value={tc}>
                  {tc.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>

          {/* Lista de Ítems */}
          <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-2 border-y border-slate-200/80 dark:border-slate-800/80 py-3">
            {items.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground space-y-1.5">
                <ShoppingBag className="w-7 h-7 mx-auto opacity-35" />
                <p>El carrito está vacío. Toca un producto para agregar.</p>
              </div>
            ) : (
              items.map((item) => {
                const lineCents = calcLineSubtotalCents(
                  item.precioUnitario,
                  item.cantidad,
                );
                return (
                  <div
                    key={item.key}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 p-2.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-xs leading-snug truncate">
                          {item.nombre}
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                          <span>
                            {moneda} {item.precioUnitario} / {item.unidadMedida}
                          </span>
                          {item.esComodin && (
                            <Badge variant="outline" className="text-[9px] py-0">
                              Comodín
                            </Badge>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        className="p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                        title="Quitar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            stepItemCantidad(
                              item.key,
                              item.permiteDecimales ? -0.5 : -1,
                            )
                          }
                          className="w-7 h-7 rounded-md border border-input bg-white dark:bg-[#111827] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        {item.permiteDecimales ? (
                          <Input
                            type="number"
                            step="0.001"
                            min="0.001"
                            value={item.cantidad}
                            onChange={(e) =>
                              updateItemCantidad(item.key, e.target.value)
                            }
                            className="w-20 h-7 text-center text-xs font-bold px-1"
                          />
                        ) : (
                          <span className="w-10 text-center text-xs font-bold tabular-nums">
                            {item.cantidad}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            stepItemCantidad(
                              item.key,
                              item.permiteDecimales ? 0.5 : 1,
                            )
                          }
                          className="w-7 h-7 rounded-md border border-input bg-white dark:bg-[#111827] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="font-bold text-sm tabular-nums">
                        {moneda} {formatCents(lineCents)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Descuento */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                Descuento
              </span>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-input p-0.5 bg-slate-50 dark:bg-slate-900">
                  {(['MONTO', 'PORCENTAJE'] as DescuentoTipo[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDescuento(t, descuentoValor)}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                        descuentoTipo === t
                          ? 'bg-white dark:bg-[#111827] text-foreground shadow-xs'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {t === 'MONTO' ? moneda : '%'}
                    </button>
                  ))}
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={descuentoValor}
                  onChange={(e) =>
                    setDescuento(descuentoTipo, e.target.value)
                  }
                  className="w-24 h-8 text-right text-xs font-bold"
                />
              </div>
            </div>
            {discountError && (
              <p className="text-[11px] text-destructive font-medium">
                {discountError}
              </p>
            )}
          </div>

          {/* Totales */}
          <div className="space-y-1 text-xs pt-1">
            <div className="flex justify-between text-muted-foreground">
              <span>Op. Gravada</span>
              <span className="tabular-nums">
                {moneda} {formatCents(subtotalNetoCents)}
              </span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>IGV ({igvPct}%)</span>
              <span className="tabular-nums">
                {moneda} {formatCents(igvCents)}
              </span>
            </div>
            {descuentoCents > 0 && (
              <div className="flex justify-between text-amber-600 dark:text-amber-400">
                <span>Descuento</span>
                <span className="tabular-nums">
                  -{moneda} {formatCents(descuentoCents)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-sm font-bold">Total</span>
              <span className="text-2xl font-extrabold text-primary tabular-nums">
                {moneda} {formatCents(totalCents)}
              </span>
            </div>
          </div>

          {/* Acciones Cobro */}
          <div className="flex gap-2">
            {items.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={clearCart}
                title="Vaciar carrito"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
            <Button
              size="lg"
              className="flex-1 h-12 text-base font-bold"
              disabled={!canCharge}
              onClick={() => setPaymentModalOpen(true)}
            >
              Cobrar {moneda} {formatCents(totalCents)}
            </Button>
          </div>
        </Card>
      </div>

      {/* Modales Operativos */}
      <VariantModal
        open={Boolean(variantModalProduct)}
        onClose={() => setVariantModalProduct(null)}
        producto={variantModalProduct}
        stockByVariante={stockByVariante}
        permitirStockNegativo={permitirStockNegativo}
        onSelect={(variante, cantidad) => {
          if (variantModalProduct) {
            handleAddVariante(variantModalProduct, variante, cantidad);
          }
        }}
      />

      <ComodinModal
        open={comodinModalOpen}
        onClose={() => setComodinModalOpen(false)}
        onAdd={(item) => addComodinItem(item)}
      />

      <ClienteExpressModal
        open={clienteModalOpen}
        onClose={() => setClienteModalOpen(false)}
        selectedCliente={cliente}
        onSelect={(c) => setCliente(c)}
      />

      <PaymentModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        totalCents={totalCents}
        cajaTurnoId={cajaActiva?.id ?? null}
        onSaleCompleted={(venta) => setCompletedVenta(venta)}
      />

      <Ticket80mmModal
        open={Boolean(completedVenta)}
        onClose={() => setCompletedVenta(null)}
        venta={completedVenta}
      />

      <VentasTurnoModal
        open={ventasTurnoOpen}
        onClose={() => setVentasTurnoOpen(false)}
        cajaTurnoId={cajaActiva?.id ?? null}
        onSelectReprint={(v) => setCompletedVenta(v)}
      />
    </div>
  );
}
