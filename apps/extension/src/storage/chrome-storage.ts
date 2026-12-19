import { normalizeEmail, type ContextCapsule } from '@contextbridge/shared';
import { getCapsulesFromIndexedDb, saveCapsuleToIndexedDb } from './indexeddb';

const STORAGE_KEY_CAPSULES = 'contextbridge_capsules';
const STORAGE_KEY_GEMINI_KEY = 'contextbridge_gemini_api_key';
const STORAGE_KEY_SESSION_GMAIL = 'contextbridge_session_gmail';

function isExtensionContextValid(): boolean {
  try {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id) && Boolean(chrome.storage?.local);
  } catch {
    return false;
  }
}

export async function getActiveGmail(): Promise<string | null> {
  if (!isExtensionContextValid()) return null;
  try {
    const sessionArea = chrome.storage?.session ?? chrome.storage?.local;
    const result = await sessionArea.get(STORAGE_KEY_SESSION_GMAIL);
    const val = result[STORAGE_KEY_SESSION_GMAIL];
    return typeof val === 'string' && val.trim() ? normalizeEmail(val) : null;
  } catch {
    return null;
  }
}

export async function setActiveGmail(email: string | null): Promise<void> {
  if (!isExtensionContextValid()) return;
  try {
    const sessionArea = chrome.storage?.session ?? chrome.storage?.local;
    if (email) {
      await sessionArea.set({ [STORAGE_KEY_SESSION_GMAIL]: normalizeEmail(email) });
    } else {
      await sessionArea.remove(STORAGE_KEY_SESSION_GMAIL);
    }
  } catch {
    // Ignore if context invalidated
  }
}

export async function getStoredCapsules(ownerEmail?: string | null): Promise<ContextCapsule[]> {
  let all: ContextCapsule[] = [];
  if (isExtensionContextValid()) {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY_CAPSULES);
      const raw = result[STORAGE_KEY_CAPSULES];
      if (Array.isArray(raw) && raw.length > 0) {
        all = raw as ContextCapsule[];
      }
    } catch {
      // Fall back to IndexedDB if extension context was invalidated after reload
    }
  }
  if (all.length === 0) {
    all = await getCapsulesFromIndexedDb();
  }
  if (ownerEmail) {
    const target = normalizeEmail(ownerEmail);
    return all.filter(
      (c) => !c.ownerEmail || normalizeEmail(c.ownerEmail) === target,
    );
  }
  return all;
}

export async function saveStoredCapsule(capsule: ContextCapsule): Promise<ContextCapsule[]> {
  const activeEmail = capsule.ownerEmail ?? (await getActiveGmail()) ?? undefined;
  const scopedCapsule: ContextCapsule = {
    ...capsule,
    ownerEmail: activeEmail ? normalizeEmail(activeEmail) : undefined,
  };

  await saveCapsuleToIndexedDb(scopedCapsule);

  const existing = await getStoredCapsules();
  const filtered = existing.filter((item) => item.id !== scopedCapsule.id);
  const next = [scopedCapsule, ...filtered].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  if (isExtensionContextValid()) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY_CAPSULES]: next });
    } catch {
      // Ignore if tab hasn't been refreshed after extension reload
    }
  }

  return activeEmail
    ? next.filter((c) => !c.ownerEmail || normalizeEmail(c.ownerEmail) === normalizeEmail(activeEmail))
    : next;
}

export async function deleteStoredCapsule(
  id: string,
  ownerEmail?: string | null,
): Promise<ContextCapsule[]> {
  const existing = await getStoredCapsules();
  const next = existing.filter((item) => item.id !== id);
  if (isExtensionContextValid()) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY_CAPSULES]: next });
    } catch {
      // Ignore
    }
  }
  return getStoredCapsules(ownerEmail);
}

export async function clearStoredCapsules(ownerEmail?: string | null): Promise<ContextCapsule[]> {
  const existing = await getStoredCapsules();
  const next = ownerEmail
    ? existing.filter(
      (c) => c.ownerEmail && normalizeEmail(c.ownerEmail) !== normalizeEmail(ownerEmail),
    )
    : [];
  if (isExtensionContextValid()) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY_CAPSULES]: next });
    } catch {
      // Ignore
    }
  }
  return [];
}

export async function getGeminiApiKey(): Promise<string> {
  const envKey =
    typeof import.meta !== 'undefined' &&
      typeof import.meta.env?.VITE_GEMINI_API_KEY === 'string'
      ? import.meta.env.VITE_GEMINI_API_KEY.trim()
      : '';

  if (!isExtensionContextValid()) return envKey;
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY_GEMINI_KEY);
    const val = result[STORAGE_KEY_GEMINI_KEY];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
    return envKey;
  } catch {
    return envKey;
  }
}

export async function setGeminiApiKey(apiKey: string): Promise<void> {
  if (!isExtensionContextValid()) return;
  try {
    await chrome.storage.local.set({ [STORAGE_KEY_GEMINI_KEY]: apiKey.trim() });
  } catch {
    // Ignore if context invalidated
  }
}
