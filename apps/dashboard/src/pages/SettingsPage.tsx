import { useState } from 'react';
import { Cloud, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { syncCapsulesWithBackend } from '@/lib/sync';
import { useCapsuleStore } from '@/store/useCapsuleStore';

export function SettingsPage() {
  const theme = useCapsuleStore((s) => s.theme);
  const toggleTheme = useCapsuleStore((s) => s.toggleTheme);
  const capsules = useCapsuleStore((s) => s.capsules);
  const supabaseAccessToken = useCapsuleStore((s) => s.supabaseAccessToken);
  const upsertCapsule = useCapsuleStore((s) => s.upsertCapsule);
  const clearLocalData = useCapsuleStore((s) => s.clearLocalData);
  const [confirmClear, setConfirmClear] = useState(false);

  const [apiUrl, setApiUrl] = useState('http://localhost:8000');
  const [accessToken, setAccessToken] = useState(supabaseAccessToken ?? '');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleClear = async () => {
    await clearLocalData();
    setConfirmClear(false);
  };

  const handleSync = async () => {
    if (!accessToken.trim()) {
      setSyncMessage({
        type: 'error',
        text: 'Enter a Supabase JWT access token to sync.',
      });
      return;
    }

    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const result = await syncCapsulesWithBackend(
        apiUrl.trim(),
        accessToken.trim(),
        capsules,
      );
      for (const remoteCapsule of result.capsules) {
        await upsertCapsule(remoteCapsule);
      }
      setSyncMessage({
        type: 'success',
        text: `Synced ${result.syncedCount} local capsules. Total in cloud: ${result.capsules.length}.`,
      });
    } catch (err) {
      setSyncMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to reach synchronization server.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="text-xs text-muted-foreground">
          Configure appearance, local-first storage, and privacy controls.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>
            Switch between light and dark interface themes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Color Theme</p>
            <p className="text-xs text-muted-foreground">
              Currently using {theme === 'light' ? 'Light' : 'Dark'} mode.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={toggleTheme}>
            Switch to {theme === 'light' ? 'Dark' : 'Light'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-primary" />
            Optional Cloud Sync (FastAPI + Supabase)
          </CardTitle>
          <CardDescription>
            Local IndexedDB always works offline. Connect an authenticated FastAPI + Supabase backend to sync capsules across devices.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Backend API URL
            </label>
            <Input
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="http://localhost:8000"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Supabase Access Token (JWT)
            </label>
            <Input
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="Paste your Supabase session access token"
            />
          </div>
          {syncMessage && (
            <p
              className={
                syncMessage.type === 'error'
                  ? 'text-xs text-destructive'
                  : 'text-xs text-success'
              }
            >
              {syncMessage.text}
            </p>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleSync}
            disabled={isSyncing}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {isSyncing ? 'Syncing...' : 'Sync Now'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-success" />
            Privacy & Local Storage
          </CardTitle>
          <CardDescription>
            ContextBridge never collects conversations silently or shares data without your explicit action.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Stored local capsules</span>
            <span className="font-medium text-foreground">{capsules.length}</span>
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">Clear Local Capsules</p>
              <p className="text-xs text-muted-foreground">
                Permanently remove all capsules stored in this browser&apos;s IndexedDB.
              </p>
            </div>
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleClear}
                >
                  Confirm Delete
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmClear(true)}
                disabled={capsules.length === 0}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Data
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
