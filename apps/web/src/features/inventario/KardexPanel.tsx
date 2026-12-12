import { useState } from 'react';
import {
  type MovimientoInventarioDto,
  type PaginatedResponse,
  TipoMovimientoInventario,
} from '@saas-erp/shared';
import { useQuery } from '@tanstack/react-query';
import { History, Search, X } from 'lucide-react';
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
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

const TIPO_LABELS: Record<TipoMovimientoInventario, string> = {
  [TipoMovimientoInventario.SALDO_INICIAL]: 'Saldo Inicial',
  [TipoMovimientoInventario.VENTA]: 'Venta POS',
  [TipoMovimientoInventario.ANULACION_VENTA]: 'Anulación Venta',
  [TipoMovimientoInventario.COMPRA]: 'Compra',
  [TipoMovimientoInventario.AJUSTE_POSITIVO]: 'Ajuste (+)',
  [TipoMovimientoInventario.AJUSTE_NEGATIVO]: 'Ajuste (-)',
  [TipoMovimientoInventario.TRANSFERENCIA_SALIDA]: 'Transfer. Salida',
  [TipoMovimientoInventario.TRANSFERENCIA_ENTRADA]: 'Transfer. Entrada',
};

interface KardexPanelProps {
  varianteFilterId: string | null;
  varianteFilterLabel: string | null;
  onClearVarianteFilter: () => void;
}

export default function KardexPanel({
  varianteFilterId,
  varianteFilterLabel,
  onClearVarianteFilter,
}: KardexPanelProps) {
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [tipoFilter, setTipoFilter] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');

  const query = useQuery({
    queryKey: [
      'kardex',
      sucursalActivaId,
      page,
      search,
      tipoFilter,
      fechaDesde,
      fechaHasta,
      varianteFilterId,
    ],
    enabled: Boolean(sucursalActivaId),
    queryFn: async () => {
      const { data } = await apiClient.get<
        PaginatedResponse<MovimientoInventarioDto>
      >('/inventario/kardex', {
        params: {
          page,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(tipoFilter ? { tipo: tipoFilter } : {}),
          ...(fechaDesde ? { fechaDesde } : {}),
          ...(fechaHasta ? { fechaHasta } : {}),
          ...(varianteFilterId ? { varianteId: varianteFilterId } : {}),
        },
      });
      return data;
    },
  });

  const meta = query.data?.meta;

  return (
    <Card>
      <CardHeader className="pb-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por producto, SKU o nota..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={tipoFilter}
              onChange={(e) => {
                setTipoFilter(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
            >
              <option value="">Todos los movimientos</option>
              {Object.values(TipoMovimientoInventario).map((t) => (
                <option key={t} value={t}>
                  {TIPO_LABELS[t]}
                </option>
              ))}
            </select>

            <Input
              type="date"
              value={fechaDesde}
              onChange={(e) => {
                setFechaDesde(e.target.value);
                setPage(1);
              }}
              className="w-38"
              title="Desde"
            />
            <Input
              type="date"
              value={fechaHasta}
              onChange={(e) => {
                setFechaHasta(e.target.value);
                setPage(1);
              }}
              className="w-38"
              title="Hasta"
            />
          </div>
        </div>

        {varianteFilterId && (
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1.5 py-1">
              <span>Filtrando variante: {varianteFilterLabel ?? varianteFilterId}</span>
              <button
                type="button"
                onClick={onClearVarianteFilter}
                className="hover:text-destructive cursor-pointer"
                title="Quitar filtro"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </Badge>
          </div>
        )}
      </CardHeader>

      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Producto / SKU</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">Delta</TableHead>
              <TableHead className="text-right">Stock Ant. → Nuevo</TableHead>
              <TableHead>Usuario / Nota</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  Cargando Kardex...
                </TableCell>
              </TableRow>
            )}

            {!query.isLoading && query.data?.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                  <div className="flex flex-col items-center gap-2">
                    <History className="w-8 h-8 opacity-40" />
                    <span>No hay movimientos registrados con los filtros actuales</span>
                  </div>
                </TableCell>
              </TableRow>
            )}

            {query.data?.items.map((mov) => {
              const deltaNum = Number(mov.cantidadDelta);
              const isPositive = deltaNum >= 0;
              return (
                <TableRow key={mov.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {new Date(mov.createdAt).toLocaleString('es-PE', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </TableCell>

                  <TableCell>
                    <div className="font-semibold text-sm">
                      {mov.productoNombre}
                    </div>
                    <div className="text-xs font-mono text-muted-foreground">
                      {mov.sku} ({mov.unidadMedida})
                    </div>
                  </TableCell>

                  <TableCell>
                    <Badge variant={isPositive ? 'secondary' : 'outline'}>
                      {TIPO_LABELS[mov.tipo] ?? mov.tipo}
                    </Badge>
                  </TableCell>

                  <TableCell
                    className={`text-right font-bold tabular-nums ${
                      isPositive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {isPositive ? `+${mov.cantidadDelta}` : mov.cantidadDelta}
                  </TableCell>

                  <TableCell className="text-right text-xs tabular-nums">
                    <span className="text-muted-foreground">
                      {mov.stockAnterior}
                    </span>{' '}
                    →{' '}
                    <span className="font-bold text-foreground">
                      {mov.stockNuevo}
                    </span>
                  </TableCell>

                  <TableCell>
                    <div className="text-xs font-medium">
                      {mov.usuarioNombre || 'Sistema'}
                    </div>
                    <div className="text-xs text-muted-foreground max-w-xs truncate">
                      {mov.nota || '—'}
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
              Página {meta.page} de {meta.totalPages} ({meta.total} movimientos)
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
  );
}
