import type { ContextCapsule } from '@contextbridge/shared';

/** Messages to the ContextBridge extension. They are ignored when it is not installed. */
function post(message: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  window.postMessage(message, window.location.origin);
}

export const extensionBridge = {
  /** Asks the extension to report itself again, in case it started before this page listened. */
  hello: () => post({ type: 'CONTEXTBRIDGE_DASHBOARD_HELLO' }),
  /** Without an email, the extension sends the capsules of whichever profile it is using. */
  announce: (email: string | null) =>
    post({ type: 'CONTEXTBRIDGE_DASHBOARD_READY', email, local: email === null }),
  signedOut: (local: boolean) => post({ type: 'CONTEXTBRIDGE_DASHBOARD_SIGNED_OUT', local }),
  upsert: (capsule: ContextCapsule) => post({ type: 'CONTEXTBRIDGE_DASHBOARD_UPSERT', capsule }),
  remove: (ids: string[]) => post({ type: 'CONTEXTBRIDGE_DASHBOARD_DELETE', ids }),
};
