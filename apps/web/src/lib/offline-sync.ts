import {
  EstadoSincronizacion,
  type SyncVentasResponseDto,
} from '@saas-erp/shared';
import { apiClient } from './api-client';
import {
  addSyncAlerts,
  clearSyncAlerts,
  listOfflineSales,
  listSyncAlerts,
  markOfflineSaleFailed,
  removeOfflineSale,
} from './offline-db';

export const OFFLINE_QUEUE_CHANGED_EVENT = 'saas-erp:offline-queue-changed';

export function emitOfflineQueueChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_CHANGED_EVENT));
  }
}

export async function getOfflinePartitionStatus(
  empresaId: string,
  sucursalId: string,
) {
  const [sales, alerts] = await Promise.all([
    listOfflineSales(empresaId, sucursalId),
    listSyncAlerts(empresaId, sucursalId),
  ]);
  return {
    offlineSalesCount: sales.length,
    failedSalesCount: sales.filter((s) => s.status === 'FAILED').length,
    syncAlertsCount: alerts.length,
    sales,
    alerts,
  };
}

export async function dismissOfflineSyncAlerts(
  empresaId: string,
  sucursalId: string,
) {
  await clearSyncAlerts(empresaId, sucursalId);
  emitOfflineQueueChanged();
}

export async function syncOfflineSalesForPartition(
  empresaId: string,
  sucursalId: string,
): Promise<SyncVentasResponseDto | null> {
  const queued = await listOfflineSales(empresaId, sucursalId);
  if (queued.length === 0) return null;

  const { data } = await apiClient.post<SyncVentasResponseDto>(
    '/ventas/sync',
    {
      ventas: queued.map((q) => q.payload),
    },
    {
      headers: {
        'X-Sucursal-Id': sucursalId,
      },
    },
  );

  const newAlerts: Array<{
    clientUuid: string;
    numeroComprobante: string | null;
    estadoSincronizacion: EstadoSincronizacion;
    createdAt: string;
  }> = [];

  for (const res of data.results) {
    if (res.status === 'SYNCED' || res.status === 'ALREADY_SYNCED') {
      await removeOfflineSale(res.clientUuid);
      if (
        res.hasStockAlert ||
        res.estadoSincronizacion === EstadoSincronizacion.COMPLETADO_CON_ALERTAS
      ) {
        newAlerts.push({
          clientUuid: res.clientUuid,
          numeroComprobante: res.numeroComprobante ?? null,
          estadoSincronizacion: EstadoSincronizacion.COMPLETADO_CON_ALERTAS,
          createdAt: new Date().toISOString(),
        });
      }
    } else if (res.status === 'FAILED') {
      await markOfflineSaleFailed(
        res.clientUuid,
        res.errorMessage || 'Error al sincronizar venta',
      );
    }
  }

  if (newAlerts.length > 0) {
    await addSyncAlerts(newAlerts, empresaId, sucursalId);
  }

  emitOfflineQueueChanged();
  return data;
}
