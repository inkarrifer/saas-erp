import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import { getApiErrorMessage } from '@/lib/api-client';
import {
  type OfflineQueuedSale,
  type PostSyncAlertRecord,
} from '@/lib/offline-db';
import {
  dismissOfflineSyncAlerts,
  getOfflinePartitionStatus,
  OFFLINE_QUEUE_CHANGED_EVENT,
  syncOfflineSalesForPartition,
} from '@/lib/offline-sync';
import { useAuthStore } from '@/stores/auth.store';

export function useOfflinePosStatus() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const empresaId = useAuthStore((s) => s.empresa?.id ?? null);
  const sucursalId = useAuthStore((s) => s.sucursalActivaId);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineSalesCount, setOfflineSalesCount] = useState(0);
  const [failedSalesCount, setFailedSalesCount] = useState(0);
  const [syncAlertsCount, setSyncAlertsCount] = useState(0);
  const [queuedSales, setQueuedSales] = useState<OfflineQueuedSale[]>([]);
  const [alerts, setAlerts] = useState<PostSyncAlertRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  const refresh = useCallback(async () => {
    if (!empresaId || !sucursalId) {
      setOfflineSalesCount(0);
      setFailedSalesCount(0);
      setSyncAlertsCount(0);
      setQueuedSales([]);
      setAlerts([]);
      return;
    }
    const status = await getOfflinePartitionStatus(empresaId, sucursalId);
    setOfflineSalesCount(status.offlineSalesCount);
    setFailedSalesCount(status.failedSalesCount);
    setSyncAlertsCount(status.syncAlertsCount);
    setQueuedSales(status.sales);
    setAlerts(status.alerts);
  }, [empresaId, sucursalId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onQueueChange = () => {
      refresh();
    };
    const onOnline = () => {
      setIsOnline(true);
      refresh();
    };
    const onOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, onQueueChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refresh]);

  const syncNow = useCallback(async () => {
    if (!empresaId || !sucursalId || isSyncing) return null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast({
        title: 'Sin conexión a internet',
        description: 'Conecta el equipo antes de sincronizar las ventas.',
        variant: 'error',
      });
      return null;
    }

    setIsSyncing(true);
    try {
      const res = await syncOfflineSalesForPartition(empresaId, sucursalId);
      await refresh();
      if (!res) return null;

      queryClient.invalidateQueries({ queryKey: ['caja-activa'] });
      queryClient.invalidateQueries({ queryKey: ['inventario'] });
      queryClient.invalidateQueries({ queryKey: ['pos-inventario'] });
      queryClient.invalidateQueries({ queryKey: ['inventario-resumen'] });
      queryClient.invalidateQueries({ queryKey: ['ventas'] });
      queryClient.invalidateQueries({ queryKey: ['ventas-turno'] });
      queryClient.invalidateQueries({ queryKey: ['reportes-core'] });

      if (res.failedCount > 0) {
        toast({
          title: `Sincronización parcial (${res.syncedCount + res.alreadySyncedCount} ok, ${res.failedCount} con error)`,
          description:
            'Revisa las ventas fallidas (por ejemplo caja cerrada o permisos).',
          variant: 'error',
        });
      } else if (res.alertCount > 0) {
        toast({
          title: `Sincronización completada con ${res.alertCount} alerta(s) de sobreventa`,
          description:
            'Las ventas se guardaron como COMPLETADO_CON_ALERTAS para revisión de inventario.',
          variant: 'success',
        });
      } else {
        toast({
          title: 'Ventas sincronizadas correctamente',
          description: `${res.syncedCount} enviada(s), ${res.alreadySyncedCount} ya registrada(s).`,
          variant: 'success',
        });
      }
      return res;
    } catch (err) {
      toast({
        title: 'Error al sincronizar ventas offline',
        description: getApiErrorMessage(err),
        variant: 'error',
      });
      return null;
    } finally {
      setIsSyncing(false);
    }
  }, [empresaId, sucursalId, isSyncing, refresh, queryClient, toast]);

  const dismissAlerts = useCallback(async () => {
    if (!empresaId || !sucursalId) return;
    await dismissOfflineSyncAlerts(empresaId, sucursalId);
    await refresh();
  }, [empresaId, sucursalId, refresh]);

  return {
    isOnline,
    offlineSalesCount,
    failedSalesCount,
    syncAlertsCount,
    queuedSales,
    alerts,
    isSyncing,
    syncNow,
    dismissAlerts,
    refresh,
  };
}
