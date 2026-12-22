/**
 * Older versions kept a hidden second copy of every capsule in IndexedDB on the AI website.
 * It brought deleted capsules back and the website could read it, so it is removed.
 */
const LEGACY_DB_NAME = 'contextbridge_ext_db';

export function deleteLegacyDatabase(): void {
  try {
    indexedDB.deleteDatabase(LEGACY_DB_NAME);
  } catch {
    // Some pages block IndexedDB. Then there is no old copy either.
  }
}
