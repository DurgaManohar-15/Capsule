import { normalizeEmail, validateCapsuleImport } from '@contextbridge/shared';
import {
  deleteStoredCapsule,
  getActiveGmail,
  getBrowserSessionId,
  getDeletedCapsules,
  getStoredCapsules,
  isExtensionContextValid,
  onCapsulesChanged,
  onProfileChanged,
  saveIfNewer,
  setActiveGmail,
} from '../storage/chrome-storage';

/** The dashboard's owner name for capsules that belong to no profile. */
const NO_PROFILE = 'local@this-browser';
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
    post({ type: 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC', owner: email, capsules, deleted, browserSession });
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
        await setActiveGmail(null);
        return;
      case 'CONTEXTBRIDGE_DASHBOARD_UPSERT': {
        const capsule = validateCapsuleImport(data.capsule).capsule;
        if (!mode || !capsule) return;
        const email = await owner();
        const from = capsule.ownerEmail === NO_PROFILE ? null : (capsule.ownerEmail ?? null);
        // The profile may have been switched meanwhile; never relabel someone else's capsule.
        if (from === email) await saveIfNewer({ ...capsule, ownerEmail: email ?? undefined });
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

  const onMessage = (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (!String(event.data?.type).startsWith('CONTEXTBRIDGE_DASHBOARD_')) return;
    if (!isExtensionContextValid()) {
      // The extension was reloaded while this page was open. A page refresh connects it again.
      window.removeEventListener('message', onMessage);
      post({ type: 'CONTEXTBRIDGE_EXT_GONE' });
      return;
    }
    handle(event.data as Record<string, unknown>).catch((err: unknown) => {
      if (!isExtensionContextValid()) return;
      console.warn('ContextBridge: dashboard sync failed.', err instanceof Error ? err.message : '');
    });
  };
  window.addEventListener('message', onMessage);
  onCapsulesChanged(() => void pushCapsules());
  onProfileChanged(
    () =>
      void getActiveGmail().then((profile) => post({ type: 'CONTEXTBRIDGE_EXT_PROFILE', profile })),
  );

  // No capsules are sent until the dashboard answers.
  void announceReady();
}
