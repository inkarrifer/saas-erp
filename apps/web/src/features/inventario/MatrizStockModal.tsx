import { useEffect, useState } from 'react';
import {
  ajusteMatrizInventarioSchema,
  type AjusteMatrizResponseDto,
  type InventarioConsolidadoItemDto,
} from '@saas-erp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Grid3x3 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';

interface MatrizStockModalProps {
  open: boolean;
  onClose: () => void;
  item: InventarioConsolidadoItemDto | null;
}

export default function MatrizStockModal({
  open,
  onClose,
  item,
}: MatrizStockModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [valores, setValores] = useState<Record<string, string>>({});
  const [nota, setNota] = useState('Conteo físico multi-sucursal');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !item) return;
    setErrorMsg(null);
    setNota('Conteo físico multi-sucursal');
    const initial: Record<string, string> = {};
    for (const s of item.sucursales) {
      initial[s.sucursalId] = s.cantidad;
    }
    setValores(initial);
  }, [open, item]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!item) return null;
      const parsed = ajusteMatrizInventarioSchema.safeParse({
        varianteId: item.varianteId,
        nota,
        ajustes: item.sucursales.map((s) => ({
          sucursalId: s.sucursalId,
          cantidadObjetivo: (valores[s.sucursalId] ?? s.cantidad).trim() || '0',
        })),
      });

      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
      }

      const { data } = await apiClient.post<AjusteMatrizResponseDto>(
        '/inventario/ajuste-matriz',
        parsed.data,
      );
      return data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['inventario'] });
      queryClient.invalidateQueries({ queryKey: ['inventario-consolidado'] });
      queryClient.invalidateQueries({ queryKey: ['inventario-resumen'] });
      queryClient.invalidateQueries({ queryKey: ['pos-inventario'] });
      queryClient.invalidateQueries({ queryKey: ['kardex'] });
      toast({
        title: 'Matriz de stock actualizada',
        description:
          res && res.movimientosGenerados > 0
            ? `Se registraron ${res.movimientosGenerados} movimiento(s) en Kardex.`
            : 'Sin cambios respecto al stock actual.',
        variant: 'success',
      });
      onClose();
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err);
      setErrorMsg(msg);
      toast({
        title: 'No se pudo aplicar el ajuste matriz',
        description: msg,
        variant: 'error',
      });
    },
  });

  if (!item) return null;

  const totalNuevo = item.sucursales.reduce(
    (acc, s) => acc + (Number(valores[s.sucursalId] ?? s.cantidad) || 0),
    0,
  );

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      title={
        <span className="inline-flex items-center gap-2">
          <Grid3x3 className="w-5 h-5 text-primary" />
          Matriz Rápida por Sucursal
        </span>
      }
      description={`${item.productoNombre} (${item.sku}) — Genera movimientos auditables en Kardex automáticamente según la diferencia.`}
      footer={
        <>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={() => {
              setErrorMsg(null);
              mutation.mutate();
            }}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? 'Aplicando...' : 'Guardar y Auditar en Kardex'}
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

        <div className="space-y-2.5">
          {item.sucursales.map((s) => {
            const targetVal = valores[s.sucursalId] ?? s.cantidad;
            const diff = (Number(targetVal) || 0) - (Number(s.cantidad) || 0);
            return (
              <div
                key={s.sucursalId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-sm">
                    <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="truncate">{s.sucursalNombre}</span>
                    {s.esMatriz && (
                      <Badge variant="secondary" className="text-[10px]">
                        Matriz
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    Actual: <strong>{s.cantidad}</strong> {item.unidadMedida}
                    {diff !== 0 && (
                      <span
                        className={`ml-2 font-bold ${
                          diff > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        ({diff > 0 ? `+${diff}` : diff})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Input
                    type="number"
                    step={item.permiteDecimales ? '0.001' : '1'}
                    min="0"
                    value={targetVal}
                    onChange={(e) =>
                      setValores((prev) => ({
                        ...prev,
                        [s.sucursalId]: e.target.value,
                      }))
                    }
                    className="w-28 h-10 text-right font-bold"
                  />
                  <span className="text-xs text-muted-foreground w-9">
                    {item.unidadMedida}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between rounded-xl border border-indigo-200/80 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-indigo-700 dark:text-indigo-300">
            Total Consolidado Resultante:
          </span>
          <span className="font-extrabold text-sm text-indigo-700 dark:text-indigo-300 tabular-nums">
            {item.permiteDecimales
              ? Number(totalNuevo.toFixed(3)).toString()
              : Math.round(totalNuevo)}{' '}
            {item.unidadMedida}
          </span>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Motivo / Respaldo en Kardex *
          </label>
          <div className="flex flex-wrap gap-1.5 pb-1">
            {[
              'Conteo físico multi-sucursal',
              'Inventario inicial general',
              'Regularización de almacén',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setNota(preset)}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer ${
                  nota === preset
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-muted-foreground hover:text-foreground'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <Input
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Motivo del ajuste..."
          />
        </div>
      </div>
    </ModalPortal>
  );
}
