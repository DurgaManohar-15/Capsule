import { useState } from 'react';
import { Cloud, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { validateCapsuleImport, type ContextCapsule } from '@contextbridge/shared';
import { deleteFromBackend, syncCapsulesWithBackend } from '@/lib/sync';
import { useCapsuleStore } from '@/store/useCapsuleStore';

export function SettingsPage() {
  const theme = useCapsuleStore((s) => s.theme);
  const toggleTheme = useCapsuleStore((s) => s.toggleTheme);
  const capsules = useCapsuleStore((s) => s.capsules);
  const supabaseAccessToken = useCapsuleStore((s) => s.supabaseAccessToken);
  const mergeCapsules = useCapsuleStore((s) => s.mergeCapsules);
  const clearLocalData = useCapsuleStore((s) => s.clearLocalData);
  const [confirmClear, setConfirmClear] = useState(false);

  const [apiUrl, setApiUrl] = useState('http://localhost:8000');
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
    if (!supabaseAccessToken) {
      setSyncMessage({ type: 'error', text: 'Sign in with Google to sync.' });
      return;
    }

    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const url = apiUrl.trim();
      const result = await syncCapsulesWithBackend(url, supabaseAccessToken, capsules);
      const remote = result.capsules
        // A copy with missing messages must never replace a full one.
        .filter((c) => c.messages.length >= c.messageCount)
        .map((c) => validateCapsuleImport(c).capsule)
        .filter((c): c is ContextCapsule => Boolean(c));
      const plan = await mergeCapsules(remote);
      for (const id of plan.deleteRemote) await deleteFromBackend(url, supabaseAccessToken, id);

      const skipped = result.skipped ?? [];
      const inCloud = result.capsules.length - plan.deleteRemote.length;
      setSyncMessage({
        type: skipped.length > 0 ? 'error' : 'success',
        text:
          `Synced. ${inCloud} ${inCloud === 1 ? 'capsule is' : 'capsules are'} in the cloud, ${plan.save.length} updated on this computer.` +
          (skipped.length > 0 ? ` ${skipped.length} not uploaded: ${skipped[0].reason}` : ''),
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
            Capsules you sync are kept in your own Supabase database after the browser closes. Leave this unused if you want everything erased.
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
            Privacy
          </CardTitle>
          <CardDescription>
            ContextBridge never collects conversations silently or shares data without your explicit action.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Capsules in this session</span>
            <span className="font-medium text-foreground">{capsules.length}</span>
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-foreground">Delete everything now</p>
              <p className="text-xs text-muted-foreground">
                Deletes all your capsules from the dashboard and the extension. This also happens by itself
                when you close the browser. Cloud copies are deleted at the next sync.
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
