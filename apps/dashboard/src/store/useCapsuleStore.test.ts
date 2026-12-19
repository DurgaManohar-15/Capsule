import { describe, expect, it, beforeEach, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: false,
  getSupabaseClient: () => null,
}));

import { useCapsuleStore } from './useCapsuleStore';

describe('useCapsuleStore', () => {
  beforeEach(() => {
    useCapsuleStore.setState({
      currentUserEmail: null,
      supabaseAccessToken: null,
      authError: null,
      capsules: [],
      isLoading: false,
      error: null,
      activeNav: 'overview',
      searchQuery: '',
      platformFilter: 'all',
    });
  });

  it('updates navigation, search query, and platform filter', () => {
    const store = useCapsuleStore.getState();
    store.setActiveNav('favorites');
    store.setSearchQuery('typescript');
    store.setPlatformFilter('claude');

    const next = useCapsuleStore.getState();
    expect(next.activeNav).toBe('favorites');
    expect(next.searchQuery).toBe('typescript');
    expect(next.platformFilter).toBe('claude');
  });

  it('sets a clear authError when loginWithGoogle is called without Supabase config', async () => {
    await useCapsuleStore.getState().loginWithGoogle();
    expect(useCapsuleStore.getState().authError).toContain('Supabase configuration');
  });

  it('clears active session and capsules on logout', async () => {
    useCapsuleStore.setState({
      currentUserEmail: 'dev@gmail.com',
      supabaseAccessToken: 'token-123',
    });
    await useCapsuleStore.getState().logout();
    expect(useCapsuleStore.getState().currentUserEmail).toBeNull();
    expect(useCapsuleStore.getState().supabaseAccessToken).toBeNull();
    expect(useCapsuleStore.getState().capsules).toEqual([]);
  });
});
