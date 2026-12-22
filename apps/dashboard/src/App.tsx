import { useEffect } from 'react';
import { validateCapsuleImport, type ContextCapsule } from '@contextbridge/shared';
import { GmailLoginScreen } from '@/components/auth/GmailLoginScreen';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopNav } from '@/components/layout/TopNav';
import { DashboardPage } from '@/pages/DashboardPage';
import { extensionBridge } from '@/lib/extension-bridge';
import { SettingsPage } from '@/pages/SettingsPage';
import { useCapsuleStore } from '@/store/useCapsuleStore';

export function App() {
  const currentUserEmail = useCapsuleStore((s) => s.currentUserEmail);
  const initialize = useCapsuleStore((s) => s.initialize);
  const mergeCapsules = useCapsuleStore((s) => s.mergeCapsules);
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

    const receive = async (incoming: unknown[]) => {
      const own = incoming
        .map((raw) => validateCapsuleImport(raw).capsule)
        .filter((c): c is ContextCapsule => Boolean(c))
        .filter((c) => !c.ownerEmail || c.ownerEmail === currentUserEmail);
      const plan = await mergeCapsules(own);
      plan.sendBack.forEach(extensionBridge.upsert);
      if (plan.deleteRemote.length > 0) extensionBridge.remove(plan.deleteRemote);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.type === 'CONTEXTBRIDGE_EXT_READY') {
        extensionBridge.announce(currentUserEmail);
      } else if (
        event.data?.type === 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC' &&
        Array.isArray(event.data.capsules)
      ) {
        receive(event.data.capsules).catch(() =>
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
  }, [currentUserEmail, mergeCapsules]);

  if (!currentUserEmail) {
    return <GmailLoginScreen />;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav />
        <main className="flex-1 overflow-y-auto p-6">
          {activeNav === 'settings' ? <SettingsPage /> : <DashboardPage />}
        </main>
      </div>
    </div>
  );
}

export default App;
