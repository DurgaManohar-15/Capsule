import { create } from 'zustand';
import {
  isValidGmailAddress,
  normalizeEmail,
  type AIPlatform,
  type ContextCapsule,
} from '@contextbridge/shared';
import { eraseIfBrowserWasClosed, LOCAL_MODE_KEY, LOCAL_PROFILE } from '@/lib/browser-session';
import { adoptCapsules, deleteCapsules, getAllCapsules, getTombstones, saveCapsules } from '@/lib/db';
import { extensionBridge } from '@/lib/extension-bridge';
import { planMerge, type MergePlan } from '@/lib/merge';
import { getSupabaseClient } from '@/lib/supabase';

export type NavSection = 'overview' | 'all' | 'favorites' | 'recent' | 'settings';
export type ThemeMode = 'light' | 'dark';

export { LOCAL_PROFILE };


const isLocalMode = () =>
  typeof localStorage !== 'undefined' && localStorage.getItem(LOCAL_MODE_KEY) === '1';
const setLocalMode = (on: boolean) => {
  if (typeof localStorage === 'undefined') return;
  if (on) localStorage.setItem(LOCAL_MODE_KEY, '1');
  else localStorage.removeItem(LOCAL_MODE_KEY);
};

/** Supabase reports setup mistakes in terms a user cannot act on. */
function explainAuthError(message: string): string {
  return /exchange external code/i.test(message)
    ? 'Google sign-in is not set up correctly in Supabase. The Google Client ID or Client Secret is probably wrong. You can continue without signing in.'
    : message;
}

interface CapsuleState {
  currentUserEmail: string | null;
  supabaseAccessToken: string | null;
  authError: string | null;
  isAuthLoading: boolean;
  /** The profile chosen in the extension popup. Not an authentication. */
  extensionProfile: string | null;
  /** The user asked for the sign-in screen, so it must not be skipped. */
  loginRequested: boolean;
  capsules: ContextCapsule[];
  isLoading: boolean;
  error: string | null;
  activeNav: NavSection;
  searchQuery: string;
  platformFilter: AIPlatform | 'all';
  selectedCapsuleId: string | null;
  theme: ThemeMode;

  initialize: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  /**
   * Opens the dashboard without Google, as the extension's profile if there is one.
   * Only cloud sync needs a Google account.
   */
  continueWithoutAccount: () => Promise<void>;
  /** Shows the sign-in screen without leaving the profile. */
  requestLogin: () => void;
  logout: () => Promise<void>;
  /** The extension reported its profile, or that there is none. */
  setExtensionProfile: (profile: string | null) => void;
  setActiveNav: (nav: NavSection) => void;
  setSearchQuery: (query: string) => void;
  setPlatformFilter: (platform: AIPlatform | 'all') => void;
  selectCapsule: (id: string | null) => void;
  toggleTheme: () => void;

  upsertCapsule: (capsule: ContextCapsule) => Promise<void>;
  /** Merges copies from the extension or the cloud. The latest edit of each capsule wins. */
  mergeCapsules: (incoming: ContextCapsule[]) => Promise<MergePlan>;
  /** Removes capsules that were deleted in the extension and not edited here since. */
  applyDeletions: (deleted: { id: string; deletedAt: string }[]) => Promise<void>;
  /** Re-reads the local database. */
  reload: () => Promise<void>;
  markUsed: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  renameCapsule: (id: string, title: string) => Promise<void>;
  deleteCapsule: (id: string) => Promise<void>;
  clearLocalData: () => Promise<void>;
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem('contextbridge_theme');
  if (stored === 'dark' || stored === 'light') return stored;
  return 'light';
}

let authSubscriptionInitialized = false;

export const useCapsuleStore = create<CapsuleState>((set, get) => {
  /** Changes one capsule, stores it and passes the change on to the extension. */
  const edit = async (id: string, change: (capsule: ContextCapsule) => Partial<ContextCapsule>) => {
    const email = get().currentUserEmail;
    const target = get().capsules.find((c) => c.id === id);
    if (!email || !target) return;
    await get().upsertCapsule({
      ...target,
      ...change(target),
      updatedAt: new Date().toISOString(),
    });
  };

  const remove = async (ids: string[]) => {
    const email = get().currentUserEmail;
    if (!email || ids.length === 0) return;
    await deleteCapsules(ids, email);
    extensionBridge.remove(ids);
    const removed = new Set(ids);
    set((state) => ({
      capsules: state.capsules.filter((c) => !removed.has(c.id)),
      selectedCapsuleId:
        state.selectedCapsuleId && removed.has(state.selectedCapsuleId)
          ? null
          : state.selectedCapsuleId,
    }));
  };

  return {
  currentUserEmail: null,
  supabaseAccessToken: null,
  authError: null,
  isAuthLoading: true,
  extensionProfile: null,
  loginRequested: false,
  capsules: [],
  isLoading: false,
  error: null,
  activeNav: 'overview',
  searchQuery: '',
  platformFilter: 'all',
  selectedCapsuleId: null,
  theme: getInitialTheme(),

  continueWithoutAccount: async () => {
    const owner = get().extensionProfile ?? LOCAL_PROFILE;
    setLocalMode(owner === LOCAL_PROFILE);
    set({
      currentUserEmail: owner,
      supabaseAccessToken: null,
      authError: null,
      isAuthLoading: false,
      loginRequested: false,
      isLoading: true,
      error: null,
    });
    try {
      await eraseIfBrowserWasClosed();
      if (owner !== LOCAL_PROFILE) await adoptCapsules(LOCAL_PROFILE, owner);
      const capsules = await getAllCapsules(owner);
      if (get().currentUserEmail === owner) set({ capsules, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Unable to load local capsules.',
      });
    }
  },

  requestLogin: () => {
    setLocalMode(false);
    set({
      loginRequested: true,
      currentUserEmail: null,
      capsules: [],
      selectedCapsuleId: null,
      searchQuery: '',
    });
  },

  setExtensionProfile: (profile) => {
    const { extensionProfile: before, supabaseAccessToken, currentUserEmail } = get();
    set({ extensionProfile: profile });
    // Signed out in the popup or in another tab.
    if (!profile && before && !supabaseAccessToken && currentUserEmail === before) {
      set({ currentUserEmail: null, capsules: [], selectedCapsuleId: null });
    }
  },

  initialize: async () => {
    // Before the saved mode is read. A failure is reported when the capsules are loaded.
    eraseIfBrowserWasClosed().catch(() => {});
    const supabase = getSupabaseClient();
    if (!supabase) {
      if (isLocalMode()) {
        if (!get().currentUserEmail) await get().continueWithoutAccount();
        return;
      }
      set({ isAuthLoading: false, isLoading: false });
      return;
    }

    const applySession = async (
      email: string | undefined,
      accessToken: string | undefined,
    ) => {
      if (!email || !accessToken) {
        // Already inside with the extension's profile or as a guest.
        if (get().currentUserEmail && !get().supabaseAccessToken) return;
        if (isLocalMode()) {
          await get().continueWithoutAccount();
          return;
        }
        // If Google's login was lost by itself, the extension's profile keeps the user inside.
        set({
          currentUserEmail: null,
          supabaseAccessToken: null,
          capsules: [],
          isAuthLoading: false,
          isLoading: false,
        });
        return;
      }

      if (!isValidGmailAddress(email)) {
        await supabase.auth.signOut({ scope: 'local' });
        set({
          currentUserEmail: null,
          supabaseAccessToken: null,
          capsules: [],
          authError: 'Only @gmail.com Google accounts are permitted.',
          isAuthLoading: false,
          isLoading: false,
        });
        return;
      }

      setLocalMode(false);
      const normalized = normalizeEmail(email);
      set({
        currentUserEmail: normalized,
        supabaseAccessToken: accessToken,
        authError: null,
        isAuthLoading: false,
        loginRequested: false,
        // A token refresh for the same account must not blank the screen.
        isLoading: get().currentUserEmail !== normalized || get().capsules.length === 0,
        error: null,
      });

      try {
        await eraseIfBrowserWasClosed();
        await adoptCapsules(LOCAL_PROFILE, normalized);
        const capsules = await getAllCapsules(normalized);
        if (get().currentUserEmail === normalized) set({ capsules, isLoading: false });
      } catch (err) {
        set({
          isLoading: false,
          error: err instanceof Error ? err.message : 'Unable to load local capsules.',
        });
      }
    };

    if (!authSubscriptionInitialized) {
      authSubscriptionInitialized = true;
      supabase.auth.onAuthStateChange((_event, session) => {
        void applySession(session?.user?.email, session?.access_token);
      });
    }

    const urlParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oauthErrorDesc =
      urlParams.get('error_description') ?? hashParams.get('error_description');
    if (oauthErrorDesc) {
      window.history.replaceState({}, document.title, window.location.pathname);
      set({
        authError: explainAuthError(oauthErrorDesc),
        isAuthLoading: false,
        isLoading: false,
      });
      return;
    }

    const { data, error } = await supabase.auth.getSession();
    if (error) {
      set({
        authError: error.message,
        isAuthLoading: false,
        isLoading: false,
      });
      return;
    }

    await applySession(data.session?.user?.email, data.session?.access_token);
  },

  loginWithGoogle: async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      set({
        authError:
          'Google OAuth requires Supabase configuration (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).',
      });
      return;
    }

    set({ authError: null });
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      set({ authError: error.message });
    }
  },

  logout: async () => {
    const isGoogle = Boolean(get().supabaseAccessToken);
    setLocalMode(false);
    // First, so other tabs do not fall back to the profile that is being left.
    extensionBridge.signedOut();
    set({ loginRequested: true, extensionProfile: null });
    if (isGoogle) await getSupabaseClient()?.auth.signOut({ scope: 'local' });
    set({
      currentUserEmail: null,
      supabaseAccessToken: null,
      capsules: [],
      selectedCapsuleId: null,
      searchQuery: '',
    });
  },

  setActiveNav: (activeNav) => set({ activeNav, selectedCapsuleId: null }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setPlatformFilter: (platformFilter) => set({ platformFilter }),
  selectCapsule: (selectedCapsuleId) => set({ selectedCapsuleId }),

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light';
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('contextbridge_theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
    set({ theme: next });
  },

  upsertCapsule: async (capsule) => {
    const email = get().currentUserEmail;
    if (!email) return;
    const owned = { ...capsule, ownerEmail: email };
    await saveCapsules([owned]);
    extensionBridge.upsert(owned);
    set({ capsules: await getAllCapsules(email) });
  },

  mergeCapsules: async (incoming) => {
    const email = get().currentUserEmail;
    if (!email) return { save: [], sendBack: [], deleteRemote: [] };
    const plan = planMerge(await getAllCapsules(email), incoming, await getTombstones(email));
    if (plan.save.length > 0) {
      await saveCapsules(plan.save.map((c) => ({ ...c, ownerEmail: email })));
      // The user may have signed out or switched account while this was running.
      if (get().currentUserEmail === email) set({ capsules: await getAllCapsules(email) });
    }
    return plan;
  },

  applyDeletions: async (deleted) => {
    const email = get().currentUserEmail;
    if (!email || deleted.length === 0) return;
    const times = new Map(deleted.map((d) => [d.id, Date.parse(d.deletedAt)]));
    const ids = (await getAllCapsules(email))
      .filter((c) => (times.get(c.id) ?? -Infinity) >= Date.parse(c.updatedAt))
      .map((c) => c.id);
    await remove(ids);
  },

  reload: async () => {
    const email = get().currentUserEmail;
    if (email) set({ capsules: await getAllCapsules(email) });
  },

  markUsed: (id) => edit(id, () => ({ lastUsedAt: new Date().toISOString() })),
  toggleFavorite: (id) => edit(id, (c) => ({ isFavorite: !c.isFavorite })),
  renameCapsule: async (id, title) => {
    const trimmed = title.trim();
    if (trimmed) await edit(id, () => ({ title: trimmed }));
  },
  deleteCapsule: (id) => remove([id]),
  clearLocalData: () => remove(get().capsules.map((c) => c.id)),
  };
});
