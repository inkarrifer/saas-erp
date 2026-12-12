import { useState } from 'react';
import {
  type CategoriaDto,
  EstadoGeneral,
  EstadoProducto,
  type PaginatedResponse,
  PERMISSIONS,
  type ProductoDto,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Edit3,
  FolderTree,
  Package,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { AlertDialog } from '@/components/ui/alert-dialog';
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
import { useToast } from '@/components/ui/toast';
import {
  apiClient,
  getApiErrorMessage,
  resolveAssetUrl,
} from '@/lib/api-client';
import { hasPermission, useAuthStore } from '@/stores/auth.store';
import CategoriasPanel from './CategoriasPanel';
import ProductoFormModal from './ProductoFormModal';

type CatalogTab = 'productos' | 'categorias';

export default function ProductosPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');
  const canManage = hasPermission(user, [PERMISSIONS.CATALOGO_GESTIONAR]);

  const [tab, setTab] = useState<CatalogTab>('productos');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('');
  const [canalFilter, setCanalFilter] = useState<'ALL' | 'POS' | 'WEB'>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductoDto | null>(null);
  const [estadoTarget, setEstadoTarget] = useState<ProductoDto | null>(null);

  const categoriasSelectQuery = useQuery({
    queryKey: ['categorias-select'],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<CategoriaDto>>(
        '/categorias',
        {
          params: {
            page: 1,
            limit: 100,
            estado: EstadoGeneral.ACTIVO,
          },
        },
      );
      return data.items;
    },
  });

  const productosQuery = useQuery({
    queryKey: [
      'productos',
      page,
      search,
      categoriaFilter,
      estadoFilter,
      canalFilter,
    ],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<ProductoDto>>(
        '/productos',
        {
          params: {
            page,
            limit: 12,
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(categoriaFilter ? { categoriaId: categoriaFilter } : {}),
            ...(estadoFilter ? { estado: estadoFilter } : {}),
            ...(canalFilter === 'POS' ? { disponiblePos: 'true' } : {}),
            ...(canalFilter === 'WEB' ? { disponibleWeb: 'true' } : {}),
          },
        },
      );
      return data;
    },
  });

  const estadoMutation = useMutation({
    mutationFn: (p: ProductoDto) => {
      const nextEstado =
        p.estado === EstadoProducto.INACTIVO
          ? EstadoProducto.ACTIVO
          : EstadoProducto.INACTIVO;
      return apiClient.patch(`/productos/${p.id}/estado`, {
        estado: nextEstado,
      });
    },
    onSuccess: (_, p) => {
      queryClient.invalidateQueries({ queryKey: ['productos'] });
      setEstadoTarget(null);
      toast({
        title:
          p.estado === EstadoProducto.INACTIVO
            ? 'Producto restaurado'
            : 'Producto archivado',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error actualizando estado',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
    },
  });

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (p: ProductoDto) => {
    setEditing(p);
    setModalOpen(true);
  };

  const meta = productosQuery.data?.meta;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catálogo de Productos"
        subtitle="Productos omnicanal, variantes JSONB, unidades de medida decimales e imágenes"
        icon={Package}
        badge={`${meta?.total ?? 0} productos`}
        variant="indigo"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/80 p-1">
              <button
                type="button"
                onClick={() => setTab('productos')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'productos'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                Productos
              </button>
              <button
                type="button"
                onClick={() => setTab('categorias')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'categorias'
                    ? 'bg-white dark:bg-[#111827] text-foreground shadow-sm border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <FolderTree className="w-3.5 h-3.5" />
                Categorías
              </button>
            </div>

            {canManage && tab === 'productos' && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="w-4 h-4" />
                Nuevo Producto
              </Button>
            )}
          </div>
        }
      />

      {tab === 'categorias' ? (
        <CategoriasPanel canManage={canManage} />
      ) : (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col lg:flex-row gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar por nombre, SKU o código de barras..."
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={categoriaFilter}
                  onChange={(e) => {
                    setCategoriaFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                >
                  <option value="">Todas las categorías</option>
                  {categoriasSelectQuery.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>

                <select
                  value={estadoFilter}
                  onChange={(e) => {
                    setEstadoFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                >
                  <option value="">Todos los estados</option>
                  <option value={EstadoProducto.ACTIVO}>ACTIVO</option>
                  <option value={EstadoProducto.BORRADOR}>BORRADOR</option>
                  <option value={EstadoProducto.INACTIVO}>INACTIVO</option>
                </select>

                <select
                  value={canalFilter}
                  onChange={(e) => {
                    setCanalFilter(e.target.value as 'ALL' | 'POS' | 'WEB');
                    setPage(1);
                  }}
                  className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                >
                  <option value="ALL">Todos los canales</option>
                  <option value="POS">Disponible POS</option>
                  <option value="WEB">Disponible Web</option>
                </select>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Variantes & SKUs</TableHead>
                  <TableHead>Canales</TableHead>
                  <TableHead>Estado</TableHead>
                  {canManage && <TableHead className="text-right">Acciones</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {productosQuery.isLoading && (
                  <TableRow>
                    <TableCell
                      colSpan={canManage ? 6 : 5}
                      className="text-center py-8 text-muted-foreground"
                    >
                      Cargando catálogo...
                    </TableCell>
                  </TableRow>
                )}

                {!productosQuery.isLoading &&
                  productosQuery.data?.items.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={canManage ? 6 : 5}
                        className="text-center py-10 text-muted-foreground"
                      >
                        <div className="flex flex-col items-center gap-2">
                          <Package className="w-8 h-8 opacity-40" />
                          <span>No se encontraron productos con los filtros actuales</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}

                {productosQuery.data?.items.map((p) => {
                  const thumb = resolveAssetUrl(p.imagenUrl);
                  const firstVar = p.variantes[0];
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={p.nombre}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-5 h-5 text-muted-foreground opacity-60" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold truncate max-w-[240px]">
                              {p.nombre}
                            </div>
                            <div className="text-xs text-muted-foreground truncate max-w-[240px]">
                              {p.motivoIconografico || p.descripcion || '—'}
                            </div>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        {p.categoria ? (
                          <Badge variant="secondary">{p.categoria.nombre}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Sin categoría
                          </span>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Badge variant="outline">
                              {p.variantes.length}{' '}
                              {p.variantes.length === 1 ? 'variante' : 'variantes'}
                            </Badge>
                            {firstVar && (
                              <span className="text-xs font-mono text-muted-foreground">
                                {firstVar.sku}
                              </span>
                            )}
                          </div>
                          {firstVar && (
                            <div className="text-xs font-semibold">
                              {moneda} {firstVar.precioVenta}
                              <span className="ml-1.5 font-normal text-muted-foreground">
                                ({firstVar.unidadMedida}
                                {firstVar.permiteDecimales ? ' • decimal' : ''})
                              </span>
                            </div>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {p.disponiblePos && (
                            <Badge variant="secondary">POS</Badge>
                          )}
                          {p.disponibleWeb && (
                            <Badge variant="outline">Web</Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant={
                            p.estado === EstadoProducto.ACTIVO
                              ? 'default'
                              : p.estado === EstadoProducto.BORRADOR
                                ? 'secondary'
                                : 'destructive'
                          }
                        >
                          {p.estado}
                        </Badge>
                      </TableCell>

                      {canManage && (
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openEdit(p)}
                              title="Editar producto y variantes"
                            >
                              <Edit3 className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEstadoTarget(p)}
                              title={
                                p.estado === EstadoProducto.INACTIVO
                                  ? 'Restaurar producto'
                                  : 'Archivar producto'
                              }
                            >
                              {p.estado === EstadoProducto.INACTIVO ? (
                                <RotateCcw className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Archive className="w-4 h-4 text-amber-600" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                <span>
                  Página {meta.page} de {meta.totalPages} ({meta.total} productos)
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

      <ProductoFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        producto={editing}
        categorias={categoriasSelectQuery.data ?? []}
      />

      <AlertDialog
        open={Boolean(estadoTarget)}
        onClose={() => setEstadoTarget(null)}
        onConfirm={async () => {
          if (estadoTarget) {
            await estadoMutation.mutateAsync(estadoTarget);
          }
        }}
        loading={estadoMutation.isPending}
        variant={
          estadoTarget?.estado === EstadoProducto.INACTIVO
            ? 'default'
            : 'destructive'
        }
        title={
          estadoTarget?.estado === EstadoProducto.INACTIVO
            ? '¿Restaurar producto?'
            : '¿Archivar producto?'
        }
        description={
          estadoTarget?.estado === EstadoProducto.INACTIVO
            ? `El producto "${estadoTarget?.nombre}" volverá a estado ACTIVO en el catálogo.`
            : `El producto "${estadoTarget?.nombre}" pasará a estado INACTIVO sin perder su historial ni sus SKUs.`
        }
        confirmLabel={
          estadoTarget?.estado === EstadoProducto.INACTIVO
            ? 'Restaurar'
            : 'Archivar'
        }
      />
    </div>
  );
}
