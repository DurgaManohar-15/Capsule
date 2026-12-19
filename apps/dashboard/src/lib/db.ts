import { normalizeEmail, type ContextCapsule } from '@contextbridge/shared';

const DB_NAME = 'contextbridge_db';
const DB_VERSION = 2;
const STORE_CAPSULES = 'capsules';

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
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function getAllCapsules(ownerEmail: string): Promise<ContextCapsule[]> {
  const normalized = normalizeEmail(ownerEmail);
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPSULES, 'readonly');
    const store = tx.objectStore(STORE_CAPSULES);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as ContextCapsule[])
        .filter((item) => item.ownerEmail && normalizeEmail(item.ownerEmail) === normalized)
        .sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read capsules'));
  });
}

export async function saveCapsule(capsule: ContextCapsule): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPSULES, 'readwrite');
    const store = tx.objectStore(STORE_CAPSULES);
    const req = store.put({
      ...capsule,
      ownerEmail: capsule.ownerEmail ? normalizeEmail(capsule.ownerEmail) : undefined,
    });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to save capsule'));
  });
}

export async function deleteCapsuleById(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPSULES, 'readwrite');
    const store = tx.objectStore(STORE_CAPSULES);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete capsule'));
  });
}

export async function clearAllCapsulesForUser(ownerEmail: string): Promise<void> {
  const normalized = normalizeEmail(ownerEmail);
  const db = await openDatabase();
  const userCapsules = await getAllCapsules(normalized);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CAPSULES, 'readwrite');
    const store = tx.objectStore(STORE_CAPSULES);
    for (const c of userCapsules) {
      store.delete(c.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear user capsules'));
  });
}
