import type { ContextCapsule } from '@contextbridge/shared';

/** Messages to the ContextBridge extension. They are ignored when it is not installed. */
function post(message: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  window.postMessage(message, window.location.origin);
}

export const extensionBridge = {
  announce: (email: string) => post({ type: 'CONTEXTBRIDGE_DASHBOARD_READY', email }),
  signedOut: () => post({ type: 'CONTEXTBRIDGE_DASHBOARD_SIGNED_OUT' }),
  upsert: (capsule: ContextCapsule) => post({ type: 'CONTEXTBRIDGE_DASHBOARD_UPSERT', capsule }),
  remove: (ids: string[]) => post({ type: 'CONTEXTBRIDGE_DASHBOARD_DELETE', ids }),
};
