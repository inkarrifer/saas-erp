import { useEffect, useState } from 'react';
import { ventaItemComodinInputSchema } from '@saas-erp/shared';
import { Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useAuthStore } from '@/stores/auth.store';

interface ComodinModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (item: {
    nombre: string;
    cantidad: string;
    precioUnitario: string;
  }) => void;
}

export default function ComodinModal({
  open,
  onClose,
  onAdd,
}: ComodinModalProps) {
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');
  const [nombre, setNombre] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [precioUnitario, setPrecioUnitario] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setNombre('');
    setCantidad('1');
    setPrecioUnitario('');
  }, [open]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);

    const parsed = ventaItemComodinInputSchema.safeParse({
      esComodin: true,
      nombre,
      cantidad,
      precioUnitario,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Datos inválidos');
      return;
    }

    onAdd({
      nombre: parsed.data.nombre,
      cantidad: parsed.data.cantidad,
      precioUnitario: parsed.data.precioUnitario,
    });
    onClose();
  };

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-md"
      title={
        <span className="inline-flex items-center gap-2">
          <Zap className="w-5 h-5 text-amber-500" />
          Venta Rápida (Comodín)
        </span>
      }
      description="Agrega un producto o servicio eventual sin registrarlo en el catálogo."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => handleSubmit()}>Agregar al Carrito</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        {errorMsg && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Descripción *
          </label>
          <Input
            autoFocus
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej. Bolsa especial, Servicio delivery..."
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Cantidad *
            </label>
            <Input
              type="number"
              step="0.001"
              min="0.001"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Precio Unitario ({moneda}) *
            </label>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              value={precioUnitario}
              onChange={(e) => setPrecioUnitario(e.target.value)}
              placeholder="0.00"
            />
          </div>
        </div>
      </form>
    </ModalPortal>
  );
}
