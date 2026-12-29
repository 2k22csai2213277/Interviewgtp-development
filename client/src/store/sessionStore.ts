import { create } from "zustand";
import type { SessionMode } from "../types";

interface SessionStore {
  mode: SessionMode;
  currentQuestionIndex: number;
  elapsedSeconds: number;
  hintRevealed: boolean;
  setMode: (mode: SessionMode) => void;
  setCurrentQuestionIndex: (index: number) => void;
  tick: () => void;
  resetTimer: () => void;
  revealHint: () => void;
}

export const useSessionStore = create<SessionStore>((set) => ({
  mode: "practice",
  currentQuestionIndex: 0,
  elapsedSeconds: 0,
  hintRevealed: false,
  setMode: (mode) => set({ mode }),
  setCurrentQuestionIndex: (currentQuestionIndex) => set({ currentQuestionIndex, hintRevealed: false }),
  tick: () => set((state) => ({ elapsedSeconds: state.elapsedSeconds + 1 })),
  resetTimer: () => set({ elapsedSeconds: 0 }),
  revealHint: () => set({ hintRevealed: true })
}));
