import {
  EstadoSincronizacion,
  EstadoVenta,
  type PaginatedResponse,
  type VentaDto,
} from '@saas-erp/shared';
import { useQuery } from '@tanstack/react-query';
import { Printer, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalPortal } from '@/components/ui/modal-portal';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

interface VentasTurnoModalProps {
  open: boolean;
  onClose: () => void;
  cajaTurnoId: string | null;
  onSelectReprint: (venta: VentaDto) => void;
}

export default function VentasTurnoModal({
  open,
  onClose,
  cajaTurnoId,
  onSelectReprint,
}: VentasTurnoModalProps) {
  const sucursalActivaId = useAuthStore((s) => s.sucursalActivaId);
  const moneda = useAuthStore((s) => s.configuracion?.monedaSimbolo || 'S/');

  const query = useQuery({
    queryKey: ['ventas-turno', sucursalActivaId, cajaTurnoId],
    enabled: open && Boolean(sucursalActivaId) && Boolean(cajaTurnoId),
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<VentaDto>>(
        '/ventas',
        {
          params: {
            page: 1,
            limit: 30,
            cajaTurnoId,
          },
        },
      );
      return data.items;
    },
  });

  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      title={
        <span className="inline-flex items-center gap-2">
          <Receipt className="w-5 h-5 text-primary" />
          Ventas del Turno Actual
        </span>
      }
      description="Consulta rápida de comprobantes emitidos en el turno para reimpresión en 80mm."
    >
      {!cajaTurnoId ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          No hay un turno de caja abierto actualmente.
        </p>
      ) : query.isLoading ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          Cargando ventas del turno...
        </p>
      ) : (query.data?.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          Aún no se han registrado ventas en este turno.
        </p>
      ) : (
        <div className="max-h-96 overflow-y-auto custom-scrollbar space-y-2">
          {query.data?.map((v) => (
            <div
              key={v.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold">
                    {v.numeroComprobante ?? v.id.slice(0, 8)}
                  </span>
                  <Badge
                    variant={
                      v.estado === EstadoVenta.COMPLETADA
                        ? 'default'
                        : 'destructive'
                    }
                    className="text-[10px]"
                  >
                    {v.estado}
                  </Badge>
                  {v.estadoSincronizacion ===
                    EstadoSincronizacion.COMPLETADO_CON_ALERTAS && (
                    <Badge variant="destructive" className="text-[10px]">
                      Alerta Sobreventa
                    </Badge>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {new Date(v.fechaEmision).toLocaleTimeString('es-PE', {
                    timeStyle: 'short',
                  })}{' '}
                  •{' '}
                  {v.cliente
                    ? `${v.cliente.nombres} ${v.cliente.apellidos ?? ''}`.trim()
                    : 'Público General'}{' '}
                  • {v.pagos.map((p) => p.metodoPago).join(' + ')}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="font-extrabold text-sm tabular-nums">
                  {moneda} {v.totalVenta}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onClose();
                    onSelectReprint(v);
                  }}
                >
                  <Printer className="w-3.5 h-3.5" />
                  80mm
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModalPortal>
  );
}
