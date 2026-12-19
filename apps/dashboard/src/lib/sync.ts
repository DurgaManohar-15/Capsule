import type { ContextCapsule } from '@contextbridge/shared';

export interface SyncResult {
  syncedCount: number;
  capsules: ContextCapsule[];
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
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Cloud sync failed (${response.status})${detail ? `: ${detail}` : '.'}`,
    );
  }

  return (await response.json()) as SyncResult;
}
