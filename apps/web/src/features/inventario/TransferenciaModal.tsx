import { useEffect, useState } from 'react';
import {
  type InventarioItemDto,
  type PaginatedResponse,
  type SucursalDestinoDto,
  transferenciaInventarioSchema,
} from '@saas-erp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

interface TransferLine {
  varianteId: string;
  cantidad: string;
}

interface TransferenciaModalProps {
  open: boolean;
  onClose: () => void;
  initialItem?: InventarioItemDto | null;
}

export default function TransferenciaModal({
  open,
  onClose,
  initialItem,
}: TransferenciaModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);

  const [sucursalDestinoId, setSucursalDestinoId] = useState('');
  const [nota, setNota] = useState('');
  const [lines, setLines] = useState<TransferLine[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const destinosQuery = useQuery({
    queryKey: ['inventario-sucursales-destino', sucursalActivaId],
    enabled: open && Boolean(sucursalActivaId),
    queryFn: async () => {
      const { data } = await apiClient.get<SucursalDestinoDto[]>(
        '/inventario/sucursales-destino',
      );
      return data;
    },
  });

  const stockItemsQuery = useQuery({
    queryKey: ['inventario-con-stock', sucursalActivaId],
    enabled: open && Boolean(sucursalActivaId),
    queryFn: async () => {
      const { data } = await apiClient.get<
        PaginatedResponse<InventarioItemDto>
      >('/inventario', {
        params: { page: 1, limit: 100, soloConStock: 'true' },
      });
      return data.items;
    },
  });

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSucursalDestinoId('');
    setNota('');
    if (initialItem) {
      setLines([{ varianteId: initialItem.varianteId, cantidad: '1' }]);
    } else {
      setLines([{ varianteId: '', cantidad: '' }]);
    }
  }, [open, initialItem]);

  useEffect(() => {
    if (
      open &&
      !sucursalDestinoId &&
      destinosQuery.data &&
      destinosQuery.data.length > 0
    ) {
      setSucursalDestinoId(destinosQuery.data[0].id);
    }
  }, [open, sucursalDestinoId, destinosQuery.data]);

  const transferMutation = useMutation({
    mutationFn: async () => {
      const parsed = transferenciaInventarioSchema.safeParse({
        sucursalDestinoId,
        nota: nota.trim() || null,
        items: lines.map((l) => ({
          varianteId: l.varianteId,
          cantidad: l.cantidad,
        })),
      });

      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
      }

      const { data } = await apiClient.post(
        '/inventario/transferencia',
        parsed.data,
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventario'] });
      queryClient.invalidateQueries({ queryKey: ['inventario-resumen'] });
      queryClient.invalidateQueries({ queryKey: ['inventario-con-stock'] });
      queryClient.invalidateQueries({ queryKey: ['kardex'] });
      toast({
        title: 'Transferencia completada',
        description:
          'Se actualizaron las existencias de origen y destino atómicamente.',
        variant: 'success',
      });
      onClose();
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err);
      setErrorMsg(msg);
      toast({
        title: 'Error en transferencia',
        description: msg,
        variant: 'error',
      });
    },
  });

  const stockItems = stockItemsQuery.data ?? [];
  const itemByVariante = new Map(stockItems.map((i) => [i.varianteId, i]));
  if (initialItem && !itemByVariante.has(initialItem.varianteId)) {
    itemByVariante.set(initialItem.varianteId, initialItem);
  }

  const addLine = () => {
    setLines((prev) => [...prev, { varianteId: '', cantidad: '' }]);
  };

  const updateLine = (idx: number, patch: Partial<TransferLine>) => {
    setLines((prev) =>
      prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
    );
  };

  const removeLine = (idx: number) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      title={
        <span className="inline-flex items-center gap-2">
          <ArrowRightLeft className="w-5 h-5 text-primary" />
          Transferir entre Sucursales
        </span>
      }
      description="Operación transaccional atómica con bloqueo de filas ordenado para evitar conflictos concurrentes."
      footer={
        <>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={transferMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={() => {
              setErrorMsg(null);
              transferMutation.mutate();
            }}
            disabled={
              transferMutation.isPending ||
              (destinosQuery.data?.length ?? 0) === 0
            }
          >
            {transferMutation.isPending
              ? 'Transfiriendo...'
              : 'Ejecutar Transferencia'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Sucursal de Destino *
          </label>
          {destinosQuery.isLoading ? (
            <p className="text-xs text-muted-foreground">
              Cargando sucursales...
            </p>
          ) : (destinosQuery.data?.length ?? 0) === 0 ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
              No hay otras sucursales activas registradas en tu empresa para transferir.
            </div>
          ) : (
            <select
              value={sucursalDestinoId}
              onChange={(e) => setSucursalDestinoId(e.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
            >
              {destinosQuery.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre} {s.esMatriz ? '(Matriz)' : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ítems a transferir ({lines.length})
            </label>
            <Button type="button" size="sm" variant="outline" onClick={addLine}>
              <Plus className="w-3.5 h-3.5" />
              Agregar Ítem
            </Button>
          </div>

          <div className="space-y-2.5">
            {lines.map((line, idx) => {
              const selected = itemByVariante.get(line.varianteId);
              return (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/30 p-3"
                >
                  <div className="sm:col-span-7 space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Variante / SKU
                    </label>
                    <select
                      value={line.varianteId}
                      onChange={(e) =>
                        updateLine(idx, { varianteId: e.target.value })
                      }
                      className="h-10 w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 text-sm"
                    >
                      <option value="">Seleccionar producto con stock...</option>
                      {Array.from(itemByVariante.values()).map((it) => (
                        <option key={it.varianteId} value={it.varianteId}>
                          {it.productoNombre} ({it.sku}) — Disp: {it.cantidad}{' '}
                          {it.unidadMedida}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                        Cantidad
                      </label>
                      {selected && (
                        <Badge variant="outline" className="text-[10px]">
                          Máx: {selected.cantidad} {selected.unidadMedida}
                        </Badge>
                      )}
                    </div>
                    <Input
                      type="number"
                      step={selected?.permiteDecimales ? '0.001' : '1'}
                      min={selected?.permiteDecimales ? '0.001' : '1'}
                      value={line.cantidad}
                      onChange={(e) =>
                        updateLine(idx, { cantidad: e.target.value })
                      }
                      placeholder="0"
                    />
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => removeLine(idx)}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Nota / Guía de remisión (opcional)
          </label>
          <Input
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ej. Reposición semanal tienda norte"
          />
        </div>
      </div>
    </ModalPortal>
  );
}
