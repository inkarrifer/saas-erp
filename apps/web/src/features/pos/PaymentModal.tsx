import { useEffect, useMemo, useState } from 'react';
import {
  type CreateVentaInput,
  createVentaSchema,
  EstadoSincronizacion,
  EstadoVenta,
  MetodoPago,
  type SyncVentaInput,
  type VentaDto,
} from '@saas-erp/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Delete,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useToast } from '@/components/ui/toast';
import {
  apiClient,
  getApiErrorMessage,
  isNetworkOrGatewayError,
} from '@/lib/api-client';
import { enqueueOfflineSale } from '@/lib/offline-db';
import { emitOfflineQueueChanged } from '@/lib/offline-sync';
import { useAuthStore } from '@/stores/auth.store';
import {
  calcLineSubtotalCents,
  formatCents,
  usePosStore,
} from '@/stores/pos.store';

interface PaymentRowDraft {
  id: string;
  metodoPago: MetodoPago;
  monto: string;
  referencia: string;
}

interface PaymentModalProps {
  open: boolean;
  onClose: () => void;
  totalCents: number;
  cajaTurnoId?: string | null;
  onSaleCompleted: (venta: VentaDto) => void;
}

const METODO_LABELS: Record<MetodoPago, string> = {
  [MetodoPago.EFECTIVO]: 'Efectivo',
  [MetodoPago.TARJETA]: 'Tarjeta',
  [MetodoPago.YAPE]: 'Yape',
  [MetodoPago.PLIN]: 'Plin',
  [MetodoPago.TRANSFERENCIA]: 'Transferencia',
  [MetodoPago.CREDITO]: 'Crédito',
};

const QUICK_BILLS = [10, 20, 50, 100, 200] as const;

export default function PaymentModal({
  open,
  onClose,
  totalCents,
  cajaTurnoId,
  onSaleCompleted,
}: PaymentModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const empresa = useAuthStore((s) => s.empresa);
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const sucursalesPermitidas = useAuthStore((s) => s.sucursalesPermitidas);
  const configuracion = useAuthStore((s) => s.configuracion);
  const moneda = configuracion?.monedaSimbolo || 'S/';

  const metodosActivos = useMemo(
    () =>
      configuracion?.metodosPagoActivos?.length
        ? configuracion.metodosPagoActivos
        : [
            MetodoPago.EFECTIVO,
            MetodoPago.TARJETA,
            MetodoPago.YAPE,
            MetodoPago.PLIN,
          ],
    [configuracion],
  );

  const items = usePosStore((s) => s.items);
  const cliente = usePosStore((s) => s.cliente);
  const tipoComprobante = usePosStore((s) => s.tipoComprobante);
  const descuentoTipo = usePosStore((s) => s.descuentoTipo);
  const descuentoValor = usePosStore((s) => s.descuentoValor);
  const clearCart = usePosStore((s) => s.clearCart);

  const [pagos, setPagos] = useState<PaymentRowDraft[]>([]);
  // Vacío = el cliente entrega el monto exacto en efectivo (sin vuelto)
  const [efectivoRecibido, setEfectivoRecibido] = useState('');
  const [activeTarget, setActiveTarget] = useState<'efectivo' | string>(
    'efectivo',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalStr = formatCents(totalCents);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const defaultMetodo = metodosActivos.includes(MetodoPago.EFECTIVO)
      ? MetodoPago.EFECTIVO
      : metodosActivos[0];
    const rowId = crypto.randomUUID();
    setPagos([
      {
        id: rowId,
        metodoPago: defaultMetodo,
        monto: totalStr,
        referencia: '',
      },
    ]);
    setEfectivoRecibido('');
    setActiveTarget(
      defaultMetodo === MetodoPago.EFECTIVO ? 'efectivo' : rowId,
    );
  }, [open, totalStr, metodosActivos]);

  const sumaPagosCents = useMemo(
    () =>
      pagos.reduce(
        (acc, p) => acc + Math.round((Number(p.monto) || 0) * 100),
        0,
      ),
    [pagos],
  );

  const efectivoAplicadoCents = useMemo(
    () =>
      pagos
        .filter((p) => p.metodoPago === MetodoPago.EFECTIVO)
        .reduce(
          (acc, p) => acc + Math.round((Number(p.monto) || 0) * 100),
          0,
        ),
    [pagos],
  );

  const hasCustomCashInput = efectivoRecibido.trim() !== '';
  const recibidoCents = hasCustomCashInput
    ? Math.round((Number(efectivoRecibido) || 0) * 100)
    : efectivoAplicadoCents;
  const cashShortageCents =
    efectivoAplicadoCents > 0 && hasCustomCashInput
      ? Math.max(0, efectivoAplicadoCents - recibidoCents)
      : 0;
  const vueltoCents =
    efectivoAplicadoCents > 0
      ? Math.max(0, recibidoCents - efectivoAplicadoCents)
      : 0;
  const restanteCents = totalCents - sumaPagosCents;

  const buildOfflinePreview = (
    clientUuid: string,
    fechaEmisionLocal: string,
    parsedPayload: CreateVentaInput,
  ): VentaDto => {
    const sucursalNombre =
      sucursalesPermitidas.find((s) => s.id === sucursalActivaId)?.nombre ??
      'Sucursal';
    const brutoCents = items.reduce(
      (acc, it) => acc + calcLineSubtotalCents(it.precioUnitario, it.cantidad),
      0,
    );
    const descuentoCents = Math.max(0, brutoCents - totalCents);
    const igvPct = Number(configuracion?.igvPorcentaje ?? '18');
    const subtotalNetoCents =
      igvPct > 0 ? Math.round(totalCents / (1 + igvPct / 100)) : totalCents;
    const igvCents = totalCents - subtotalNetoCents;

    return {
      id: clientUuid,
      empresaId: empresa?.id ?? '',
      sucursalId: sucursalActivaId ?? '',
      sucursalNombre,
      cajaTurnoId: cajaTurnoId ?? null,
      usuarioId: user?.id ?? '',
      usuarioNombre: user?.nombre ?? 'Cajero',
      clienteId: cliente?.id ?? null,
      cliente: cliente
        ? {
            id: cliente.id,
            tipoDocumento: cliente.tipoDocumento,
            numeroDocumento: cliente.numeroDocumento,
            nombres: cliente.nombres,
            apellidos: cliente.apellidos,
          }
        : null,
      clientUuid,
      tipoComprobante: parsedPayload.tipoComprobante,
      numeroComprobante: `OFF-${clientUuid.slice(0, 8).toUpperCase()}`,
      subtotal: formatCents(subtotalNetoCents),
      descuento: formatCents(descuentoCents),
      igv: formatCents(igvCents),
      totalVenta: formatCents(totalCents),
      vueltoCalculado: formatCents(vueltoCents),
      estado: EstadoVenta.COMPLETADA,
      estadoSincronizacion: EstadoSincronizacion.PENDIENTE_OFFLINE,
      fechaEmision: fechaEmisionLocal,
      fechaEmisionLocal,
      motivoAnulacion: null,
      anuladaPorId: null,
      anuladaPorNombre: null,
      anuladaAt: null,
      createdAt: fechaEmisionLocal,
      detalles: items.map((it, idx) => ({
        id: `${clientUuid}-det-${idx}`,
        varianteId: it.varianteId ?? null,
        skuSnapshot: it.sku ?? null,
        nombreSnapshot: it.nombre,
        esComodin: it.esComodin,
        cantidad: it.cantidad,
        precioUnitario: it.precioUnitario,
        subtotal: formatCents(
          calcLineSubtotalCents(it.precioUnitario, it.cantidad),
        ),
      })),
      pagos: parsedPayload.pagos.map((p, idx) => ({
        id: `${clientUuid}-pag-${idx}`,
        metodoPago: p.metodoPago,
        monto: p.monto,
        referencia: p.referencia ?? null,
      })),
    };
  };

  const handleConfirmPayment = async () => {
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const cleanPagos = pagos.filter(
        (p) => Math.round((Number(p.monto) || 0) * 100) > 0,
      );
      const clientUuid = crypto.randomUUID();
      const fechaEmisionLocal = new Date().toISOString();

      const payload: CreateVentaInput = {
        clienteId: cliente?.id ?? null,
        tipoComprobante,
        clientUuid,
        items: items.map((item) =>
          item.esComodin
            ? {
                esComodin: true,
                nombre: item.nombre,
                cantidad: item.cantidad,
                precioUnitario: item.precioUnitario,
              }
            : {
                esComodin: false,
                varianteId: item.varianteId!,
                cantidad: item.cantidad,
              },
        ),
        descuentoTipo,
        descuentoValor: descuentoValor.trim() || '0',
        pagos: cleanPagos.map((p) => ({
          metodoPago: p.metodoPago,
          monto: p.monto,
          referencia: p.referencia.trim() || null,
        })),
        ...(efectivoAplicadoCents > 0
          ? {
              montoRecibidoEfectivo: formatCents(recibidoCents),
            }
          : {}),
      };

      const parsed = createVentaSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Datos inválidos');
      }

      const enqueueCurrentSale = async (): Promise<VentaDto> => {
        if (!empresa?.id || !sucursalActivaId) {
          throw new Error('Contexto de empresa/sucursal no disponible');
        }
        const preview = buildOfflinePreview(
          clientUuid,
          fechaEmisionLocal,
          parsed.data,
        );
        const syncPayload: SyncVentaInput = {
          clientUuid,
          fechaEmisionLocal,
          ...(cajaTurnoId ? { cajaTurnoId } : {}),
          clienteId: parsed.data.clienteId,
          tipoComprobante: parsed.data.tipoComprobante,
          items: parsed.data.items,
          descuentoTipo: parsed.data.descuentoTipo,
          descuentoValor: parsed.data.descuentoValor,
          pagos: parsed.data.pagos,
          montoRecibidoEfectivo: parsed.data.montoRecibidoEfectivo,
        };
        await enqueueOfflineSale({
          clientUuid,
          empresaId: empresa.id,
          sucursalId: sucursalActivaId,
          fechaEmisionLocal,
          payload: syncPayload,
          receiptPreview: preview,
        });
        emitOfflineQueueChanged();
        return preview;
      };

      let venta: VentaDto;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        venta = await enqueueCurrentSale();
      } else {
        try {
          const { data } = await apiClient.post<VentaDto>('/ventas', parsed.data, {
            timeout: 8000,
          });
          venta = data;
        } catch (err) {
          // Regla estricta: SOLO encolar ante caída de red (!response) o 502/503/504, NUNCA ante 4xx
          if (isNetworkOrGatewayError(err)) {
            venta = await enqueueCurrentSale();
          } else {
            throw err;
          }
        }
      }

      clearCart();
      if (
        venta.estadoSincronizacion === EstadoSincronizacion.PENDIENTE_OFFLINE
      ) {
        toast({
          title: 'Sin conexión: venta guardada localmente',
          description: `Comprobante ${venta.numeroComprobante} encolado para sincronizar.`,
          variant: 'success',
        });
      } else {
        queryClient.invalidateQueries({ queryKey: ['caja-activa'] });
        queryClient.invalidateQueries({ queryKey: ['inventario'] });
        queryClient.invalidateQueries({ queryKey: ['pos-inventario'] });
        queryClient.invalidateQueries({ queryKey: ['inventario-resumen'] });
        queryClient.invalidateQueries({ queryKey: ['ventas'] });
        queryClient.invalidateQueries({ queryKey: ['ventas-turno'] });
        queryClient.invalidateQueries({ queryKey: ['reportes-core'] });
        toast({
          title: `Venta ${venta.numeroComprobante ?? ''} registrada`,
          description: `Total cobrado: ${moneda} ${venta.totalVenta}`,
          variant: 'success',
        });
      }
      onClose();
      onSaleCompleted(venta);
    } catch (err) {
      const msg = getApiErrorMessage(err);
      setErrorMsg(msg);
      toast({
        title: 'No se pudo completar el cobro',
        description: msg,
        variant: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Actualiza el monto de una fila y auto-balancea si hay exactamente 2 filas (pago mixto ágil)
  const updateRowAmount = (rowId: string, newVal: string) => {
    setPagos((prev) => {
      if (prev.length === 2) {
        const editedCents = Math.round((Number(newVal) || 0) * 100);
        const clampedEdited = Math.min(totalCents, Math.max(0, editedCents));
        const siblingCents = totalCents - clampedEdited;
        return prev.map((row) =>
          row.id === rowId
            ? { ...row, monto: newVal }
            : { ...row, monto: formatCents(siblingCents) },
        );
      }
      return prev.map((row) =>
        row.id === rowId ? { ...row, monto: newVal } : row,
      );
    });
  };

  const handleKeypadPress = (key: string) => {
    const applyEdit = (prev: string) => {
      if (key === 'C') return '';
      if (key === 'BACK') return prev.slice(0, -1);
      if (key === '.') {
        if (prev.includes('.')) return prev;
        return prev ? `${prev}.` : '0.';
      }
      const next = prev === '0' ? key : `${prev}${key}`;
      if (/^\d+(\.\d{0,2})?$/.test(next)) return next;
      return prev;
    };

    if (activeTarget === 'efectivo') {
      setEfectivoRecibido((prev) => applyEdit(prev));
      return;
    }

    const currentRow = pagos.find((r) => r.id === activeTarget);
    if (currentRow) {
      updateRowAmount(activeTarget, applyEdit(currentRow.monto));
    }
  };

  // En modo 1 solo pago: cambia el método directo por el total en 1 clic.
  const handleSelectSingleMethod = (metodo: MetodoPago) => {
    const rowId = pagos[0]?.id ?? crypto.randomUUID();
    setPagos([
      {
        id: rowId,
        metodoPago: metodo,
        monto: totalStr,
        referencia: pagos[0]?.referencia ?? '',
      },
    ]);
    if (metodo !== MetodoPago.EFECTIVO) {
      setEfectivoRecibido('');
      setActiveTarget(rowId);
    } else {
      setActiveTarget('efectivo');
    }
  };

  // Agrega un método adicional para pago mixto (50/50 o editable auto-balanceado)
  const handleAddMixedPayment = () => {
    const used = new Set(pagos.map((p) => p.metodoPago));
    const nextMetodo =
      metodosActivos.find((m) => !used.has(m)) ?? metodosActivos[0];
    const newRowId = crypto.randomUUID();

    if (pagos.length === 1) {
      // Inicia segunda fila en 0.00 y enfoca para que al digitar (ej. 40 en Yape) el efectivo baje solo a 100
      setPagos((prev) => [
        ...prev,
        {
          id: newRowId,
          metodoPago: nextMetodo,
          monto: '',
          referencia: '',
        },
      ]);
      setActiveTarget(newRowId);
      return;
    }

    const remaining = Math.max(0, totalCents - sumaPagosCents);
    setPagos((prev) => [
      ...prev,
      {
        id: newRowId,
        metodoPago: nextMetodo,
        monto: formatCents(remaining),
        referencia: '',
      },
    ]);
    setActiveTarget(newRowId);
  };

  const handleRemoveRow = (rowId: string) => {
    setPagos((prev) => {
      const remainingRows = prev.filter((p) => p.id !== rowId);
      if (remainingRows.length === 1) {
        remainingRows[0] = { ...remainingRows[0], monto: totalStr };
      }
      return remainingRows;
    });
  };

  const canSubmit =
    !isSubmitting &&
    restanteCents === 0 &&
    pagos.some((p) => Math.round((Number(p.monto) || 0) * 100) > 0) &&
    cashShortageCents === 0;

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      title="Cobrar Venta (Pagos Mixtos)"
      description={`Comprobante: ${tipoComprobante}${cliente ? ` • Cliente: ${cliente.nombres}` : ' • Público General'}`}
      footer={
        <>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancelar
          </Button>
          <Button
            size="lg"
            className="min-w-48 font-bold"
            disabled={!canSubmit}
            onClick={handleConfirmPayment}
          >
            <CheckCircle2 className="w-5 h-5" />
            {isSubmitting
              ? 'Procesando cobro...'
              : `Confirmar Cobro (${moneda} ${totalStr})`}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {errorMsg && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Banner Totales */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Total a Cobrar
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-0.5">
              {moneda} {totalStr}
            </p>
          </div>

          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              {restanteCents === 0
                ? 'Total Cubierto'
                : restanteCents > 0
                  ? 'Falta Cubrir'
                  : 'Excede Total'}
            </p>
            <p
              className={`text-2xl font-extrabold tabular-nums mt-0.5 ${
                restanteCents === 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {moneda}{' '}
              {restanteCents === 0
                ? formatCents(sumaPagosCents)
                : formatCents(Math.abs(restanteCents))}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3.5 ${
              cashShortageCents > 0
                ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30'
            }`}
          >
            <p
              className={`text-[11px] font-semibold uppercase tracking-wider ${
                cashShortageCents > 0
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {cashShortageCents > 0
                ? 'Efectivo Insuficiente'
                : 'Vuelto al Cliente'}
            </p>
            <p
              className={`text-2xl font-extrabold tabular-nums mt-0.5 ${
                cashShortageCents > 0
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {moneda}{' '}
              {formatCents(
                cashShortageCents > 0 ? cashShortageCents : vueltoCents,
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Columna izquierda: Método único o pago mixto + efectivo recibido */}
          <div className="lg:col-span-7 space-y-4">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {pagos.length === 1
                    ? 'Método de Pago (1 clic)'
                    : 'Pagos Combinados (Auto-balance)'}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  onClick={handleAddMixedPayment}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Combinar otro pago
                </Button>
              </div>

              {pagos.length === 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {metodosActivos.map((m) => {
                    const isSelected = pagos[0]?.metodoPago === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleSelectSingleMethod(m)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                          isSelected
                            ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {METODO_LABELS[m]}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="space-y-2">
                {pagos.length === 1 && pagos[0].metodoPago !== MetodoPago.EFECTIVO && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-3 space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground">
                      Referencia / N° de Operación ({METODO_LABELS[pagos[0].metodoPago]}, opcional)
                    </label>
                    <Input
                      value={pagos[0].referencia}
                      onChange={(e) => {
                        const refVal = e.target.value;
                        setPagos((prev) =>
                          prev.map((p, i) =>
                            i === 0 ? { ...p, referencia: refVal } : p,
                          ),
                        );
                      }}
                      placeholder="Ej. N° operación Yape / últimos 4 dígitos tarjeta"
                      className="h-9 text-xs"
                    />
                  </div>
                )}

                {pagos.length > 1 &&
                  pagos.map((row) => (
                    <div
                      key={row.id}
                      className={`rounded-xl border p-3 space-y-2 transition-colors ${
                        activeTarget === row.id
                          ? 'border-primary bg-primary/5'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <select
                          value={row.metodoPago}
                          onChange={(e) => {
                            const nextMetodo = e.target.value as MetodoPago;
                            setPagos((prev) =>
                              prev.map((p) =>
                                p.id === row.id
                                  ? { ...p, metodoPago: nextMetodo }
                                  : p,
                              ),
                            );
                          }}
                          className="h-10 rounded-lg border border-input bg-white dark:bg-[#111827] px-2.5 text-sm font-semibold"
                        >
                          {metodosActivos.map((m) => (
                            <option key={m} value={m}>
                              {METODO_LABELS[m]}
                            </option>
                          ))}
                        </select>

                        <div className="relative flex-1">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={row.monto}
                            placeholder="0.00"
                            onFocus={() => setActiveTarget(row.id)}
                            onChange={(e) =>
                              updateRowAmount(row.id, e.target.value)
                            }
                            className="h-10 font-bold tabular-nums text-right pr-3"
                          />
                        </div>

                        {pagos.length > 2 && restanteCents !== 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const currentRowCents = Math.round(
                                (Number(row.monto) || 0) * 100,
                              );
                              const nextCents = Math.max(
                                0,
                                currentRowCents + restanteCents,
                              );
                              updateRowAmount(row.id, formatCents(nextCents));
                            }}
                          >
                            Completar
                          </Button>
                        )}

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRemoveRow(row.id)}
                        >
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>

                      {row.metodoPago !== MetodoPago.EFECTIVO && (
                        <Input
                          value={row.referencia}
                          onChange={(e) =>
                            setPagos((prev) =>
                              prev.map((p) =>
                                p.id === row.id
                                  ? { ...p, referencia: e.target.value }
                                  : p,
                              ),
                            )
                          }
                          placeholder="N° operación / referencia (opcional)"
                          className="h-8 text-xs"
                        />
                      )}
                    </div>
                  ))}
              </div>
            </div>

            {efectivoAplicadoCents > 0 && (
              <div
                onClick={() => setActiveTarget('efectivo')}
                className={`rounded-xl border p-3.5 space-y-2.5 cursor-pointer ${
                  activeTarget === 'efectivo'
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    <Banknote className="w-4 h-4" />
                    Efectivo Entregado (para vuelto)
                  </span>
                  <Badge variant="outline">
                    Aplica: {moneda} {formatCents(efectivoAplicadoCents)}
                  </Badge>
                </div>

                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={efectivoRecibido}
                  placeholder={`Exacto: ${moneda} ${formatCents(efectivoAplicadoCents)}`}
                  onFocus={() => setActiveTarget('efectivo')}
                  onChange={(e) => setEfectivoRecibido(e.target.value)}
                  className="h-11 text-lg font-extrabold tabular-nums text-right"
                />

                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={!hasCustomCashInput ? 'default' : 'outline'}
                    onClick={() => {
                      setEfectivoRecibido('');
                      setActiveTarget('efectivo');
                    }}
                  >
                    Exacto ({moneda} {formatCents(efectivoAplicadoCents)})
                  </Button>
                  {QUICK_BILLS.map((bill) => (
                    <Button
                      key={bill}
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const currentCents = hasCustomCashInput
                          ? Math.round((Number(efectivoRecibido) || 0) * 100)
                          : 0;
                        const nextCents = currentCents + bill * 100;
                        setEfectivoRecibido(formatCents(nextCents));
                        setActiveTarget('efectivo');
                      }}
                    >
                      +{bill}
                    </Button>
                  ))}
                  {hasCustomCashInput && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEfectivoRecibido('');
                        setActiveTarget('efectivo');
                      }}
                    >
                      Limpiar
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-4 text-[11px] text-muted-foreground pt-1">
              <span className="inline-flex items-center gap-1">
                <CreditCard className="w-3.5 h-3.5" /> Si dejas efectivo vacío se cobra exacto
              </span>
              <span className="inline-flex items-center gap-1">
                <Smartphone className="w-3.5 h-3.5" /> En 2 pagos el saldo se ajusta solo
              </span>
            </div>
          </div>

          {/* Columna derecha: Teclado numérico táctil */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3.5 flex flex-col justify-between gap-2">
            <div className="text-xs font-semibold text-muted-foreground text-center pb-1">
              Editando:{' '}
              <strong className="text-foreground">
                {activeTarget === 'efectivo'
                  ? 'Efectivo recibido'
                  : 'Monto de pago seleccionado'}
              </strong>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                '7',
                '8',
                '9',
                '4',
                '5',
                '6',
                '1',
                '2',
                '3',
                '.',
                '0',
                'BACK',
              ].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKeypadPress(key)}
                  className="h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition flex items-center justify-center cursor-pointer"
                >
                  {key === 'BACK' ? <Delete className="w-5 h-5" /> : key}
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full h-10 font-semibold"
              onClick={() => handleKeypadPress('C')}
            >
              Limpiar campo (C)
            </Button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
