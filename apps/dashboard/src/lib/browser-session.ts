import { eraseCapsules } from '@/lib/db';

/**
 * Capsules of a profile are kept until they are deleted. Those saved without one last for one
 * browser session. Two independent signs show that the browser was closed: a cookie that
 * browsers drop on exit, and the session number the extension renews at every browser start.
 */
/** Owner of capsules when neither an account nor an extension profile is used. */
export const LOCAL_PROFILE = 'local@this-browser';
export const AUTH_STORAGE_KEY = 'contextbridge_auth';
export const LOCAL_MODE_KEY = 'contextbridge_local_mode';
const COOKIE = 'contextbridge_session';
const USED_BEFORE_KEY = 'contextbridge_used_before';
const EXTENSION_SESSION_KEY = 'contextbridge_browser_session';

let startCheck: Promise<void> | null = null;

/**
 * Erases capsules without a profile from an earlier browser session. Runs once per page load.
 * The Google login is never touched: only the user signs out.
 */
export function eraseIfBrowserWasClosed(): Promise<void> {
  startCheck ??= (async () => {
    if (document.cookie.split('; ').some((c) => c.startsWith(`${COOKIE}=`))) return;
    localStorage.removeItem(LOCAL_MODE_KEY);
    if (localStorage.getItem(USED_BEFORE_KEY)) {
      await eraseCapsules(LOCAL_PROFILE);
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
  if (previous) await eraseCapsules(LOCAL_PROFILE);
  localStorage.setItem(EXTENSION_SESSION_KEY, sessionId);
  return previous !== null;
}
