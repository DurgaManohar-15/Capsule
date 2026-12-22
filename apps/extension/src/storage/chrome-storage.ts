import { normalizeEmail, type ContextCapsule } from '@contextbridge/shared';

/*
 * Capsules are kept on this computer for the profile that saved them, until they are deleted.
 * Capsules saved without a profile belong to nobody, so they are erased at the next browser start.
 */

/** One key per capsule, so two tabs saving at once cannot overwrite each other. */
const CAPSULE_KEY_PREFIX = 'contextbridge_capsule:';
/** Single array used before capsules had their own keys. */
const LEGACY_CAPSULES_KEY = 'contextbridge_capsules';
/** Remembers deletions, so an open dashboard removes its copy too. */
const DELETED_KEY_PREFIX = 'contextbridge_deleted:';
const BROWSER_SESSION_KEY = 'contextbridge_browser_session';
const GEMINI_KEY = 'contextbridge_gemini_api_key';
const PROFILE_KEY = 'contextbridge_profile';
const SESSION_START_KEY = 'contextbridge_session_start';

const keyOf = (id: string) => `${CAPSULE_KEY_PREFIX}${id}`;
const byNewest = (a: ContextCapsule, b: ContextCapsule) =>
  Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

/** False in a page that was open while the extension was reloaded or updated. */
export function isExtensionContextValid(): boolean {
  try {
    return (
      typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id) && Boolean(chrome.storage?.local)
    );
  } catch {
    return false;
  }
}

function requireContext(): void {
  if (!isExtensionContextValid()) {
    throw new Error('ContextBridge was updated. Refresh this page and try again.');
  }
}

/** The profile used to label and filter capsules on this computer. Not an authentication. */
export async function getActiveGmail(): Promise<string | null> {
  if (!isExtensionContextValid()) return null;
  try {
    const value = (await chrome.storage.local.get(PROFILE_KEY))[PROFILE_KEY];
    return typeof value === 'string' && value.trim() ? normalizeEmail(value) : null;
  } catch {
    return null;
  }
}

export async function setActiveGmail(email: string | null): Promise<void> {
  requireContext();
  const area = chrome.storage.local;
  if (!email) {
    await area.remove(PROFILE_KEY);
    return;
  }
  const owner = normalizeEmail(email);
  await area.set({ [PROFILE_KEY]: owner });
  // What was saved before choosing a profile now belongs to it, so it is kept too.
  const unowned = (await readAllCapsules()).filter((c) => !c.ownerEmail);
  if (unowned.length > 0) {
    await area.set(Object.fromEntries(unowned.map((c) => [keyOf(c.id), { ...c, ownerEmail: owner }])));
  }
}

async function readAllCapsules(): Promise<ContextCapsule[]> {
  if (!isExtensionContextValid()) return [];
  return Object.entries(await chrome.storage.local.get(null))
    .filter(([key]) => key.startsWith(CAPSULE_KEY_PREFIX))
    .map(([, value]) => value as ContextCapsule)
    .sort(byNewest);
}

/** Gives each capsule from the oldest versions, which used one array, its own key. */
export async function upgradeStorage(): Promise<void> {
  const legacy = (await chrome.storage.local.get(LEGACY_CAPSULES_KEY))[LEGACY_CAPSULES_KEY];
  if (!Array.isArray(legacy)) return;
  for (const capsule of legacy as ContextCapsule[]) if (capsule?.id) await saveIfNewer(capsule);
  await chrome.storage.local.remove(LEGACY_CAPSULES_KEY);
}

/** Marks a new browser session, and erases what was saved without a profile in the last one. */
export async function startBrowserSession(): Promise<void> {
  await chrome.storage.local.set({
    [BROWSER_SESSION_KEY]: crypto.randomUUID(),
    [SESSION_START_KEY]: new Date().toISOString(),
  });
  const unowned = (await readAllCapsules()).filter((c) => !c.ownerEmail);
  if (unowned.length > 0) await chrome.storage.local.remove(unowned.map((c) => keyOf(c.id)));
}

/** After an update from a version that did not record when the session started. */
export async function ensureSessionStart(): Promise<void> {
  const stored = await chrome.storage.local.get(SESSION_START_KEY);
  if (stored[SESSION_START_KEY]) return;
  await chrome.storage.local.set({ [SESSION_START_KEY]: new Date().toISOString() });
  if (!(await getBrowserSessionId())) {
    await chrome.storage.local.set({ [BROWSER_SESSION_KEY]: crypto.randomUUID() });
  }
}

/** Splits capsules into those saved since the browser started and earlier ones. */
export async function splitBySession(
  capsules: ContextCapsule[],
): Promise<{ current: ContextCapsule[]; previous: ContextCapsule[] }> {
  if (!isExtensionContextValid()) return { current: capsules, previous: [] };
  const start = Date.parse(
    String((await chrome.storage.local.get(SESSION_START_KEY))[SESSION_START_KEY] ?? ''),
  );
  const isPrevious = (c: ContextCapsule) => Date.parse(c.createdAt) < start;
  return {
    current: capsules.filter((c) => !isPrevious(c)),
    previous: capsules.filter(isPrevious),
  };
}

export async function getBrowserSessionId(): Promise<string | null> {
  if (!isExtensionContextValid()) return null;
  const value = (await chrome.storage.local.get(BROWSER_SESSION_KEY))[BROWSER_SESSION_KEY];
  return typeof value === 'string' ? value : null;
}

const isVisibleTo = (capsule: ContextCapsule, owner: string | null) =>
  !capsule.ownerEmail || (owner !== null && normalizeEmail(capsule.ownerEmail) === owner);

/** Capsules of this profile plus those saved without one. Other profiles' are never returned. */
export async function getStoredCapsules(ownerEmail?: string | null): Promise<ContextCapsule[]> {
  const owner = ownerEmail ? normalizeEmail(ownerEmail) : null;
  return (await readAllCapsules()).filter((c) => isVisibleTo(c, owner));
}

/** How many capsules are hidden because they belong to another profile. */
export async function countHiddenCapsules(ownerEmail?: string | null): Promise<number> {
  const owner = ownerEmail ? normalizeEmail(ownerEmail) : null;
  return (await readAllCapsules()).filter((c) => !isVisibleTo(c, owner)).length;
}

/** Saves a capsule or throws; a failed save is never reported as saved. */
export async function saveStoredCapsule(capsule: ContextCapsule): Promise<ContextCapsule[]> {
  requireContext();
  const owner = capsule.ownerEmail ?? (await getActiveGmail()) ?? undefined;
  const scoped: ContextCapsule = {
    ...capsule,
    ownerEmail: owner ? normalizeEmail(owner) : undefined,
  };
  try {
    await chrome.storage.local.set({ [keyOf(scoped.id)]: scoped });
  } catch (err) {
    const reason = err instanceof Error ? err.message : '';
    throw new Error(
      /quota/i.test(reason)
        ? 'There is no storage space left. Delete a capsule and try again.'
        : `The capsule could not be saved${reason ? `: ${reason}` : '.'}`,
    );
  }
  return getStoredCapsules(owner);
}

/** Saves an incoming copy only if it is newer than the stored one and not deleted since. */
export async function saveIfNewer(capsule: ContextCapsule): Promise<boolean> {
  requireContext();
  const area = chrome.storage.local;
  const key = keyOf(capsule.id);
  const deletedKey = `${DELETED_KEY_PREFIX}${capsule.id}`;
  const existing = (await area.get(key))[key] as ContextCapsule | undefined;
  const deletedAt = (await area.get(deletedKey))[deletedKey] as string | undefined;
  const updated = Date.parse(capsule.updatedAt);
  if (existing && Date.parse(existing.updatedAt) >= updated) return false;
  if (deletedAt && Date.parse(deletedAt) >= updated) return false;
  await area.set({ [key]: capsule });
  return true;
}

async function deleteByIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const area = chrome.storage.local;
  const now = new Date().toISOString();
  await area.set(Object.fromEntries(ids.map((id) => [`${DELETED_KEY_PREFIX}${id}`, now])));
  await area.remove(ids.map(keyOf));
}

export async function deleteStoredCapsule(
  id: string,
  ownerEmail?: string | null,
): Promise<ContextCapsule[]> {
  requireContext();
  await deleteByIds([id]);
  return getStoredCapsules(ownerEmail);
}

/** Deletes the given capsules, but only those this profile can see. */
export async function deleteStoredCapsules(
  ids: string[],
  ownerEmail?: string | null,
): Promise<ContextCapsule[]> {
  requireContext();
  const own = new Set((await getStoredCapsules(ownerEmail)).map((c) => c.id));
  await deleteByIds(ids.filter((id) => own.has(id)));
  return getStoredCapsules(ownerEmail);
}

export interface DeletedCapsule {
  id: string;
  deletedAt: string;
}

export async function getDeletedCapsules(): Promise<DeletedCapsule[]> {
  if (!isExtensionContextValid()) return [];
  return Object.entries(await chrome.storage.local.get(null))
    .filter(([key]) => key.startsWith(DELETED_KEY_PREFIX))
    .map(([key, value]) => ({ id: key.slice(DELETED_KEY_PREFIX.length), deletedAt: String(value) }));
}

/** Runs `listener` whenever any capsule is added, changed or removed. */
export function onCapsulesChanged(listener: () => void): void {
  if (!isExtensionContextValid()) return;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.keys(changes).some((k) => k.startsWith(CAPSULE_KEY_PREFIX))) {
      listener();
    }
  });
}

/** Runs `listener` whenever another profile is chosen, or none. */
export function onProfileChanged(listener: () => void): void {
  if (!isExtensionContextValid()) return;
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = area === 'local' ? changes[PROFILE_KEY] : undefined;
    if (change && change.oldValue !== change.newValue) listener();
  });
}

/** The key is only ever entered in the popup. It is never compiled into the extension. */
export async function getGeminiApiKey(): Promise<string> {
  if (!isExtensionContextValid()) return '';
  try {
    const value = (await chrome.storage.local.get(GEMINI_KEY))[GEMINI_KEY];
    return typeof value === 'string' ? value.trim() : '';
  } catch {
    return '';
  }
}

export async function setGeminiApiKey(apiKey: string): Promise<void> {
  requireContext();
  if (apiKey.trim()) await chrome.storage.local.set({ [GEMINI_KEY]: apiKey.trim() });
  else await chrome.storage.local.remove(GEMINI_KEY);
}
