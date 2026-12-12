import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { EstadoSincronizacion, type VentaDto } from '@saas-erp/shared';
import { CheckCircle2, Printer, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalPortal } from '@/components/ui/modal-portal';
import { useAuthStore } from '@/stores/auth.store';

interface Ticket80mmModalProps {
  open: boolean;
  onClose: () => void;
  venta: VentaDto | null;
}

export default function Ticket80mmModal({
  open,
  onClose,
  venta,
}: Ticket80mmModalProps) {
  const empresa = useAuthStore((s) => s.empresa);
  const configuracion = useAuthStore((s) => s.configuracion);
  const moneda = configuracion?.monedaSimbolo || 'S/';
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!printing) return;

    document.body.classList.add('printing-thermal-80mm');

    const handleAfterPrint = () => {
      document.body.classList.remove('printing-thermal-80mm');
      setPrinting(false);
    };

    window.addEventListener('afterprint', handleAfterPrint);
    const timer = window.setTimeout(() => {
      window.print();
    }, 60);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-thermal-80mm');
    };
  }, [printing]);

  if (!venta) return null;

  const nombreComercial =
    configuracion?.nombreComercial || empresa?.nombre || 'Mi Negocio';
  const mensajePie =
    configuracion?.mensajePieTicket || '¡Gracias por su compra!';

  const renderThermalContent = () => (
    <div className="print-thermal-ticket bg-white text-black p-3 rounded-lg border border-slate-200 print:border-0 print:p-0 print:rounded-none font-mono text-[11px] leading-snug max-w-[300px] mx-auto">
      <div className="text-center space-y-0.5 pb-2 border-b border-dashed border-slate-400">
        <div className="font-bold text-sm uppercase">{nombreComercial}</div>
        {empresa?.ruc && <div>RUC: {empresa.ruc}</div>}
        <div>{venta.sucursalNombre}</div>
        <div className="font-bold pt-1">
          {venta.tipoComprobante.replace('_', ' ')} N°{' '}
          {venta.numeroComprobante ?? venta.id.slice(0, 8).toUpperCase()}
        </div>
        <div>
          {new Date(venta.fechaEmision).toLocaleString('es-PE', {
            dateStyle: 'short',
            timeStyle: 'short',
          })}
        </div>
      </div>

      <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5">
        <div>Cajero: {venta.usuarioNombre}</div>
        <div>
          Cliente:{' '}
          {venta.cliente
            ? `${venta.cliente.nombres} ${venta.cliente.apellidos ?? ''} (${venta.cliente.tipoDocumento} ${venta.cliente.numeroDocumento})`.trim()
            : 'Público General'}
        </div>
      </div>

      <div className="py-2 border-b border-dashed border-slate-400 space-y-1.5">
        <div className="flex justify-between font-bold">
          <span>DESCRIPCIÓN</span>
          <span>IMPORTE</span>
        </div>
        {venta.detalles.map((d) => (
          <div key={d.id} className="space-y-0.5">
            <div className="break-words font-medium">
              {d.nombreSnapshot}
              {d.esComodin ? ' *' : ''}
            </div>
            <div className="flex justify-between text-[10px]">
              <span>
                {d.cantidad} × {moneda} {d.precioUnitario}
              </span>
              <span className="font-semibold">
                {moneda} {d.subtotal}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5">
        <div className="flex justify-between">
          <span>Op. Gravada:</span>
          <span>
            {moneda} {venta.subtotal}
          </span>
        </div>
        <div className="flex justify-between">
          <span>IGV:</span>
          <span>
            {moneda} {venta.igv}
          </span>
        </div>
        {Number(venta.descuento) > 0 && (
          <div className="flex justify-between">
            <span>Descuento:</span>
            <span>
              -{moneda} {venta.descuento}
            </span>
          </div>
        )}
        <div className="flex justify-between font-bold text-sm pt-1">
          <span>TOTAL:</span>
          <span>
            {moneda} {venta.totalVenta}
          </span>
        </div>
      </div>

      <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5">
        <div className="font-bold">PAGOS:</div>
        {venta.pagos.map((p) => (
          <div key={p.id} className="flex justify-between">
            <span>
              {p.metodoPago}
              {p.referencia ? ` (${p.referencia})` : ''}
            </span>
            <span>
              {moneda} {p.monto}
            </span>
          </div>
        ))}
        {Number(venta.vueltoCalculado) > 0 && (
          <div className="flex justify-between font-bold pt-0.5">
            <span>VUELTO:</span>
            <span>
              {moneda} {venta.vueltoCalculado}
            </span>
          </div>
        )}
      </div>

      <div className="pt-2 text-center space-y-1">
        <div className="break-words">{mensajePie}</div>
        <div className="text-[9px] text-slate-600">
          Representación impresa de comprobante POS
        </div>
      </div>
    </div>
  );

  return (
    <>
      <ModalPortal
        open={open}
        onClose={onClose}
        maxWidthClass="max-w-md"
        title={
          <span className="inline-flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
            Venta Completada
          </span>
        }
        description="Comprobante listo para impresión térmica de 80mm."
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Nueva Venta
            </Button>
            <Button onClick={() => setPrinting(true)}>
              <Printer className="w-4 h-4" />
              Imprimir Ticket 80mm
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge variant="default">
              {venta.numeroComprobante ?? venta.id.slice(0, 8)}
            </Badge>
            {venta.estadoSincronizacion ===
              EstadoSincronizacion.PENDIENTE_OFFLINE && (
              <Badge variant="outline" className="gap-1 border-amber-400 text-amber-700 dark:text-amber-300">
                <WifiOff className="w-3 h-3" />
                Pendiente Offline
              </Badge>
            )}
            {Number(venta.vueltoCalculado) > 0 && (
              <Badge variant="secondary">
                Vuelto: {moneda} {venta.vueltoCalculado}
              </Badge>
            )}
          </div>
          {renderThermalContent()}
        </div>
      </ModalPortal>

      {printing &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="print-thermal-portal hidden print:block">
            {renderThermalContent()}
          </div>,
          document.body,
        )}
    </>
  );
}
