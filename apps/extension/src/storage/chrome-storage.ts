import { normalizeEmail, type ContextCapsule } from '@contextbridge/shared';

/*
 * Capsules live in chrome.storage.session: in memory only, never on disk. Closing the browser
 * or shutting down the computer erases them.
 */

/** One key per capsule, so two tabs saving at once cannot overwrite each other. */
const CAPSULE_KEY_PREFIX = 'contextbridge_capsule:';
/** Single array used before capsules had their own keys. */
const LEGACY_CAPSULES_KEY = 'contextbridge_capsules';
/** Remembers deletions, so an open dashboard removes its copy too. */
const DELETED_KEY_PREFIX = 'contextbridge_deleted:';
const BROWSER_SESSION_KEY = 'contextbridge_browser_session';
const GEMINI_KEY = 'contextbridge_gemini_api_key';
const SESSION_GMAIL_KEY = 'contextbridge_session_gmail';

const keyOf = (id: string) => `${CAPSULE_KEY_PREFIX}${id}`;
const byNewest = (a: ContextCapsule, b: ContextCapsule) =>
  Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

function isExtensionContextValid(): boolean {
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

let sessionAccess: Promise<unknown> | null = null;

/**
 * Session storage opens to web page scripts only after the background worker allows it, once
 * per browser start. If a page was faster, wake the worker and wait for it.
 */
async function sessionArea(): Promise<chrome.storage.StorageArea> {
  const area = chrome.storage.session;
  sessionAccess ??= area.get(SESSION_GMAIL_KEY).catch(async () => {
    await chrome.runtime.sendMessage({ type: 'PREPARE_STORAGE' });
    await area.get(SESSION_GMAIL_KEY);
  });
  try {
    await sessionAccess;
  } catch (err) {
    sessionAccess = null;
    throw err;
  }
  return area;
}

/** The profile used to label and filter capsules on this computer. Not an authentication. */
export async function getActiveGmail(): Promise<string | null> {
  if (!isExtensionContextValid()) return null;
  try {
    const value = (await (await sessionArea()).get(SESSION_GMAIL_KEY))[SESSION_GMAIL_KEY];
    return typeof value === 'string' && value.trim() ? normalizeEmail(value) : null;
  } catch {
    return null;
  }
}

export async function setActiveGmail(email: string | null): Promise<void> {
  requireContext();
  const area = await sessionArea();
  if (email) await area.set({ [SESSION_GMAIL_KEY]: normalizeEmail(email) });
  else await area.remove(SESSION_GMAIL_KEY);
}

async function readAllCapsules(): Promise<ContextCapsule[]> {
  if (!isExtensionContextValid()) return [];
  return Object.entries(await (await sessionArea()).get(null))
    .filter(([key]) => key.startsWith(CAPSULE_KEY_PREFIX))
    .map(([, value]) => value as ContextCapsule)
    .sort(byNewest);
}

/**
 * Takes capsules that older versions stored on disk off the disk. After an update they stay
 * available until the browser closes; after a browser start they are only erased.
 */
export async function removeCapsulesFromDisk(options: { keepForSession: boolean }): Promise<void> {
  const disk = await chrome.storage.local.get(null);
  const legacy = disk[LEGACY_CAPSULES_KEY];
  const oldKeys = Object.keys(disk).filter(
    (key) => key.startsWith(CAPSULE_KEY_PREFIX) || key === LEGACY_CAPSULES_KEY,
  );
  if (oldKeys.length === 0) return;

  if (options.keepForSession) {
    const capsules = [
      ...(Array.isArray(legacy) ? (legacy as ContextCapsule[]) : []),
      ...oldKeys.filter((key) => key !== LEGACY_CAPSULES_KEY).map((key) => disk[key] as ContextCapsule),
    ].filter((c) => c?.id);
    for (const capsule of capsules.sort(byNewest)) {
      try {
        await chrome.storage.session.set({ [keyOf(capsule.id)]: capsule });
      } catch {
        break; // Session storage is full; the oldest capsules are the ones left out.
      }
    }
  }
  await chrome.storage.local.remove(oldKeys);
}

/** Marks a new browser session. The dashboard compares it to know when to erase its copy. */
export async function startBrowserSession(): Promise<void> {
  await chrome.storage.local.set({ [BROWSER_SESSION_KEY]: crypto.randomUUID() });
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
    await (await sessionArea()).set({ [keyOf(scoped.id)]: scoped });
  } catch (err) {
    const reason = err instanceof Error ? err.message : '';
    throw new Error(
      /quota/i.test(reason)
        ? 'Storage for this browser session is full. Delete a capsule and try again.'
        : `The capsule could not be saved${reason ? `: ${reason}` : '.'}`,
    );
  }
  return getStoredCapsules(owner);
}

/** Saves an incoming copy only if it is newer than the stored one and not deleted since. */
export async function saveIfNewer(capsule: ContextCapsule): Promise<boolean> {
  requireContext();
  const area = await sessionArea();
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
  const area = await sessionArea();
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

/** Deletes exactly the capsules this profile can see. */
export async function clearStoredCapsules(ownerEmail?: string | null): Promise<ContextCapsule[]> {
  requireContext();
  await deleteByIds((await getStoredCapsules(ownerEmail)).map((c) => c.id));
  return [];
}

export interface DeletedCapsule {
  id: string;
  deletedAt: string;
}

export async function getDeletedCapsules(): Promise<DeletedCapsule[]> {
  if (!isExtensionContextValid()) return [];
  return Object.entries(await (await sessionArea()).get(null))
    .filter(([key]) => key.startsWith(DELETED_KEY_PREFIX))
    .map(([key, value]) => ({ id: key.slice(DELETED_KEY_PREFIX.length), deletedAt: String(value) }));
}

/** Runs `listener` whenever any capsule is added, changed or removed. */
export function onCapsulesChanged(listener: () => void): void {
  if (!isExtensionContextValid()) return;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && Object.keys(changes).some((k) => k.startsWith(CAPSULE_KEY_PREFIX))) {
      listener();
    }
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
