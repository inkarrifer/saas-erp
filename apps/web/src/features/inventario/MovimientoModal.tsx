import { useEffect, useState } from 'react';
import {
  ajusteInventarioSchema,
  type InventarioItemDto,
  saldoInicialSchema,
  TipoMovimientoInventario,
} from '@saas-erp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, PackageCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

export type MovimientoModalMode = 'SALDO_INICIAL' | 'AJUSTE';

interface MovimientoModalProps {
  open: boolean;
  onClose: () => void;
  item: InventarioItemDto | null;
  mode: MovimientoModalMode;
}

export default function MovimientoModal({
  open,
  onClose,
  item,
  mode,
}: MovimientoModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const [tipoAjuste, setTipoAjuste] = useState<
    | TipoMovimientoInventario.AJUSTE_POSITIVO
    | TipoMovimientoInventario.AJUSTE_NEGATIVO
  >(TipoMovimientoInventario.AJUSTE_POSITIVO);
  const [cantidad, setCantidad] = useState('');
  const [costoUnitario, setCostoUnitario] = useState('');
  const [nota, setNota] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !item) return;
    setErrorMsg(null);
    setCantidad('');
    setCostoUnitario(item.precioCompra);
    setTipoAjuste(TipoMovimientoInventario.AJUSTE_POSITIVO);
    setNota(mode === 'SALDO_INICIAL' ? 'Saldo inicial de inventario' : '');
  }, [open, item, mode]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!item) return;
      if (mode === 'SALDO_INICIAL') {
        const parsed = saldoInicialSchema.safeParse({
          varianteId: item.varianteId,
          cantidad,
          costoUnitario: costoUnitario.trim() || undefined,
          nota: nota.trim() || null,
        });
        if (!parsed.success) {
          throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
        }
        return apiClient.post('/inventario/saldo-inicial', parsed.data);
      }

      const parsed = ajusteInventarioSchema.safeParse({
        varianteId: item.varianteId,
        tipo: tipoAjuste,
        cantidad,
        nota,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
      }
      return apiClient.post('/inventario/ajuste', parsed.data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventario'] });
      queryClient.invalidateQueries({ queryKey: ['inventario-resumen'] });
      queryClient.invalidateQueries({ queryKey: ['kardex'] });
      toast({
        title:
          mode === 'SALDO_INICIAL'
            ? 'Saldo inicial registrado'
            : 'Ajuste registrado en Kardex',
        variant: 'success',
      });
      onClose();
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err);
      setErrorMsg(msg);
      toast({
        title: 'No se pudo registrar el movimiento',
        description: msg,
        variant: 'error',
      });
    },
  });

  if (!item) return null;

  const actualNum = Number(item.cantidad) || 0;
  const qtyNum = Number(cantidad) || 0;
  const projected =
    mode === 'SALDO_INICIAL'
      ? actualNum + qtyNum
      : tipoAjuste === TipoMovimientoInventario.AJUSTE_POSITIVO
        ? actualNum + qtyNum
        : actualNum - qtyNum;

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      title={
        mode === 'SALDO_INICIAL'
          ? 'Registrar Saldo Inicial'
          : 'Ajuste de Inventario'
      }
      description={`${item.productoNombre} — SKU: ${item.sku}`}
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
            {mutation.isPending ? 'Registrando...' : 'Confirmar Movimiento'}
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

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3.5 flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Stock actual en sucursal</p>
            <p className="text-lg font-extrabold text-foreground">
              {item.cantidad} {item.unidadMedida}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">{item.unidadMedida}</Badge>
            {item.permiteDecimales && (
              <Badge variant="secondary">Admite decimales</Badge>
            )}
          </div>
        </div>

        {mode === 'AJUSTE' && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                setTipoAjuste(TipoMovimientoInventario.AJUSTE_POSITIVO)
              }
              className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-all cursor-pointer ${
                tipoAjuste === TipoMovimientoInventario.AJUSTE_POSITIVO
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 text-muted-foreground hover:text-foreground'
              }`}
            >
              <ArrowUpCircle className="w-4 h-4" />
              Ingreso (+)
            </button>
            <button
              type="button"
              onClick={() =>
                setTipoAjuste(TipoMovimientoInventario.AJUSTE_NEGATIVO)
              }
              className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-all cursor-pointer ${
                tipoAjuste === TipoMovimientoInventario.AJUSTE_NEGATIVO
                  ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                  : 'border-slate-200 dark:border-slate-800 text-muted-foreground hover:text-foreground'
              }`}
            >
              <ArrowDownCircle className="w-4 h-4" />
              Salida / Merma (-)
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Cantidad ({item.unidadMedida}) *
            </label>
            <Input
              type="number"
              step={item.permiteDecimales ? '0.001' : '1'}
              min={item.permiteDecimales ? '0.001' : '1'}
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              placeholder={item.permiteDecimales ? 'Ej. 2.500' : 'Ej. 10'}
            />
          </div>

          {mode === 'SALDO_INICIAL' && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Costo Unitario ({moneda})
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={costoUnitario}
                onChange={(e) => setCostoUnitario(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {mode === 'AJUSTE' ? 'Motivo del ajuste *' : 'Nota (opcional)'}
          </label>
          {mode === 'AJUSTE' && (
            <div className="flex flex-wrap gap-1.5 pb-1">
              {[
                'Reposición / Llegó pedido',
                'Conteo físico',
                'Merma / Vencido',
                'Uso interno',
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
          )}
          <textarea
            rows={2}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder={
              mode === 'AJUSTE'
                ? 'Ej. Conteo físico mensual, producto dañado, reposición...'
                : 'Ej. Inventario inicial de apertura'
            }
            className="w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        {qtyNum > 0 && (
          <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-indigo-700 dark:text-indigo-300">
              <PackageCheck className="w-4 h-4" />
              Stock resultante estimado:
            </span>
            <span
              className={`font-bold text-sm ${
                projected < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-indigo-700 dark:text-indigo-300'
              }`}
            >
              {projected.toFixed(item.permiteDecimales ? 3 : 0)}{' '}
              {item.unidadMedida}
            </span>
          </div>
        )}
      </div>
    </ModalPortal>
  );
}
