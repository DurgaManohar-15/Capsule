import { useEffect } from 'react';
import { validateCapsuleImport, type ContextCapsule } from '@contextbridge/shared';
import { GmailLoginScreen } from '@/components/auth/GmailLoginScreen';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopNav } from '@/components/layout/TopNav';
import { DashboardPage } from '@/pages/DashboardPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { useCapsuleStore } from '@/store/useCapsuleStore';

export function App() {
  const currentUserEmail = useCapsuleStore((s) => s.currentUserEmail);
  const initialize = useCapsuleStore((s) => s.initialize);
  const upsertCapsule = useCapsuleStore((s) => s.upsertCapsule);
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

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.data?.type !== 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC') return;
      const incoming = event.data?.capsules;
      if (!Array.isArray(incoming)) return;

      void (async () => {
        for (const raw of incoming as ContextCapsule[]) {
          if (raw.ownerEmail && raw.ownerEmail.toLowerCase() !== currentUserEmail) {
            continue;
          }
          const check = validateCapsuleImport(raw);
          if (check.valid && check.capsule) {
            await upsertCapsule({ ...check.capsule, ownerEmail: currentUserEmail });
          }
        }
      })();
    };

    window.addEventListener('message', handleMessage);
    window.postMessage(
      { type: 'CONTEXTBRIDGE_DASHBOARD_READY', email: currentUserEmail },
      window.location.origin,
    );

    return () => window.removeEventListener('message', handleMessage);
  }, [currentUserEmail, upsertCapsule]);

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
