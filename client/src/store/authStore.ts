import type { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import type { Profile } from "../types";

interface AuthStore {
  session: Session | null;
  profile: Profile | null;
  firstTime: boolean;
  setSession: (session: Session | null) => void;
  setProfile: (profile: Profile | null) => void;
  setFirstTime: (value: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  session: null,
  profile: null,
  firstTime: false,
  setSession: (session) => set({ session }),
  setProfile: (profile) => set({ profile }),
  setFirstTime: (firstTime) => set({ firstTime }),
  // Note: intentionally does NOT clear answer drafts here so expired sessions preserve unsaved work.
  // Explicit Sign out and account deletion call clearAllAnswerDrafts().
  logout: () => set({ session: null, profile: null, firstTime: false })
}));
