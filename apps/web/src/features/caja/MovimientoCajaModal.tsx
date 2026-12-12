import { useEffect, useState } from 'react';
import {
  registrarMovimientoCajaSchema,
  TipoMovimientoCaja,
} from '@saas-erp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, Banknote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

interface MovimientoCajaModalProps {
  open: boolean;
  onClose: () => void;
  cajaTurnoId: string;
  efectivoDisponible: string;
}

export default function MovimientoCajaModal({
  open,
  onClose,
  cajaTurnoId,
  efectivoDisponible,
}: MovimientoCajaModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const [tipo, setTipo] = useState<TipoMovimientoCaja>(
    TipoMovimientoCaja.INGRESO,
  );
  const [monto, setMonto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setTipo(TipoMovimientoCaja.INGRESO);
    setMonto('');
    setMotivo('');
  }, [open]);

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = registrarMovimientoCajaSchema.safeParse({
        tipo,
        monto,
        motivo,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
      }
      const { data } = await apiClient.post(
        `/caja/${cajaTurnoId}/movimientos`,
        parsed.data,
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['caja-activa'] });
      queryClient.invalidateQueries({ queryKey: ['caja-historial'] });
      toast({
        title: 'Movimiento de caja registrado',
        variant: 'success',
      });
      onClose();
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err);
      setErrorMsg(msg);
      toast({
        title: 'Error registrando movimiento',
        description: msg,
        variant: 'error',
      });
    },
  });

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      title="Movimiento Manual de Caja"
      description={`Efectivo actual esperado en gaveta: ${moneda} ${efectivoDisponible}`}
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
            {mutation.isPending ? 'Guardando...' : 'Registrar Movimiento'}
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

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setTipo(TipoMovimientoCaja.INGRESO)}
            className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition-all cursor-pointer ${
              tipo === TipoMovimientoCaja.INGRESO
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 text-muted-foreground hover:text-foreground'
            }`}
          >
            <ArrowUpCircle className="w-4 h-4" />
            Ingreso (+)
          </button>

          <button
            type="button"
            onClick={() => setTipo(TipoMovimientoCaja.EGRESO)}
            className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition-all cursor-pointer ${
              tipo === TipoMovimientoCaja.EGRESO
                ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 text-muted-foreground hover:text-foreground'
            }`}
          >
            <ArrowDownCircle className="w-4 h-4" />
            Gasto / Egreso (-)
          </button>

          <button
            type="button"
            onClick={() => setTipo(TipoMovimientoCaja.RETIRO)}
            className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition-all cursor-pointer ${
              tipo === TipoMovimientoCaja.RETIRO
                ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                : 'border-slate-200 dark:border-slate-800 text-muted-foreground hover:text-foreground'
            }`}
          >
            <Banknote className="w-4 h-4" />
            Retiro / Depósito (-)
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Monto ({moneda}) *
          </label>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="0.00"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Motivo / Detalle *
          </label>
          <textarea
            rows={2}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder={
              tipo === TipoMovimientoCaja.INGRESO
                ? 'Ej. Ingreso de sencillo para vuelto'
                : tipo === TipoMovimientoCaja.EGRESO
                  ? 'Ej. Pago de movilidad o compra de bolsas'
                  : 'Ej. Retiro parcial de efectivo a caja fuerte'
            }
            className="w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>
    </ModalPortal>
  );
}
