import { useEffect, useState } from 'react';
import { validateCapsuleImport, type ContextCapsule } from '@contextbridge/shared';
import { GmailLoginScreen } from '@/components/auth/GmailLoginScreen';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopNav } from '@/components/layout/TopNav';
import { DashboardPage } from '@/pages/DashboardPage';
import { eraseIfBrowserWasClosed, eraseIfExtensionRestarted } from '@/lib/browser-session';
import { extensionBridge } from '@/lib/extension-bridge';
import { SettingsPage } from '@/pages/SettingsPage';
import { LOCAL_PROFILE, useCapsuleStore } from '@/store/useCapsuleStore';

/** How long to wait before showing the sign-in screen, so it does not flash up for no reason. */
const EXTENSION_WAIT_MS = 700;
const LOGIN_WAIT_MS = 4000;

/**
 * Decides between the sign-in screen and the dashboard. Someone who already has a profile in
 * the extension goes straight in; the sign-in screen is only for people with neither.
 */
function useStartScreen(): 'waiting' | 'login' | 'dashboard' {
  const currentUserEmail = useCapsuleStore((s) => s.currentUserEmail);
  const isAuthLoading = useCapsuleStore((s) => s.isAuthLoading);
  const authError = useCapsuleStore((s) => s.authError);
  const loginRequested = useCapsuleStore((s) => s.loginRequested);
  const extensionProfile = useCapsuleStore((s) => s.extensionProfile);
  const isGoogle = useCapsuleStore((s) => Boolean(s.supabaseAccessToken));
  const continueWithoutAccount = useCapsuleStore((s) => s.continueWithoutAccount);
  const [extensionChecked, setExtensionChecked] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);

  useEffect(() => {
    const onReady = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const { type, profile } = event.data ?? {};
      if (type === 'CONTEXTBRIDGE_EXT_GONE') {
        useCapsuleStore.setState({
          error: 'The ContextBridge extension was updated. Refresh this page to reconnect it.',
        });
      }
      if (type !== 'CONTEXTBRIDGE_EXT_READY' && type !== 'CONTEXTBRIDGE_EXT_PROFILE') return;
      useCapsuleStore.getState().setExtensionProfile(typeof profile === 'string' ? profile : null);
      setExtensionChecked(true);
    };
    window.addEventListener('message', onReady);
    extensionBridge.hello();
    const short = setTimeout(() => setExtensionChecked(true), EXTENSION_WAIT_MS);
    const long = setTimeout(() => setWaitedLong(true), LOGIN_WAIT_MS);
    return () => {
      window.removeEventListener('message', onReady);
      clearTimeout(short);
      clearTimeout(long);
    };
  }, []);

  const enter =
    !isGoogle &&
    !isAuthLoading &&
    !authError &&
    !loginRequested &&
    Boolean(extensionProfile) &&
    currentUserEmail !== extensionProfile;
  useEffect(() => {
    // Read again: the profile may have been signed out since this was rendered.
    if (enter && useCapsuleStore.getState().extensionProfile) void continueWithoutAccount();
  }, [enter, extensionProfile, continueWithoutAccount]);

  if (currentUserEmail) return 'dashboard';
  if (authError || loginRequested) return 'login';
  if (enter) return 'waiting';
  return (isAuthLoading || !extensionChecked) && !waitedLong ? 'waiting' : 'login';
}

export function App() {
  const screen = useStartScreen();
  const currentUserEmail = useCapsuleStore((s) => s.currentUserEmail);
  const initialize = useCapsuleStore((s) => s.initialize);
  const mergeCapsules = useCapsuleStore((s) => s.mergeCapsules);
  const applyDeletions = useCapsuleStore((s) => s.applyDeletions);
  const reload = useCapsuleStore((s) => s.reload);
  const isGoogle = useCapsuleStore((s) => Boolean(s.supabaseAccessToken));
  const activeNav = useCapsuleStore((s) => s.activeNav);
  const theme = useCapsuleStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Once only. Later changes arrive as events; reading the saved login again right after another
  // tab signed out can still find it and sign this tab back in.
  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Listen for capsules bridged from the ContextBridge Chrome extension
  useEffect(() => {
    if (!currentUserEmail) return;
    const owner = currentUserEmail === LOCAL_PROFILE ? null : currentUserEmail;
    const announce = () => extensionBridge.announce(isGoogle ? currentUserEmail : null);

    const receive = async (incoming: unknown[], deleted: unknown, browserSession: unknown) => {
      await eraseIfBrowserWasClosed();
      if (await eraseIfExtensionRestarted(browserSession)) await reload();
      if (Array.isArray(deleted)) {
        await applyDeletions(
          deleted.filter((d) => typeof d?.id === 'string' && typeof d?.deletedAt === 'string'),
        );
      }
      const own = incoming
        .map((raw) => validateCapsuleImport(raw).capsule)
        .filter((c): c is ContextCapsule => Boolean(c))
        .filter((c) => !c.ownerEmail || c.ownerEmail === owner);
      const plan = await mergeCapsules(own);
      plan.sendBack.forEach(extensionBridge.upsert);
      // Capsules only the dashboard has, for example imported while the extension was off.
      const known = new Set(own.map((c) => c.id));
      const state = useCapsuleStore.getState();
      if (state.currentUserEmail === currentUserEmail) {
        state.capsules.filter((c) => !known.has(c.id)).forEach(extensionBridge.upsert);
      }
      if (plan.deleteRemote.length > 0) extensionBridge.remove(plan.deleteRemote);
    };

    // One at a time, so a slow merge cannot undo a deletion that arrived after it.
    let queue = Promise.resolve();
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.type === 'CONTEXTBRIDGE_EXT_READY') {
        announce();
      } else if (
        event.data?.type === 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC' &&
        Array.isArray(event.data.capsules) &&
        // Sent just before a profile switch: meant for someone else.
        (event.data.owner ?? null) === owner
      ) {
        const { capsules, deleted, browserSession } = event.data;
        queue = queue
          .then(() => receive(capsules, deleted, browserSession))
          .catch(() =>
            useCapsuleStore.setState({
              error: 'Capsules from the extension could not be saved. Reload the page to retry.',
            }),
          );
      }
    };

    window.addEventListener('message', handleMessage);
    // Whichever side starts last begins the exchange, so load order does not matter.
    announce();
    return () => window.removeEventListener('message', handleMessage);
  }, [currentUserEmail, isGoogle, mergeCapsules, applyDeletions, reload]);

  if (screen === 'waiting') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-rail text-sm text-white" role="status">
        Opening your capsules...
      </div>
    );
  }
  if (screen === 'login') return <GmailLoginScreen />;

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav />
        <main className="flex-1 overflow-y-auto px-8 py-7">
          <div className="mx-auto max-w-6xl">{activeNav === 'settings' ? <SettingsPage /> : <DashboardPage />}</div>
        </main>
      </div>
    </div>
  );
}

export default App;
