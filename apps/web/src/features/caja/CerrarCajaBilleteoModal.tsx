import { useEffect, useMemo, useState } from 'react';
import {
  BILLETEO_META,
  type BilleteoDetalle,
  type CajaTurnoDto,
  cerrarCajaSchema,
  DENOMINACIONES_BILLETEO,
  type DenominacionBilleteo,
} from '@saas-erp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Banknote, Coins, Minus, Plus, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

interface CerrarCajaBilleteoModalProps {
  open: boolean;
  onClose: () => void;
  turno: CajaTurnoDto;
  onClosed: (closedTurno: CajaTurnoDto) => void;
}

function createEmptyBilleteo(): BilleteoDetalle {
  return {
    '200': 0,
    '100': 0,
    '50': 0,
    '20': 0,
    '10': 0,
    '5': 0,
    '2': 0,
    '1': 0,
    '0.50': 0,
    '0.20': 0,
    '0.10': 0,
  };
}

export default function CerrarCajaBilleteoModal({
  open,
  onClose,
  turno,
  onClosed,
}: CerrarCajaBilleteoModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const [billeteo, setBilleteo] = useState<BilleteoDetalle>(
    createEmptyBilleteo(),
  );
  const [observaciones, setObservaciones] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setBilleteo(createEmptyBilleteo());
    setObservaciones(turno.observaciones ?? '');
  }, [open, turno]);

  const totalRealCents = useMemo(() => {
    let cents = 0;
    for (const denom of DENOMINACIONES_BILLETEO) {
      const unitCents = Math.round(BILLETEO_META[denom].valor * 100);
      cents += unitCents * (billeteo[denom] || 0);
    }
    return cents;
  }, [billeteo]);

  const esperadoCents = Math.round(Number(turno.montoCalculadoSistema) * 100);
  const diferenciaCents = totalRealCents - esperadoCents;
  const totalRealStr = (totalRealCents / 100).toFixed(2);
  const diferenciaStr = (Math.abs(diferenciaCents) / 100).toFixed(2);

  const setCount = (denom: DenominacionBilleteo, value: number) => {
    const safe = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    setBilleteo((prev) => ({ ...prev, [denom]: safe }));
  };

  const closeMutation = useMutation({
    mutationFn: async () => {
      const parsed = cerrarCajaSchema.safeParse({
        billeteoDetalle: billeteo,
        observaciones: observaciones.trim() || null,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
      }
      const { data } = await apiClient.post<CajaTurnoDto>(
        `/caja/${turno.id}/cerrar`,
        parsed.data,
      );
      return data;
    },
    onSuccess: (closed) => {
      queryClient.invalidateQueries({ queryKey: ['caja-activa'] });
      queryClient.invalidateQueries({ queryKey: ['caja-historial'] });
      toast({
        title: 'Turno de caja cerrado',
        description: `Arqueo finalizado (${moneda} ${closed.efectivoRealCaja})`,
        variant: 'success',
      });
      onClose();
      onClosed(closed);
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err);
      setErrorMsg(msg);
      toast({
        title: 'Error cerrando caja',
        description: msg,
        variant: 'error',
      });
    },
  });

  const billetes = DENOMINACIONES_BILLETEO.filter(
    (d) => BILLETEO_META[d].tipo === 'BILLETE',
  );
  const monedas = DENOMINACIONES_BILLETEO.filter(
    (d) => BILLETEO_META[d].tipo === 'MONEDA',
  );

  const renderDenomRow = (denom: DenominacionBilleteo) => {
    const meta = BILLETEO_META[denom];
    const count = billeteo[denom] || 0;
    const subtotal = ((Math.round(meta.valor * 100) * count) / 100).toFixed(2);

    return (
      <div
        key={denom}
        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] px-3 py-2"
      >
        <div className="min-w-[72px]">
          <span className="font-bold text-sm tabular-nums">
            {moneda} {meta.label}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCount(denom, count - 1)}
            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 transition cursor-pointer"
            aria-label={`Restar ${meta.label}`}
          >
            <Minus className="w-4 h-4" />
          </button>

          <Input
            type="number"
            min="0"
            step="1"
            value={count}
            onChange={(e) => setCount(denom, Number(e.target.value))}
            className="w-16 h-9 text-center font-bold tabular-nums px-1"
          />

          <button
            type="button"
            onClick={() => setCount(denom, count + 1)}
            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 transition cursor-pointer"
            aria-label={`Sumar ${meta.label}`}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="min-w-[82px] text-right font-semibold text-xs tabular-nums text-muted-foreground">
          {moneda} {subtotal}
        </div>
      </div>
    );
  };

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      title="Cierre de Caja y Arqueo por Billeteo"
      description="Cuenta físicamente billetes y monedas en gaveta. El servidor recalculará el total y la diferencia exacta."
      footer={
        <>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setBilleteo(createEmptyBilleteo())}
            disabled={closeMutation.isPending}
          >
            <RotateCcw className="w-4 h-4" />
            Limpiar conteo
          </Button>
          <div className="flex-1" />
          <Button
            variant="outline"
            onClick={onClose}
            disabled={closeMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={() => {
              setErrorMsg(null);
              closeMutation.mutate();
            }}
            disabled={closeMutation.isPending}
          >
            {closeMutation.isPending
              ? 'Cerrando turno...'
              : 'Cerrar Turno y Generar Reporte Z'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {errorMsg && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Resumen comparativo en vivo */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Esperado en Sistema
            </p>
            <p className="text-xl font-extrabold mt-1 tabular-nums">
              {moneda} {turno.montoCalculadoSistema}
            </p>
          </div>

          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              Contado en Gaveta
            </p>
            <p className="text-xl font-extrabold mt-1 tabular-nums text-indigo-700 dark:text-indigo-300">
              {moneda} {totalRealStr}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3.5 ${
              diferenciaCents === 0
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30'
                : diferenciaCents > 0
                  ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30'
                  : 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Diferencia
              </p>
              <Badge
                variant={
                  diferenciaCents === 0
                    ? 'default'
                    : diferenciaCents > 0
                      ? 'secondary'
                      : 'destructive'
                }
              >
                {diferenciaCents === 0
                  ? 'Cuadre Exacto'
                  : diferenciaCents > 0
                    ? 'Sobrante'
                    : 'Faltante'}
              </Badge>
            </div>
            <p
              className={`text-xl font-extrabold mt-1 tabular-nums ${
                diferenciaCents === 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : diferenciaCents > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-red-700 dark:text-red-300'
              }`}
            >
              {diferenciaCents > 0 ? '+' : diferenciaCents < 0 ? '-' : ''}
              {moneda} {diferenciaStr}
            </p>
          </div>
        </div>

        {/* Calculadora táctil de billeteo */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Banknote className="w-4 h-4 text-emerald-600" />
              Billetes
            </div>
            <div className="space-y-2">{billetes.map(renderDenomRow)}</div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Coins className="w-4 h-4 text-amber-600" />
              Monedas
            </div>
            <div className="space-y-2">{monedas.map(renderDenomRow)}</div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Observaciones de cierre (opcional)
          </label>
          <textarea
            rows={2}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Notas de arqueo, justificación de sobrante/faltante, relevo de turno..."
            className="w-full rounded-lg border border-input bg-white dark:bg-[#0f172a] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>
    </ModalPortal>
  );
}
