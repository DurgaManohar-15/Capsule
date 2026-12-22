import { useDeferredValue, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AIPlatform } from '@contextbridge/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CapsuleCard } from '@/components/capsules/CapsuleCard';
import { CapsuleDetailView } from '@/components/capsules/CapsuleDetailView';
import { EmptyState } from '@/components/capsules/EmptyState';
import { matchesSearch } from '@/lib/search';
import { useCapsuleStore } from '@/store/useCapsuleStore';

const PLATFORM_FILTERS: { id: AIPlatform | 'all'; label: string }[] = [
  { id: 'all', label: 'All Platforms' },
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

  const savedThisWeek = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return capsules.filter((c) => Date.parse(c.createdAt) >= weekAgo).length;
  }, [capsules]);
  const favoriteCount = useMemo(
    () => capsules.filter((c) => c.isFavorite).length,
    [capsules],
  );
  const recentlyUsedCount = useMemo(
    () => capsules.filter((c) => Boolean(c.lastUsedAt)).length,
    [capsules],
  );

  const sectionHeading =
    activeNav === 'overview'
      ? 'Workspace Overview'
      : activeNav === 'favorites'
        ? 'Favorite Capsules'
        : activeNav === 'recent'
          ? 'Recently Used'
          : 'All Capsules';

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
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {sectionHeading}
        </h1>
        <p className="text-xs text-muted-foreground">
          Manage, inspect, and transfer your structured AI conversation context.
        </p>
      </div>

      {activeNav === 'overview' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Total Capsules</p>
              <p className="mt-1 text-2xl font-semibold text-foreground">
                {capsules.length}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Saved This Week</p>
              <p className="mt-1 text-2xl font-semibold text-foreground">
                {savedThisWeek}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">
                Favorites / Recently Used
              </p>
              <p className="mt-1 text-2xl font-semibold text-foreground">
                {favoriteCount} <span className="text-sm font-normal text-muted-foreground">/ {recentlyUsedCount}</span>
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {PLATFORM_FILTERS.map((filter) => (
            <Button
              key={filter.id}
              variant={platformFilter === filter.id ? 'default' : 'outline'}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setPlatformFilter(filter.id)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {filteredCapsules.length}{' '}
            {filteredCapsules.length === 1 ? 'capsule' : 'capsules'}
          </span>
          {capsules.length > 0 && (
            confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setConfirmClearAll(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={async () => {
                    await clearLocalData();
                    setConfirmClearAll(false);
                  }}
                >
                  {`Delete all ${capsules.length} everywhere`}
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs text-muted-foreground hover:text-destructive"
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
          Loading local capsules...
        </div>
      ) : filteredCapsules.length === 0 ? (
        <EmptyState
          title={
            capsules.length === 0
              ? 'No Context Capsules saved yet'
              : 'No capsules match your current filters'
          }
          description={
            capsules.length === 0
              ? 'Save a conversation from ChatGPT, Gemini, or Claude using the ContextBridge extension to continue seamlessly across platforms.'
              : 'Try clearing your search query or switching the platform filter.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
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
