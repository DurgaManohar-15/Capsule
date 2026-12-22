/**
 * Older versions kept a second copy of every capsule in IndexedDB. In a content script that
 * database belongs to the AI website, which could read it. Capsules now live only in the
 * extension's private storage; this module moves leftovers out and deletes the old database.
 */
const LEGACY_DB_NAME = 'contextbridge_ext_db';
const STORE_CAPSULES = 'capsules';

async function legacyDbExists(): Promise<boolean> {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return false;
  return (await indexedDB.databases()).some((db) => db.name === LEGACY_DB_NAME);
}

function readAll(): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(LEGACY_DB_NAME);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORE_CAPSULES)) {
        db.close();
        resolve([]);
        return;
      }
      const request = db.transaction(STORE_CAPSULES, 'readonly').objectStore(STORE_CAPSULES).getAll();
      request.onsuccess = () => {
        db.close();
        resolve(request.result);
      };
      request.onerror = () => {
        db.close();
        reject(request.error);
      };
    };
  });
}

/** Hands every old capsule to `save`. The old database is deleted only if all saves succeed. */
export async function moveLegacyCapsules(save: (raw: unknown) => Promise<void>): Promise<void> {
  if (!(await legacyDbExists())) return;
  for (const raw of await readAll()) await save(raw);
  indexedDB.deleteDatabase(LEGACY_DB_NAME);
}
