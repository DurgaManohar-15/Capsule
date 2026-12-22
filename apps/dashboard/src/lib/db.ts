import { normalizeEmail, type ContextCapsule } from '@contextbridge/shared';
import type { Tombstone } from './merge';

const DB_NAME = 'contextbridge_db';
const DB_VERSION = 3;
const STORE_CAPSULES = 'capsules';
/** Ids of deleted capsules, so another copy cannot bring them back. */
const STORE_TOMBSTONES = 'tombstones';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CAPSULES)) {
        const store = db.createObjectStore(STORE_CAPSULES, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('sourcePlatform', 'sourcePlatform', { unique: false });
        store.createIndex('ownerEmail', 'ownerEmail', { unique: false });
      } else {
        const store = request.transaction?.objectStore(STORE_CAPSULES);
        if (store && !store.indexNames.contains('ownerEmail')) {
          store.createIndex('ownerEmail', 'ownerEmail', { unique: false });
        }
      }
      if (!db.objectStoreNames.contains(STORE_TOMBSTONES)) {
        db.createObjectStore(STORE_TOMBSTONES, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      // Lets another tab with a newer version upgrade the database.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onblocked = () =>
      reject(new Error('Close other ContextBridge dashboard tabs, then reload this page.'));
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

/** Runs `work` in one transaction and resolves once it is safely committed. */
async function transact<T>(
  mode: IDBTransactionMode,
  work: (capsules: IDBObjectStore, tombstones: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_CAPSULES, STORE_TOMBSTONES], mode);
      const request = work(tx.objectStore(STORE_CAPSULES), tx.objectStore(STORE_TOMBSTONES));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error('The local database request failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('The local database request was cancelled.'));
    });
  } finally {
    db.close();
  }
}

export async function getAllCapsules(ownerEmail: string): Promise<ContextCapsule[]> {
  const items = await transact<ContextCapsule[]>('readonly', (capsules) =>
    capsules.index('ownerEmail').getAll(normalizeEmail(ownerEmail)),
  );
  return (items ?? []).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** Saves capsules and clears any earlier deletion record for them. */
export async function saveCapsules(capsules: readonly ContextCapsule[]): Promise<void> {
  if (capsules.length === 0) return;
  await transact('readwrite', (store, tombstones) => {
    for (const capsule of capsules) {
      store.put({
        ...capsule,
        ownerEmail: capsule.ownerEmail ? normalizeEmail(capsule.ownerEmail) : undefined,
      });
      tombstones.delete(capsule.id);
    }
  });
}

export async function deleteCapsules(ids: readonly string[], ownerEmail: string): Promise<void> {
  const deletedAt = new Date().toISOString();
  await transact('readwrite', (store, tombstones) => {
    for (const id of ids) {
      store.delete(id);
      tombstones.put({ id, deletedAt, ownerEmail: normalizeEmail(ownerEmail) } satisfies Tombstone);
    }
  });
}

/** Erases one owner's capsules without recording deletions. */
export async function eraseCapsules(ownerEmail: string): Promise<void> {
  const ids = (await getAllCapsules(ownerEmail)).map((c) => c.id);
  if (ids.length === 0) return;
  await transact('readwrite', (store) => {
    for (const id of ids) store.delete(id);
  });
}

/** Gives capsules saved before signing in to the profile that signed in. */
export async function adoptCapsules(from: string, to: string): Promise<void> {
  await saveCapsules((await getAllCapsules(from)).map((c) => ({ ...c, ownerEmail: to })));
}

export async function getTombstones(ownerEmail: string): Promise<Tombstone[]> {
  const owner = normalizeEmail(ownerEmail);
  const items = await transact<Tombstone[]>('readonly', (_, tombstones) => tombstones.getAll());
  return (items ?? []).filter((t) => t.ownerEmail === owner);
}
