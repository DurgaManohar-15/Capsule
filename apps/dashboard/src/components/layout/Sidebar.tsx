import {
  Clock,
  FolderKanban,
  Layers,
  LayoutGrid,
  Settings,
  Star,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCapsuleStore, type NavSection } from '@/store/useCapsuleStore';

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof LayoutGrid;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'all', label: 'All Capsules', icon: FolderKanban },
  { id: 'favorites', label: 'Favorites', icon: Star },
  { id: 'recent', label: 'Recently Used', icon: Clock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar() {
  const activeNav = useCapsuleStore((s) => s.activeNav);
  const setActiveNav = useCapsuleStore((s) => s.setActiveNav);
  const capsules = useCapsuleStore((s) => s.capsules);

  const favoriteCount = capsules.filter((c) => c.isFavorite).length;

  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-border bg-card">
      <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Layers className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold tracking-tight text-foreground">
            ContextBridge
          </span>
          <span className="text-[11px] leading-none text-muted-foreground">
            Continuity Workspace
          </span>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          const badge =
            item.id === 'all'
              ? capsules.length
              : item.id === 'favorites'
                ? favoriteCount
                : undefined;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveNav(item.id)}
              className={cn(
                'flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
              {typeof badge === 'number' && badge > 0 && (
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[11px] font-medium',
                    isActive
                      ? 'bg-primary/15 text-primary'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-border p-3">
        <div className="rounded-md border border-border bg-background px-3 py-2.5">
          <p className="text-xs font-medium text-foreground">Local-First Storage</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            Capsules are stored privately in your browser IndexedDB.
          </p>
        </div>
      </div>
    </aside>
  );
}
