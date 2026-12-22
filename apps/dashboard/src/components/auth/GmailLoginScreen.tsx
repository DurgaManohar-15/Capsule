import { AlertTriangle, Lock, Pill } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useCapsuleStore } from '@/store/useCapsuleStore';

export function GmailLoginScreen() {
  const loginWithGoogle = useCapsuleStore((s) => s.loginWithGoogle);
  const continueWithoutAccount = useCapsuleStore((s) => s.continueWithoutAccount);
  const extensionProfile = useCapsuleStore((s) => s.extensionProfile);
  const authError = useCapsuleStore((s) => s.authError);
  const isAuthLoading = useCapsuleStore((s) => s.isAuthLoading);

  return (
    <div className="flex min-h-screen items-center justify-center bg-rail px-4 text-foreground">
      <Card className="w-full max-w-md rounded-2xl">
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <Pill className="h-7 w-7 text-spark" aria-hidden="true" />
            <div className="space-y-1">
              <CardTitle className="text-xl font-bold">ContextBridge</CardTitle>
              <CardDescription>Move a chat from one AI to another</CardDescription>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Sign in once and you stay signed in until you sign out.
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          {!isSupabaseConfigured && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div>
                <p className="font-medium">Google OAuth Configuration Required</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{' '}
                  <code>apps/dashboard/.env.local</code> and enable the Google provider in Supabase Authentication.
                </p>
              </div>
            </div>
          )}

          {authError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {authError}
            </div>
          )}

          <Button
            type="button"
            className="h-11 w-full text-sm font-semibold"
            onClick={() => void continueWithoutAccount()}
          >
            {extensionProfile ? `Continue as ${extensionProfile}` : 'Continue without signing in'}
          </Button>

          <Button
            type="button"
            variant="outline"
            className="flex w-full items-center justify-center gap-2.5 py-5 text-sm font-medium"
            onClick={() => void loginWithGoogle()}
            disabled={!isSupabaseConfigured || isAuthLoading}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {isAuthLoading ? 'Checking Google session...' : 'Sign in with Google'}
          </Button>

          <div className="flex items-start gap-2 rounded-md border border-border bg-background p-3 text-[13px] leading-relaxed text-muted-foreground">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span>
              Signed in, your capsules stay on this computer until you delete them. Without signing in, closing the browser erases them.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
