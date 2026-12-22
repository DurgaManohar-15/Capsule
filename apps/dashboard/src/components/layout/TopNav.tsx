import { useRef, useState } from 'react';
import { LogIn, LogOut, Moon, Search, Settings, Sun, Upload, User } from 'lucide-react';
import { validateCapsuleImport } from '@contextbridge/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LOCAL_PROFILE, useCapsuleStore } from '@/store/useCapsuleStore';

export function TopNav() {
  const currentUserEmail = useCapsuleStore((s) => s.currentUserEmail);
  const isGoogle = useCapsuleStore((s) => Boolean(s.supabaseAccessToken));
  const isGuest = currentUserEmail === LOCAL_PROFILE;
  const profileName = isGuest ? 'Not signed in' : (currentUserEmail ?? '');
  const requestLogin = useCapsuleStore((s) => s.requestLogin);
  const logout = useCapsuleStore((s) => s.logout);
  const searchQuery = useCapsuleStore((s) => s.searchQuery);
  const setSearchQuery = useCapsuleStore((s) => s.setSearchQuery);
  const theme = useCapsuleStore((s) => s.theme);
  const toggleTheme = useCapsuleStore((s) => s.toggleTheme);
  const setActiveNav = useCapsuleStore((s) => s.setActiveNav);
  const upsertCapsule = useCapsuleStore((s) => s.upsertCapsule);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const result = validateCapsuleImport(parsed);

      if (!result.valid || !result.capsule) {
        setImportFeedback({
          type: 'error',
          message: result.errors[0] ?? 'Invalid capsule JSON format.',
        });
        return;
      }

      const existing = useCapsuleStore.getState().capsules.find((c) => c.id === result.capsule?.id);
      if (existing && Date.parse(existing.updatedAt) > Date.parse(result.capsule.updatedAt)) {
        setImportFeedback({
          type: 'error',
          message: `"${existing.title}" is already here with newer changes. Nothing was replaced.`,
        });
        return;
      }
      // An import is a deliberate action, so it also restores a capsule deleted earlier.
      await upsertCapsule(
        existing ? result.capsule : { ...result.capsule, updatedAt: new Date().toISOString() },
      );
      setImportFeedback({
        type: 'success',
        message: `Imported "${result.capsule.title}".`,
      });
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message:
          err instanceof SyntaxError
            ? 'This file is not valid JSON.'
            : 'The capsule could not be saved in this browser.',
      });
    }
  };

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6">
      <div className="relative w-full max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search everything you saved"
          className="h-10 rounded-full bg-background pl-9"
          aria-label="Search capsules"
        />
      </div>

      <div className="flex items-center gap-2">
        {importFeedback && (
          <span
            className={
              importFeedback.type === 'error'
                ? 'text-xs text-destructive'
                : 'text-xs text-success'
            }
          >
            {importFeedback.message}
          </span>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportFile}
          className="hidden"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5" />
          Import
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        >
          {theme === 'light' ? (
            <Moon className="h-4 w-4 text-muted-foreground" />
          ) : (
            <Sun className="h-4 w-4 text-muted-foreground" />
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={() => setActiveNav('settings')}
          aria-label="Open settings"
        >
          <Settings className="h-4 w-4 text-muted-foreground" />
        </Button>

        <div
          className="hidden items-center gap-1.5 text-[13px] text-muted-foreground xl:flex"
          title={profileName}
        >
          <User className="h-4 w-4" />
          <span className="max-w-[200px] truncate">{profileName}</span>
        </div>

        {!isGoogle && (
          <Button
            variant="ghost"
            size="sm"
            onClick={requestLogin}
            title="Sign in with Google for cloud sync"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            <LogIn className="h-4 w-4" />
            {isGuest ? 'Sign in' : 'Connect Google'}
          </Button>
        )}
        {!isGuest && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void logout()}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        )}
      </div>
    </header>
  );
}
