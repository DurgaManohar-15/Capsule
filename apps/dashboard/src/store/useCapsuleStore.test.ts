import { describe, expect, it, beforeEach, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: false,
  getSupabaseClient: () => null,
}));

vi.mock('@/lib/db', () => ({
  getAllCapsules: async () => [],
  getTombstones: async () => [],
  saveCapsules: async () => {},
  deleteCapsules: async () => {},
  adoptCapsules: async () => {},
}));
vi.mock('@/lib/browser-session', () => ({
  eraseIfBrowserWasClosed: async () => {},
  LOCAL_MODE_KEY: 'contextbridge_local_mode',
  LOCAL_PROFILE: 'local@this-browser',
}));

import { LOCAL_PROFILE, useCapsuleStore } from './useCapsuleStore';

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

  it('opens without an account and returns to the start screen', async () => {
    await useCapsuleStore.getState().continueWithoutAccount();
    expect(useCapsuleStore.getState().currentUserEmail).toBe(LOCAL_PROFILE);
    expect(useCapsuleStore.getState().isLoading).toBe(false);
    await useCapsuleStore.getState().logout();
    expect(useCapsuleStore.getState().currentUserEmail).toBeNull();
  });

  it('uses the extension profile, and leaves when it is signed out there', async () => {
    const store = useCapsuleStore.getState();
    store.setExtensionProfile('dev@gmail.com');
    await store.continueWithoutAccount();
    expect(useCapsuleStore.getState().currentUserEmail).toBe('dev@gmail.com');
    store.setExtensionProfile(null);
    expect(useCapsuleStore.getState().currentUserEmail).toBeNull();
  });
});
