import { normalizeEmail, validateCapsuleImport } from '@contextbridge/shared';
import {
  deleteStoredCapsule,
  getActiveGmail,
  getBrowserSessionId,
  getDeletedCapsules,
  getStoredCapsules,
  onCapsulesChanged,
  saveIfNewer,
  setActiveGmail,
} from '../storage/chrome-storage';

export const DASHBOARD_ORIGIN = 'http://localhost:5173';

/**
 * Two-way link with the dashboard page. The dashboard says who is signed in, receives that
 * profile's capsules, and sends back its edits and deletions.
 */
export function initDashboardBridge(): void {
  /** null until the dashboard is open; `local` when it is used without an account. */
  let mode: 'account' | 'local' | null = null;
  let accountEmail: string | null = null;
  const owner = () => (mode === 'account' ? Promise.resolve(accountEmail) : getActiveGmail());

  const post = (message: Record<string, unknown>) =>
    window.postMessage(message, window.location.origin);

  const pushCapsules = async () => {
    if (!mode) return;
    const email = await owner();
    const [capsules, deleted, browserSession] = await Promise.all([
      getStoredCapsules(email),
      getDeletedCapsules(),
      getBrowserSessionId(),
    ]);
    post({ type: 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC', capsules, deleted, browserSession });
  };

  /** Lets the dashboard skip its sign-in screen when a profile is already chosen here. */
  const announceReady = async () =>
    post({ type: 'CONTEXTBRIDGE_EXT_READY', profile: await getActiveGmail() });

  const handle = async (data: Record<string, unknown>) => {
    switch (data.type) {
      case 'CONTEXTBRIDGE_DASHBOARD_HELLO':
        await announceReady();
        return;
      case 'CONTEXTBRIDGE_DASHBOARD_READY':
        if (data.local === true) {
          mode = 'local';
        } else {
          if (typeof data.email !== 'string' || !data.email) return;
          mode = 'account';
          accountEmail = normalizeEmail(data.email);
          await setActiveGmail(accountEmail);
        }
        await pushCapsules();
        return;
      case 'CONTEXTBRIDGE_DASHBOARD_SIGNED_OUT':
        mode = null;
        // Without an account the dashboard never chose the profile, so it must not reset it.
        if (data.local !== true) await setActiveGmail(null);
        return;
      case 'CONTEXTBRIDGE_DASHBOARD_UPSERT': {
        const capsule = validateCapsuleImport(data.capsule).capsule;
        if (mode && capsule) {
          await saveIfNewer({ ...capsule, ownerEmail: (await owner()) ?? undefined });
        }
        return;
      }
      case 'CONTEXTBRIDGE_DASHBOARD_DELETE': {
        if (!mode || !Array.isArray(data.ids)) return;
        const email = await owner();
        const own = new Set((await getStoredCapsules(email)).map((c) => c.id));
        for (const id of data.ids) if (own.has(id)) await deleteStoredCapsule(id, email);
      }
    }
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (event.data && typeof event.data === 'object') {
      handle(event.data as Record<string, unknown>).catch((err: unknown) =>
        console.warn('ContextBridge: dashboard sync failed.', err instanceof Error ? err.message : ''),
      );
    }
  });
  onCapsulesChanged(() => void pushCapsules());

  // No capsules are sent until the dashboard answers.
  void announceReady();
}
