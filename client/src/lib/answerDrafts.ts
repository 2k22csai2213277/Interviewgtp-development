export const ANSWER_DRAFT_PREFIX = "interviewgpt:draft:";
export const VOICE_DRAFT_PREFIX = "interviewgpt:voice-draft:";
export const VOICE_LAST_Q_PREFIX = "interviewgpt:voice-last-q:";

export interface AnswerDraft {
  writtenAnswer: string;
  codeAnswer: string;
  baseWrittenAnswer?: string;
  baseCodeAnswer?: string;
  updatedAt: string;
}

const getStorage = (): Storage | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

export const getAnswerDraftKey = (userId: string, sessionId: string, questionId: string): string =>
  `${ANSWER_DRAFT_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(sessionId)}:${encodeURIComponent(questionId)}`;

export const readAnswerDraft = (
  userId: string | null | undefined,
  sessionId: string | null | undefined,
  questionId: string | null | undefined
): AnswerDraft | null => {
  if (!userId || !sessionId || !questionId) return null;
  const storage = getStorage();
  if (!storage) return null;

  const key = getAnswerDraftKey(userId, sessionId, questionId);
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AnswerDraft> | null;
    if (
      !parsed ||
      typeof parsed.writtenAnswer !== "string" ||
      typeof parsed.codeAnswer !== "string" ||
      typeof parsed.updatedAt !== "string"
    ) {
      storage.removeItem(key);
      return null;
    }
    return {
      writtenAnswer: parsed.writtenAnswer,
      codeAnswer: parsed.codeAnswer,
      baseWrittenAnswer: typeof parsed.baseWrittenAnswer === "string" ? parsed.baseWrittenAnswer : undefined,
      baseCodeAnswer: typeof parsed.baseCodeAnswer === "string" ? parsed.baseCodeAnswer : undefined,
      updatedAt: parsed.updatedAt
    };
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage cleanup errors in restricted browser contexts.
    }
    return null;
  }
};

/**
 * Persists a draft answer in localStorage.
 * Returns `true` only if the draft was actually written to storage; `false` if cleared, skipped, or failed.
 */
export const writeAnswerDraft = (
  userId: string | null | undefined,
  sessionId: string | null | undefined,
  questionId: string | null | undefined,
  draft: {
    writtenAnswer: string;
    codeAnswer: string;
    baseWrittenAnswer?: string;
    baseCodeAnswer?: string;
  }
): boolean => {
  if (!userId || !sessionId || !questionId) return false;
  const storage = getStorage();
  if (!storage) return false;

  const key = getAnswerDraftKey(userId, sessionId, questionId);
  try {
    if (!draft.writtenAnswer.trim() && !draft.codeAnswer.trim()) {
      storage.removeItem(key);
      return false;
    }
    const payload: AnswerDraft = {
      writtenAnswer: draft.writtenAnswer,
      codeAnswer: draft.codeAnswer,
      baseWrittenAnswer: draft.baseWrittenAnswer,
      baseCodeAnswer: draft.baseCodeAnswer,
      updatedAt: new Date().toISOString()
    };
    storage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    // Ignore quota / private-mode storage failures so typing still works.
    return false;
  }
};

export const clearAnswerDraft = (
  userId: string | null | undefined,
  sessionId: string | null | undefined,
  questionId: string | null | undefined
): void => {
  if (!userId || !sessionId || !questionId) return;
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(getAnswerDraftKey(userId, sessionId, questionId));
  } catch {
    // Ignore storage removal failures.
  }
};

export const clearAllAnswerDrafts = (): void => {
  const storage = getStorage();
  if (!storage) return;
  try {
    const keysToRemove: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(ANSWER_DRAFT_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage iteration failures.
  }
};

export const clearAllVoiceDrafts = (): void => {
  const storage = getStorage();
  if (!storage) return;
  try {
    const keysToRemove: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(VOICE_DRAFT_PREFIX) || key?.startsWith(VOICE_LAST_Q_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage iteration failures.
  }
};
