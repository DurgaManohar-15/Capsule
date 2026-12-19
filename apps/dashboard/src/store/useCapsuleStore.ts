import { create } from 'zustand';
import {
  isValidGmailAddress,
  normalizeEmail,
  type AIPlatform,
  type ContextCapsule,
} from '@contextbridge/shared';
import {
  clearAllCapsulesForUser,
  deleteCapsuleById,
  getAllCapsules,
  saveCapsule,
} from '@/lib/db';
import { getSupabaseClient } from '@/lib/supabase';

export type NavSection = 'overview' | 'all' | 'favorites' | 'recent' | 'settings';
export type ThemeMode = 'light' | 'dark';

interface CapsuleState {
  currentUserEmail: string | null;
  supabaseAccessToken: string | null;
  authError: string | null;
  isAuthLoading: boolean;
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
  logout: () => Promise<void>;
  setActiveNav: (nav: NavSection) => void;
  setSearchQuery: (query: string) => void;
  setPlatformFilter: (platform: AIPlatform | 'all') => void;
  selectCapsule: (id: string | null) => void;
  toggleTheme: () => void;

  upsertCapsule: (capsule: ContextCapsule) => Promise<void>;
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

export const useCapsuleStore = create<CapsuleState>((set, get) => ({
  currentUserEmail: null,
  supabaseAccessToken: null,
  authError: null,
  isAuthLoading: true,
  capsules: [],
  isLoading: false,
  error: null,
  activeNav: 'overview',
  searchQuery: '',
  platformFilter: 'all',
  selectedCapsuleId: null,
  theme: getInitialTheme(),

  initialize: async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      set({ isAuthLoading: false, isLoading: false });
      return;
    }

    const applySession = async (
      email: string | undefined,
      accessToken: string | undefined,
    ) => {
      if (!email || !accessToken) {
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
        await supabase.auth.signOut();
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

      const normalized = normalizeEmail(email);
      set({
        currentUserEmail: normalized,
        supabaseAccessToken: accessToken,
        authError: null,
        isAuthLoading: false,
        isLoading: true,
        error: null,
      });

      try {
        const capsules = await getAllCapsules(normalized);
        set({ capsules, isLoading: false });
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
        authError: oauthErrorDesc,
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
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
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
    await saveCapsule({
      ...capsule,
      ownerEmail: email,
    });
    const capsules = await getAllCapsules(email);
    set({ capsules });
  },

  toggleFavorite: async (id) => {
    const email = get().currentUserEmail;
    const target = get().capsules.find((c) => c.id === id);
    if (!email || !target) return;
    const updated: ContextCapsule = {
      ...target,
      ownerEmail: email,
      isFavorite: !target.isFavorite,
      updatedAt: new Date().toISOString(),
    };
    await saveCapsule(updated);
    const capsules = await getAllCapsules(email);
    set({ capsules });
  },

  renameCapsule: async (id, title) => {
    const email = get().currentUserEmail;
    const trimmed = title.trim();
    if (!email || !trimmed) return;
    const target = get().capsules.find((c) => c.id === id);
    if (!target) return;
    const updated: ContextCapsule = {
      ...target,
      ownerEmail: email,
      title: trimmed,
      updatedAt: new Date().toISOString(),
    };
    await saveCapsule(updated);
    const capsules = await getAllCapsules(email);
    set({ capsules });
  },

  deleteCapsule: async (id) => {
    await deleteCapsuleById(id);
    set((state) => ({
      capsules: state.capsules.filter((c) => c.id !== id),
      selectedCapsuleId:
        state.selectedCapsuleId === id ? null : state.selectedCapsuleId,
    }));
  },

  clearLocalData: async () => {
    const email = get().currentUserEmail;
    if (!email) return;
    await clearAllCapsulesForUser(email);
    set({ capsules: [], selectedCapsuleId: null });
  },
}));
