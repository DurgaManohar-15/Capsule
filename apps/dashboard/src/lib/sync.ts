import type { ContextCapsule } from '@contextbridge/shared';

export interface SyncResult {
  syncedCount: number;
  capsules: ContextCapsule[];
  /** Capsules the server did not store, with the reason. */
  skipped?: { id: string; reason: string }[];
}

export async function checkBackendHealth(
  apiUrl: string,
): Promise<{ status: string; supabaseConfigured: boolean }> {
  const base = apiUrl.replace(/\/+$/, '');
  const response = await fetch(`${base}/health`);
  if (!response.ok) {
    throw new Error(`Backend health check failed (${response.status}).`);
  }
  return (await response.json()) as { status: string; supabaseConfigured: boolean };
}

export async function syncCapsulesWithBackend(
  apiUrl: string,
  accessToken: string,
  capsules: ContextCapsule[],
): Promise<SyncResult> {
  const base = apiUrl.replace(/\/+$/, '');
  const response = await fetch(`${base}/api/capsules/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ capsules }),
  });

  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? 'Your session has expired. Sign in again to sync.'
        : `Cloud sync failed (${response.status}).`,
    );
  }

  return (await response.json()) as SyncResult;
}

export async function deleteFromBackend(
  apiUrl: string,
  accessToken: string,
  id: string,
): Promise<void> {
  const response = await fetch(
    `${apiUrl.replace(/\/+$/, '')}/api/capsules/${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!response.ok && response.status !== 404) {
    throw new Error(`A deleted capsule could not be removed from the cloud (${response.status}).`);
  }
}
