import type { ContextCapsule } from '@contextbridge/shared';

const DB_NAME = 'contextbridge_ext_db';
const DB_VERSION = 1;
const STORE_CAPSULES = 'capsules';

function openExtensionDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CAPSULES)) {
        const store = db.createObjectStore(STORE_CAPSULES, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open extension IndexedDB'));
  });
}

export async function saveCapsuleToIndexedDb(capsule: ContextCapsule): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openExtensionDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPSULES, 'readwrite');
    const store = tx.objectStore(STORE_CAPSULES);
    const req = store.put(capsule);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to save capsule to IndexedDB'));
  });
}

export async function getCapsulesFromIndexedDb(): Promise<ContextCapsule[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openExtensionDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPSULES, 'readonly');
    const store = tx.objectStore(STORE_CAPSULES);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as ContextCapsule[]).sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read capsules from IndexedDB'));
  });
}
