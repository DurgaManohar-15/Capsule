import { useEffect } from 'react';
import { validateCapsuleImport, type ContextCapsule } from '@contextbridge/shared';
import { GmailLoginScreen } from '@/components/auth/GmailLoginScreen';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopNav } from '@/components/layout/TopNav';
import { DashboardPage } from '@/pages/DashboardPage';
import { eraseIfBrowserWasClosed, eraseIfExtensionRestarted } from '@/lib/browser-session';
import { extensionBridge } from '@/lib/extension-bridge';
import { SettingsPage } from '@/pages/SettingsPage';
import { useCapsuleStore } from '@/store/useCapsuleStore';

export function App() {
  const currentUserEmail = useCapsuleStore((s) => s.currentUserEmail);
  const initialize = useCapsuleStore((s) => s.initialize);
  const mergeCapsules = useCapsuleStore((s) => s.mergeCapsules);
  const applyDeletions = useCapsuleStore((s) => s.applyDeletions);
  const reload = useCapsuleStore((s) => s.reload);
  const activeNav = useCapsuleStore((s) => s.activeNav);
  const theme = useCapsuleStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    void initialize();
  }, [initialize, currentUserEmail]);

  // Listen for capsules bridged from the ContextBridge Chrome extension
  useEffect(() => {
    if (!currentUserEmail) return;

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
        .filter((c) => !c.ownerEmail || c.ownerEmail === currentUserEmail);
      const plan = await mergeCapsules(own);
      plan.sendBack.forEach(extensionBridge.upsert);
      if (plan.deleteRemote.length > 0) extensionBridge.remove(plan.deleteRemote);
    };

    // One at a time, so a slow merge cannot undo a deletion that arrived after it.
    let queue = Promise.resolve();
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.type === 'CONTEXTBRIDGE_EXT_READY') {
        extensionBridge.announce(currentUserEmail);
      } else if (
        event.data?.type === 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC' &&
        Array.isArray(event.data.capsules)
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
    extensionBridge.announce(currentUserEmail);
    return () => window.removeEventListener('message', handleMessage);
  }, [currentUserEmail, mergeCapsules, applyDeletions, reload]);

  if (!currentUserEmail) {
    return <GmailLoginScreen />;
  }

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
