import { normalizeEmail, validateCapsuleImport } from '@contextbridge/shared';
import {
  deleteStoredCapsule,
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
  let email: string | null = null;

  const post = (message: Record<string, unknown>) =>
    window.postMessage(message, window.location.origin);

  const pushCapsules = async () => {
    if (!email) return;
    const [capsules, deleted, browserSession] = await Promise.all([
      getStoredCapsules(email),
      getDeletedCapsules(),
      getBrowserSessionId(),
    ]);
    post({ type: 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC', capsules, deleted, browserSession });
  };

  const handle = async (data: Record<string, unknown>) => {
    switch (data.type) {
      case 'CONTEXTBRIDGE_DASHBOARD_READY':
        if (typeof data.email !== 'string' || !data.email) return;
        email = normalizeEmail(data.email);
        await setActiveGmail(email);
        await pushCapsules();
        return;
      case 'CONTEXTBRIDGE_DASHBOARD_SIGNED_OUT':
        email = null;
        await setActiveGmail(null);
        return;
      case 'CONTEXTBRIDGE_DASHBOARD_UPSERT': {
        const capsule = validateCapsuleImport(data.capsule).capsule;
        if (email && capsule) await saveIfNewer({ ...capsule, ownerEmail: email });
        return;
      }
      case 'CONTEXTBRIDGE_DASHBOARD_DELETE': {
        if (!email || !Array.isArray(data.ids)) return;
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

  // Nothing is sent until the dashboard answers with the signed-in profile.
  post({ type: 'CONTEXTBRIDGE_EXT_READY' });
}
