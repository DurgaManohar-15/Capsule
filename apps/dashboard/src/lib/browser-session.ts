import { eraseCapsules } from '@/lib/db';

/**
 * Capsules must not outlive the browser session. Two independent signs show that the browser
 * was closed: a cookie that browsers drop on exit, and the session number the extension
 * renews at every browser start (it also works when the browser restores its old tabs).
 */
const COOKIE = 'contextbridge_session';
const USED_BEFORE_KEY = 'contextbridge_used_before';
const EXTENSION_SESSION_KEY = 'contextbridge_browser_session';

let startCheck: Promise<void> | null = null;

/** Erases capsules left from an earlier browser session. Runs once per page load. */
export function eraseIfBrowserWasClosed(): Promise<void> {
  startCheck ??= (async () => {
    if (document.cookie.split('; ').some((c) => c.startsWith(`${COOKIE}=`))) return;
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
