import {
  type CajaTurnoDto,
  type CategoriaDto,
  type EstadoSincronizacion,
  type ProductoDto,
  type SyncVentaInput,
  type VentaDto,
} from '@saas-erp/shared';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

export interface PosOfflineSnapshot {
  partitionKey: string; // `${empresaId}:${sucursalId}`
  empresaId: string;
  sucursalId: string;
  productos: ProductoDto[];
  categorias: CategoriaDto[];
  stockByVariante: Record<string, string>;
  cajaActiva: CajaTurnoDto | null;
  updatedAt: string;
}

export interface OfflineQueuedSale {
  clientUuid: string;
  partitionKey: string;
  empresaId: string;
  sucursalId: string;
  fechaEmisionLocal: string;
  payload: SyncVentaInput;
  receiptPreview: VentaDto;
  status: 'PENDING' | 'FAILED';
  errorMessage?: string;
  createdAt: string;
}

export interface PostSyncAlertRecord {
  clientUuid: string;
  partitionKey: string;
  numeroComprobante: string | null;
  estadoSincronizacion: EstadoSincronizacion;
  createdAt: string;
}

interface PosOfflineDB extends DBSchema {
  'pos-snapshots': {
    key: string;
    value: PosOfflineSnapshot;
  };
  'offline-sales': {
    key: string;
    value: OfflineQueuedSale;
    indexes: { 'by-partition': string };
  };
  'sync-alerts': {
    key: string;
    value: PostSyncAlertRecord;
    indexes: { 'by-partition': string };
  };
}

const DB_NAME = 'saas-erp-pos-offline';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<PosOfflineDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<PosOfflineDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('pos-snapshots')) {
          db.createObjectStore('pos-snapshots', { keyPath: 'partitionKey' });
        }
        if (!db.objectStoreNames.contains('offline-sales')) {
          const store = db.createObjectStore('offline-sales', {
            keyPath: 'clientUuid',
          });
          store.createIndex('by-partition', 'partitionKey');
        }
        if (!db.objectStoreNames.contains('sync-alerts')) {
          const alertStore = db.createObjectStore('sync-alerts', {
            keyPath: 'clientUuid',
          });
          alertStore.createIndex('by-partition', 'partitionKey');
        }
      },
    });
  }
  return dbPromise;
}

export function buildPartitionKey(empresaId: string, sucursalId: string): string {
  return `${empresaId}:${sucursalId}`;
}

export async function savePosSnapshot(
  snapshot: Omit<PosOfflineSnapshot, 'partitionKey' | 'updatedAt'>,
): Promise<void> {
  const db = await getDb();
  const partitionKey = buildPartitionKey(
    snapshot.empresaId,
    snapshot.sucursalId,
  );
  await db.put('pos-snapshots', {
    ...snapshot,
    partitionKey,
    updatedAt: new Date().toISOString(),
  });
}

export async function getPosSnapshot(
  empresaId: string,
  sucursalId: string,
): Promise<PosOfflineSnapshot | undefined> {
  const db = await getDb();
  return db.get('pos-snapshots', buildPartitionKey(empresaId, sucursalId));
}

export async function enqueueOfflineSale(
  record: Omit<OfflineQueuedSale, 'partitionKey' | 'createdAt' | 'status'>,
): Promise<void> {
  const db = await getDb();
  const partitionKey = buildPartitionKey(record.empresaId, record.sucursalId);

  const tx = db.transaction(['offline-sales', 'pos-snapshots'], 'readwrite');
  await tx.objectStore('offline-sales').put({
    ...record,
    partitionKey,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  });

  // Descuento visual local en el snapshot particionado para reflejar stock restante offline
  const snapStore = tx.objectStore('pos-snapshots');
  const existingSnap = await snapStore.get(partitionKey);
  if (existingSnap) {
    const nextStock = { ...existingSnap.stockByVariante };
    for (const item of record.payload.items) {
      if (item.esComodin) continue;
      const current = Number(nextStock[item.varianteId] ?? '0');
      const qty = Number(item.cantidad) || 0;
      const updated = current - qty;
      nextStock[item.varianteId] = Number(updated.toFixed(3)).toString();
    }
    await snapStore.put({
      ...existingSnap,
      stockByVariante: nextStock,
      updatedAt: new Date().toISOString(),
    });
  }

  await tx.done;
}

export async function listOfflineSales(
  empresaId: string,
  sucursalId: string,
): Promise<OfflineQueuedSale[]> {
  const db = await getDb();
  const rows = await db.getAllFromIndex(
    'offline-sales',
    'by-partition',
    buildPartitionKey(empresaId, sucursalId),
  );
  return rows.sort((a, b) =>
    a.fechaEmisionLocal.localeCompare(b.fechaEmisionLocal),
  );
}

export async function removeOfflineSale(clientUuid: string): Promise<void> {
  const db = await getDb();
  await db.delete('offline-sales', clientUuid);
}

export async function markOfflineSaleFailed(
  clientUuid: string,
  errorMessage: string,
): Promise<void> {
  const db = await getDb();
  const existing = await db.get('offline-sales', clientUuid);
  if (!existing) return;
  await db.put('offline-sales', {
    ...existing,
    status: 'FAILED',
    errorMessage,
  });
}

export async function addSyncAlerts(
  alerts: Omit<PostSyncAlertRecord, 'partitionKey'>[],
  empresaId: string,
  sucursalId: string,
): Promise<void> {
  if (alerts.length === 0) return;
  const db = await getDb();
  const partitionKey = buildPartitionKey(empresaId, sucursalId);
  const tx = db.transaction('sync-alerts', 'readwrite');
  for (const a of alerts) {
    await tx.store.put({ ...a, partitionKey });
  }
  await tx.done;
}

export async function listSyncAlerts(
  empresaId: string,
  sucursalId: string,
): Promise<PostSyncAlertRecord[]> {
  const db = await getDb();
  return db.getAllFromIndex(
    'sync-alerts',
    'by-partition',
    buildPartitionKey(empresaId, sucursalId),
  );
}

export async function clearSyncAlerts(
  empresaId: string,
  sucursalId: string,
): Promise<void> {
  const db = await getDb();
  const partitionKey = buildPartitionKey(empresaId, sucursalId);
  const existing = await db.getAllFromIndex(
    'sync-alerts',
    'by-partition',
    partitionKey,
  );
  const tx = db.transaction('sync-alerts', 'readwrite');
  for (const item of existing) {
    await tx.store.delete(item.clientUuid);
  }
  await tx.done;
}
