import { useEffect, useState } from 'react';
import { type ProductoDto, type VarianteDto } from '@saas-erp/shared';
import { Layers, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useAuthStore } from '@/stores/auth.store';

interface VariantModalProps {
  open: boolean;
  onClose: () => void;
  producto: ProductoDto | null;
  stockByVariante: Record<string, string>;
  permitirStockNegativo: boolean;
  onSelect: (variante: VarianteDto, cantidad: string) => void;
}

export default function VariantModal({
  open,
  onClose,
  producto,
  stockByVariante,
  permitirStockNegativo,
  onSelect,
}: VariantModalProps) {
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');
  const [qtyByVariant, setQtyByVariant] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || !producto) return;
    const init: Record<string, string> = {};
    for (const v of producto.variantes) {
      init[v.id] = '1';
    }
    setQtyByVariant(init);
  }, [open, producto]);

  if (!producto) return null;

  const activeVariants = producto.variantes.filter((v) => v.activo);

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      title={
        <span className="inline-flex items-center gap-2">
          <Layers className="w-5 h-5 text-primary" />
          {producto.nombre}
        </span>
      }
      description="Selecciona la presentación o variante para agregar al carrito."
    >
      <div className="space-y-3">
        {activeVariants.map((v) => {
          const stockStr = stockByVariante[v.id];
          const stockNum = stockStr !== undefined ? Number(stockStr) : null;
          const outOfStock =
            !permitirStockNegativo && stockNum !== null && stockNum <= 0;
          const attrs = Object.entries(v.atributos ?? {});
          const qtyVal = qtyByVariant[v.id] ?? '1';

          return (
            <div
              key={v.id}
              className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                outOfStock
                  ? 'border-slate-200 dark:border-slate-800 opacity-60 bg-slate-50/50 dark:bg-slate-900/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold">{v.sku}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {v.unidadMedida}
                  </Badge>
                  {v.permiteDecimales && (
                    <Badge variant="secondary" className="text-[10px]">
                      Decimal / Granel
                    </Badge>
                  )}
                  {stockStr !== undefined && (
                    <Badge
                      variant={
                        stockNum !== null && stockNum <= 0
                          ? 'destructive'
                          : 'secondary'
                      }
                      className="text-[10px]"
                    >
                      Stock: {stockStr} {v.unidadMedida}
                    </Badge>
                  )}
                </div>

                {attrs.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {attrs.map(([k, val]) => (
                      <span
                        key={k}
                        className="text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-muted-foreground"
                      >
                        <strong>{k}:</strong> {String(val)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-base font-extrabold tabular-nums mr-1">
                  {moneda} {v.precioVenta}
                </span>

                {v.permiteDecimales && (
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={qtyVal}
                    onChange={(e) =>
                      setQtyByVariant((prev) => ({
                        ...prev,
                        [v.id]: e.target.value,
                      }))
                    }
                    className="w-24 h-9 text-center font-semibold"
                    disabled={outOfStock}
                  />
                )}

                <Button
                  size="sm"
                  disabled={outOfStock}
                  onClick={() => {
                    const cleanQty = Number(qtyVal) > 0 ? qtyVal : '1';
                    onSelect(v, cleanQty);
                    onClose();
                  }}
                >
                  <Plus className="w-4 h-4" />
                  Agregar
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </ModalPortal>
  );
}
