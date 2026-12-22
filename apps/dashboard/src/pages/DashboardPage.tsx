import { useDeferredValue, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AIPlatform } from '@contextbridge/shared';
import { Button } from '@/components/ui/button';
import { CapsuleCard } from '@/components/capsules/CapsuleCard';
import { CapsuleDetailView } from '@/components/capsules/CapsuleDetailView';
import { EmptyState } from '@/components/capsules/EmptyState';
import { matchesSearch } from '@/lib/search';
import { useCapsuleStore } from '@/store/useCapsuleStore';

const PLATFORM_FILTERS: { id: AIPlatform | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'claude', label: 'Claude' },
  { id: 'copilot', label: 'Copilot' },
  { id: 'perplexity', label: 'Perplexity' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'grok', label: 'Grok' },
  { id: 'other', label: 'Other AI' },
];

export function DashboardPage() {
  const capsules = useCapsuleStore((s) => s.capsules);
  const isLoading = useCapsuleStore((s) => s.isLoading);
  const error = useCapsuleStore((s) => s.error);
  const activeNav = useCapsuleStore((s) => s.activeNav);
  const searchQuery = useCapsuleStore((s) => s.searchQuery);
  const deferredQuery = useDeferredValue(searchQuery);
  const platformFilter = useCapsuleStore((s) => s.platformFilter);
  const setPlatformFilter = useCapsuleStore((s) => s.setPlatformFilter);
  const selectedCapsuleId = useCapsuleStore((s) => s.selectedCapsuleId);
  const selectCapsule = useCapsuleStore((s) => s.selectCapsule);
  const upsertCapsule = useCapsuleStore((s) => s.upsertCapsule);
  const markUsed = useCapsuleStore((s) => s.markUsed);
  const toggleFavorite = useCapsuleStore((s) => s.toggleFavorite);
  const renameCapsule = useCapsuleStore((s) => s.renameCapsule);
  const deleteCapsule = useCapsuleStore((s) => s.deleteCapsule);
  const clearLocalData = useCapsuleStore((s) => s.clearLocalData);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const selectedCapsule = useMemo(
    () => capsules.find((c) => c.id === selectedCapsuleId) ?? null,
    [capsules, selectedCapsuleId],
  );

  const filteredCapsules = useMemo(() => {
    const query = deferredQuery.trim();

    return capsules
      .filter((capsule) => {
        if (activeNav === 'favorites' && !capsule.isFavorite) return false;
        if (activeNav === 'recent' && !capsule.lastUsedAt) return false;
        if (platformFilter !== 'all' && capsule.sourcePlatform !== platformFilter) {
          return false;
        }
        return matchesSearch(capsule, query);
      })
      .sort((a, b) => {
        if (activeNav === 'recent') {
          return (
            new Date(b.lastUsedAt ?? b.updatedAt).getTime() -
            new Date(a.lastUsedAt ?? a.updatedAt).getTime()
          );
        }
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [capsules, activeNav, deferredQuery, platformFilter]);

  const messageCount = useMemo(
    () => capsules.reduce((total, c) => total + c.messageCount, 0),
    [capsules],
  );
  /** Only platforms that are in use get a filter. */
  const usedPlatforms = useMemo(() => {
    const used = new Set(capsules.map((c) => c.sourcePlatform));
    return PLATFORM_FILTERS.filter((f) => f.id === 'all' || used.has(f.id as AIPlatform));
  }, [capsules]);

  const sectionHeading =
    activeNav === 'overview'
      ? 'This session'
      : activeNav === 'favorites'
        ? 'Favorites'
        : activeNav === 'recent'
          ? 'Recently used'
          : 'All capsules';

  if (selectedCapsule) {
    return (
      <CapsuleDetailView
        key={selectedCapsule.id}
        capsule={selectedCapsule}
        onBack={() => selectCapsule(null)}
        onSave={upsertCapsule}
        onUsed={markUsed}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold leading-tight text-foreground">{sectionHeading}</h1>
        {activeNav === 'overview' && capsules.length > 0 && (
          <p className="mt-1 text-[15px] text-muted-foreground">
            {capsules.length} {capsules.length === 1 ? 'chat' : 'chats'} saved, {messageCount}{' '}
            {messageCount === 1 ? 'message' : 'messages'} kept word for word.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {usedPlatforms.length > 2 && usedPlatforms.map((filter) => (
            <Button
              key={filter.id}
              variant={platformFilter === filter.id ? 'default' : 'outline'}
              size="sm"
              className="h-9 rounded-full px-4 text-[13px]"
              aria-pressed={platformFilter === filter.id}
              onClick={() => setPlatformFilter(filter.id)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[13px] text-muted-foreground">
            {filteredCapsules.length}{' '}
            {filteredCapsules.length === 1 ? 'capsule' : 'capsules'}
          </span>
          {capsules.length > 0 && (
            confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 text-[13px]"
                  onClick={() => setConfirmClearAll(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  className="h-9 text-[13px]"
                  onClick={async () => {
                    await clearLocalData();
                    setConfirmClearAll(false);
                  }}
                >
                  {capsules.length === 1 ? 'Delete it everywhere' : `Delete all ${capsules.length} everywhere`}
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-9 text-[13px] text-muted-foreground hover:text-destructive"
                onClick={() => setConfirmClearAll(true)}
              >
                <Trash2 className="h-3 w-3" />
                Clear All
              </Button>
            )
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-xs text-muted-foreground">
          Loading your capsules
        </div>
      ) : filteredCapsules.length === 0 ? (
        <EmptyState
          title={
            capsules.length === 0
              ? 'Nothing saved in this session'
              : 'No capsules match your current filters'
          }
          description={
            capsules.length === 0
              ? 'Open any AI chat, click Capsule, then Save Current Conversation. It appears here straight away.'
              : 'Try clearing your search query or switching the platform filter.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredCapsules.map((capsule) => (
            <CapsuleCard
              key={capsule.id}
              capsule={capsule}
              onSelect={selectCapsule}
              onUsed={markUsed}
              onToggleFavorite={toggleFavorite}
              onRename={renameCapsule}
              onDelete={deleteCapsule}
            />
          ))}
        </div>
      )}
    </div>
  );
}
