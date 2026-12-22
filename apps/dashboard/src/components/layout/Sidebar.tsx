import {
  Clock,
  FolderKanban,
  Pill,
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
    <aside className="flex h-screen w-16 shrink-0 flex-col bg-rail text-rail-foreground lg:w-60">
      <div className="flex h-16 items-center justify-center gap-2.5 px-5 lg:justify-start">
        <Pill className="h-5 w-5 shrink-0 text-[#38d5ff]" aria-hidden="true" />
        <span className="hidden text-[17px] font-bold lg:inline">ContextBridge</span>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Primary Navigation">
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
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-10 w-full items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors lg:justify-between',
                isActive
                  ? 'bg-rail-active text-rail-foreground'
                  : 'text-rail-muted hover:bg-rail-active/60 hover:text-rail-foreground',
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={cn('h-[18px] w-[18px]', isActive && 'text-[#38d5ff]')} aria-hidden="true" />
                <span className="sr-only lg:not-sr-only">{item.label}</span>
              </span>
              {typeof badge === 'number' && badge > 0 && (
                <span className="hidden text-[13px] tabular-nums text-rail-muted lg:inline">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <p className="hidden px-5 pb-6 text-[13px] leading-relaxed text-rail-muted lg:block">
        Capsules are kept for this browser session only. Closing the browser erases them. Export the
        ones you want to keep.
      </p>
    </aside>
  );
}
