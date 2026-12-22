import { eraseCapsules } from '@/lib/db';

/**
 * Capsules must not outlive the browser session. Two independent signs show that the browser
 * was closed: a cookie that browsers drop on exit, and the session number the extension
 * renews at every browser start (it also works when the browser restores its old tabs).
 */
export const AUTH_STORAGE_KEY = 'contextbridge_auth';
export const LOCAL_MODE_KEY = 'contextbridge_local_mode';
const COOKIE = 'contextbridge_session';
const USED_BEFORE_KEY = 'contextbridge_used_before';
const EXTENSION_SESSION_KEY = 'contextbridge_browser_session';

function forgetLogin(): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(AUTH_STORAGE_KEY) || key === LOCAL_MODE_KEY) localStorage.removeItem(key);
  }
}

let startCheck: Promise<void> | null = null;

/**
 * Erases the login and capsules left from an earlier browser session. Runs once per page load.
 * The login is removed before the first await, so call this before reading it.
 */
export function eraseIfBrowserWasClosed(): Promise<void> {
  startCheck ??= (async () => {
    if (document.cookie.split('; ').some((c) => c.startsWith(`${COOKIE}=`))) return;
    forgetLogin();
    if (localStorage.getItem(USED_BEFORE_KEY)) {
      await eraseCapsules();
      localStorage.removeItem(EXTENSION_SESSION_KEY);
    }
    localStorage.setItem(USED_BEFORE_KEY, '1');
    document.cookie = `${COOKIE}=1; path=/; SameSite=Strict`;
  })();
  return startCheck;
}

/** Returns true if the extension reports a new browser session and capsules were erased. */
export async function eraseIfExtensionRestarted(sessionId: unknown): Promise<boolean> {
  if (typeof sessionId !== 'string') return false;
  const previous = localStorage.getItem(EXTENSION_SESSION_KEY);
  if (previous === sessionId) return false;
  if (previous) await eraseCapsules();
  localStorage.setItem(EXTENSION_SESSION_KEY, sessionId);
  return previous !== null;
}
