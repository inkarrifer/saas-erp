import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BILLETEO_META,
  type CajaTurnoDto,
  DENOMINACIONES_BILLETEO,
  EstadoCaja,
} from '@saas-erp/shared';
import { Printer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useAuthStore } from '@/stores/auth.store';

interface ReporteZModalProps {
  open: boolean;
  onClose: () => void;
  turno: CajaTurnoDto | null;
}

export default function ReporteZModal({
  open,
  onClose,
  turno,
}: ReporteZModalProps) {
  const empresa = useAuthStore((s) => s.empresa);
  const configuracion = useAuthStore((s) => s.configuracion);
  const moneda = configuracion?.monedaSimbolo || 'S/';
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!printing) return;

    document.body.classList.add('printing-reporte-a4');

    const handleAfterPrint = () => {
      document.body.classList.remove('printing-reporte-a4');
      setPrinting(false);
    };

    window.addEventListener('afterprint', handleAfterPrint);
    const timer = window.setTimeout(() => {
      window.print();
    }, 60);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-reporte-a4');
    };
  }, [printing]);

  if (!turno) return null;

  const diffNum = Number(turno.diferencia);
  const nombreEmpresa =
    configuracion?.nombreComercial ||
    empresa?.nombre ||
    'Empresa';

  const renderReportContent = () => (
    <div className="space-y-5 text-sm">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-extrabold">{nombreEmpresa}</h3>
          {empresa?.ruc && (
            <p className="text-xs text-muted-foreground">
              RUC: {empresa.ruc}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Sucursal: {turno.sucursalNombre}
          </p>
        </div>
        <div className="sm:text-right">
          <div className="font-extrabold text-base tracking-tight">
            REPORTE Z — ARQUEO DE CAJA
          </div>
          <div className="text-xs text-muted-foreground font-mono">
            Turno #{turno.id.slice(0, 8).toUpperCase()}
          </div>
          <Badge
            variant={
              turno.estado === EstadoCaja.CERRADA ? 'default' : 'secondary'
            }
            className="mt-1"
          >
            {turno.estado}
          </Badge>
        </div>
      </div>

      {/* Datos de Apertura / Cierre */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50/70 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
        <div>
          <span className="text-muted-foreground block">Apertura</span>
          <span className="font-semibold">{turno.usuarioAperturaNombre}</span>
          <span className="block text-[11px] text-muted-foreground">
            {new Date(turno.fechaApertura).toLocaleString('es-PE')}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Cierre</span>
          <span className="font-semibold">
            {turno.usuarioCierreNombre ?? 'En curso'}
          </span>
          <span className="block text-[11px] text-muted-foreground">
            {turno.fechaCierre
              ? new Date(turno.fechaCierre).toLocaleString('es-PE')
              : '—'}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Ventas del Turno</span>
          <span className="font-bold text-sm">
            {turno.cantidadVentas} comprobantes
          </span>
          <span className="block text-[11px] text-muted-foreground">
            Total: {moneda} {turno.totalVentas}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Diferencia Arqueo</span>
          <span
            className={`font-extrabold text-sm ${
              diffNum === 0
                ? 'text-emerald-600'
                : diffNum > 0
                  ? 'text-amber-600'
                  : 'text-red-600'
            }`}
          >
            {diffNum > 0 ? '+' : ''}
            {moneda} {turno.diferencia}
          </span>
        </div>
      </div>

      {/* Cuadre de Efectivo */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print-break-inside-avoid">
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Resumen de Efectivo en Gaveta
          </h4>
          <div className="flex justify-between text-xs">
            <span>(+) Fondo Inicial de Apertura</span>
            <span className="font-semibold tabular-nums">
              {moneda} {turno.montoInicial}
            </span>
          </div>
          <div className="flex justify-between text-xs">
            <span>(+) Ventas en Efectivo</span>
            <span className="font-semibold tabular-nums">
              {moneda} {turno.totalEfectivoSistema}
            </span>
          </div>
          <div className="flex justify-between text-xs">
            <span>(+) Ingresos Manuales</span>
            <span className="font-semibold tabular-nums text-emerald-600">
              {moneda} {turno.totalIngresos}
            </span>
          </div>
          <div className="flex justify-between text-xs">
            <span>(-) Egresos / Gastos</span>
            <span className="font-semibold tabular-nums text-amber-600">
              {moneda} {turno.totalEgresos}
            </span>
          </div>
          <div className="flex justify-between text-xs">
            <span>(-) Retiros / Depósitos</span>
            <span className="font-semibold tabular-nums text-red-600">
              {moneda} {turno.totalRetiros}
            </span>
          </div>
          <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex justify-between font-bold">
            <span>Efectivo Esperado (Sistema)</span>
            <span className="tabular-nums">
              {moneda} {turno.montoCalculadoSistema}
            </span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Efectivo Real Contado</span>
            <span className="tabular-nums">
              {moneda} {turno.efectivoRealCaja}
            </span>
          </div>
          <div className="flex justify-between font-extrabold border-t border-slate-200 dark:border-slate-800 pt-2">
            <span>Diferencia</span>
            <span className="tabular-nums">
              {diffNum > 0 ? '+' : ''}
              {moneda} {turno.diferencia}
            </span>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Ventas por Método de Pago
          </h4>
          {turno.desgloseMetodosPago.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2">
              Sin ventas registradas en este turno.
            </p>
          ) : (
            turno.desgloseMetodosPago.map((d) => (
              <div key={d.metodoPago} className="flex justify-between text-xs">
                <span>{d.metodoPago}</span>
                <span className="font-semibold tabular-nums">
                  {moneda} {d.total}
                </span>
              </div>
            ))
          )}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex justify-between text-xs">
            <span>Total Medios Digitales / Otros</span>
            <span className="font-bold tabular-nums">
              {moneda} {turno.totalDigitalSistema}
            </span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Total General Ventas</span>
            <span className="tabular-nums">
              {moneda} {turno.totalVentas}
            </span>
          </div>
        </div>
      </div>

      {/* Detalle Billeteo */}
      {turno.billeteoDetalle && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 print-break-inside-avoid">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
            Detalle de Billeteo Declarado
          </h4>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs">
            {DENOMINACIONES_BILLETEO.map((denom) => {
              const count = turno.billeteoDetalle?.[denom] ?? 0;
              if (count <= 0) return null;
              const subtotal = (
                (Math.round(BILLETEO_META[denom].valor * 100) * count) /
                100
              ).toFixed(2);
              return (
                <div
                  key={denom}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5"
                >
                  <div className="font-bold">
                    {moneda} {BILLETEO_META[denom].label} × {count}
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    {moneda} {subtotal}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Movimientos Manuales */}
      {turno.movimientos.length > 0 && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 print-break-inside-avoid">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
            Movimientos Manuales del Turno ({turno.movimientos.length})
          </h4>
          <div className="space-y-1.5 text-xs">
            {turno.movimientos.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800/60 pb-1 last:pb-0"
              >
                <div className="min-w-0">
                  <span className="font-semibold">{m.tipo}</span> —{' '}
                  <span className="text-muted-foreground">{m.motivo}</span>
                </div>
                <span className="font-bold tabular-nums shrink-0">
                  {moneda} {m.monto}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {turno.observaciones && (
        <div className="text-xs text-muted-foreground border-t border-slate-200 dark:border-slate-800 pt-3">
          <strong>Observaciones:</strong> {turno.observaciones}
        </div>
      )}
    </div>
  );

  return (
    <>
      <ModalPortal
        open={open}
        onClose={onClose}
        maxWidthClass="max-w-3xl"
        title="Reporte Z de Caja"
        description="Resumen auditable de apertura, movimientos, ventas y arqueo."
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cerrar
            </Button>
            <Button onClick={() => setPrinting(true)}>
              <Printer className="w-4 h-4" />
              Imprimir Reporte Z (A4)
            </Button>
          </>
        }
      >
        {renderReportContent()}
      </ModalPortal>

      {printing &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="print-a4-portal hidden print:block">
            <div className="print-a4-sheet">{renderReportContent()}</div>
          </div>,
          document.body,
        )}
    </>
  );
}
