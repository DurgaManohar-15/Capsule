import { normalizeEmail, validateCapsuleImport, type ContextCapsule } from '@contextbridge/shared';
import { moveLegacyCapsules } from './indexeddb';

/** One key per capsule, so two tabs saving at once cannot overwrite each other. */
const CAPSULE_KEY_PREFIX = 'contextbridge_capsule:';
/** Single array used before capsules had their own keys. */
const LEGACY_CAPSULES_KEY = 'contextbridge_capsules';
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

/** The profile used to label and filter capsules on this computer. Not an authentication. */
export async function getActiveGmail(): Promise<string | null> {
  if (!isExtensionContextValid()) return null;
  try {
    const area = chrome.storage.session ?? chrome.storage.local;
    const value = (await area.get(SESSION_GMAIL_KEY))[SESSION_GMAIL_KEY];
    return typeof value === 'string' && value.trim() ? normalizeEmail(value) : null;
  } catch {
    return null;
  }
}

export async function setActiveGmail(email: string | null): Promise<void> {
  requireContext();
  const area = chrome.storage.session ?? chrome.storage.local;
  if (email) await area.set({ [SESSION_GMAIL_KEY]: normalizeEmail(email) });
  else await area.remove(SESSION_GMAIL_KEY);
}

async function readAllCapsules(): Promise<ContextCapsule[]> {
  if (!isExtensionContextValid()) return [];
  const stored = await chrome.storage.local.get(null);
  const legacy = stored[LEGACY_CAPSULES_KEY];
  if (Array.isArray(legacy)) {
    const moved: Record<string, ContextCapsule> = {};
    for (const capsule of legacy as ContextCapsule[]) {
      if (capsule?.id && !stored[keyOf(capsule.id)]) moved[keyOf(capsule.id)] = capsule;
    }
    await chrome.storage.local.set(moved);
    await chrome.storage.local.remove(LEGACY_CAPSULES_KEY);
    Object.assign(stored, moved);
  }
  return Object.entries(stored)
    .filter(([key]) => key.startsWith(CAPSULE_KEY_PREFIX))
    .map(([, value]) => value as ContextCapsule)
    .sort(byNewest);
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
    throw new Error(
      `The capsule could not be saved${err instanceof Error ? `: ${err.message}` : '.'}`,
    );
  }
  return getStoredCapsules(owner);
}

/** Saves an incoming copy only if it is newer than the stored one. */
export async function saveIfNewer(capsule: ContextCapsule): Promise<boolean> {
  requireContext();
  const key = keyOf(capsule.id);
  const existing = (await chrome.storage.local.get(key))[key] as ContextCapsule | undefined;
  if (existing && Date.parse(existing.updatedAt) >= Date.parse(capsule.updatedAt)) return false;
  await chrome.storage.local.set({ [key]: capsule });
  return true;
}

export async function deleteStoredCapsule(
  id: string,
  ownerEmail?: string | null,
): Promise<ContextCapsule[]> {
  requireContext();
  await readAllCapsules(); // Moves the legacy array first, so the capsule cannot come back.
  await chrome.storage.local.remove(keyOf(id));
  return getStoredCapsules(ownerEmail);
}

/** Deletes exactly the capsules this profile can see. */
export async function clearStoredCapsules(ownerEmail?: string | null): Promise<ContextCapsule[]> {
  requireContext();
  const visible = await getStoredCapsules(ownerEmail);
  await chrome.storage.local.remove(visible.map((c) => keyOf(c.id)));
  return [];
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

/** Moves capsules out of the database that older versions left on the website's origin. */
export async function recoverLegacyCapsules(): Promise<void> {
  if (!isExtensionContextValid()) return;
  const known = new Set((await readAllCapsules()).map((c) => c.id));
  await moveLegacyCapsules(async (raw) => {
    const capsule = validateCapsuleImport(raw).capsule;
    if (capsule && !known.has(capsule.id)) {
      await chrome.storage.local.set({ [keyOf(capsule.id)]: capsule });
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
