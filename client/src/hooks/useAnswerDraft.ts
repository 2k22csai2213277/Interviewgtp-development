import { useCallback, useEffect, useRef, useState } from "react";
import { clearAnswerDraft, readAnswerDraft, writeAnswerDraft, type AnswerDraft } from "../lib/answerDrafts";

interface UseAnswerDraftParams {
  userId: string | null | undefined;
  sessionId: string | null | undefined;
  questionId: string | null | undefined;
  serverWrittenAnswer: string;
  serverCodeAnswer: string;
}

interface HydratedScope {
  userId: string | null | undefined;
  sessionId: string;
  questionId: string;
}

export const useAnswerDraft = ({
  userId,
  sessionId,
  questionId,
  serverWrittenAnswer,
  serverCodeAnswer
}: UseAnswerDraftParams) => {
  const [writtenAnswer, setWrittenAnswerState] = useState(serverWrittenAnswer);
  const [codeAnswer, setCodeAnswerState] = useState(serverCodeAnswer);
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [conflictedDraft, setConflictedDraft] = useState<AnswerDraft | null>(null);

  const hydratedScopeRef = useRef<HydratedScope | null>(null);
  const userEditedRef = useRef(false);
  const latestRef = useRef({
    userId,
    sessionId,
    questionId,
    serverWrittenAnswer,
    serverCodeAnswer,
    writtenAnswer: serverWrittenAnswer,
    codeAnswer: serverCodeAnswer
  });

  latestRef.current = {
    userId,
    sessionId,
    questionId,
    serverWrittenAnswer,
    serverCodeAnswer,
    writtenAnswer,
    codeAnswer
  };

  const persistNow = useCallback((nextWritten: string, nextCode: string): boolean => {
    const current = latestRef.current;
    if (!current.userId || !current.sessionId || !current.questionId) {
      setDraftSaved(false);
      return false;
    }
    const matchesServer =
      nextWritten === current.serverWrittenAnswer && nextCode === current.serverCodeAnswer;
    if (matchesServer) {
      clearAnswerDraft(current.userId, current.sessionId, current.questionId);
      setDraftSaved(false);
      return false;
    }
    const saved = writeAnswerDraft(current.userId, current.sessionId, current.questionId, {
      writtenAnswer: nextWritten,
      codeAnswer: nextCode,
      baseWrittenAnswer: current.serverWrittenAnswer,
      baseCodeAnswer: current.serverCodeAnswer
    });
    setDraftSaved(saved);
    return saved;
  }, []);

  // Reset and hydrate whenever the active question changes (or userId arrives before edits).
  useEffect(() => {
    if (!sessionId || !questionId) {
      hydratedScopeRef.current = null;
      userEditedRef.current = false;
      setWrittenAnswerState("");
      setCodeAnswerState("");
      setDraftRestored(false);
      setDraftSaved(false);
      setConflictedDraft(null);
      return;
    }

    const prev = hydratedScopeRef.current;
    const sameQuestion = prev?.sessionId === sessionId && prev?.questionId === questionId;

    if (!sameQuestion) {
      userEditedRef.current = false;
    } else if (prev?.userId === userId || userEditedRef.current) {
      return;
    }

    const draft = readAnswerDraft(userId, sessionId, questionId);
    const hasDiffFromServer = Boolean(
      draft && (draft.writtenAnswer !== serverWrittenAnswer || draft.codeAnswer !== serverCodeAnswer)
    );

    if (draft && hasDiffFromServer) {
      const hasBaseSnapshot = draft.baseWrittenAnswer !== undefined || draft.baseCodeAnswer !== undefined;
      const serverChanged = hasBaseSnapshot
        ? (draft.baseWrittenAnswer ?? "") !== serverWrittenAnswer ||
          (draft.baseCodeAnswer ?? "") !== serverCodeAnswer
        : Boolean(serverWrittenAnswer.trim() || serverCodeAnswer.trim());

      if (serverChanged) {
        // Server has a newer/different saved answer (e.g. from another device).
        // Do NOT silently overwrite it — keep the server answer visible and offer the choice.
        setWrittenAnswerState(serverWrittenAnswer);
        setCodeAnswerState(serverCodeAnswer);
        setDraftRestored(false);
        setDraftSaved(false);
        setConflictedDraft(draft);
      } else {
        setWrittenAnswerState(draft.writtenAnswer);
        setCodeAnswerState(draft.codeAnswer);
        setDraftRestored(true);
        setDraftSaved(true);
        setConflictedDraft(null);
      }
    } else {
      if (draft) {
        clearAnswerDraft(userId, sessionId, questionId);
      }
      setWrittenAnswerState(serverWrittenAnswer);
      setCodeAnswerState(serverCodeAnswer);
      setDraftRestored(false);
      setDraftSaved(false);
      setConflictedDraft(null);
    }

    hydratedScopeRef.current = { userId, sessionId, questionId };
  }, [questionId, serverCodeAnswer, serverWrittenAnswer, sessionId, userId]);

  const setWrittenAnswer = useCallback(
    (value: string) => {
      userEditedRef.current = true;
      setConflictedDraft(null);
      setWrittenAnswerState(value);
      persistNow(value, latestRef.current.codeAnswer);
    },
    [persistNow]
  );

  const setCodeAnswer = useCallback(
    (value: string) => {
      userEditedRef.current = true;
      setConflictedDraft(null);
      setCodeAnswerState(value);
      persistNow(latestRef.current.writtenAnswer, value);
    },
    [persistNow]
  );

  const isDirty = writtenAnswer !== serverWrittenAnswer || codeAnswer !== serverCodeAnswer;

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const current = latestRef.current;
      persistNow(current.writtenAnswer, current.codeAnswer);
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty, persistNow]);

  const clearDraft = useCallback(() => {
    const current = latestRef.current;
    clearAnswerDraft(current.userId, current.sessionId, current.questionId);
    setDraftRestored(false);
    setDraftSaved(false);
    setConflictedDraft(null);
    userEditedRef.current = false;
  }, []);

  const discardDraft = useCallback(() => {
    const current = latestRef.current;
    clearAnswerDraft(current.userId, current.sessionId, current.questionId);
    setWrittenAnswerState(current.serverWrittenAnswer);
    setCodeAnswerState(current.serverCodeAnswer);
    setDraftRestored(false);
    setDraftSaved(false);
    setConflictedDraft(null);
    userEditedRef.current = false;
  }, []);

  const keepServerAnswer = useCallback(() => {
    discardDraft();
  }, [discardDraft]);

  const applyConflictedDraft = useCallback(() => {
    if (!conflictedDraft) return;
    userEditedRef.current = true;
    setWrittenAnswerState(conflictedDraft.writtenAnswer);
    setCodeAnswerState(conflictedDraft.codeAnswer);
    setConflictedDraft(null);
    setDraftRestored(true);
    persistNow(conflictedDraft.writtenAnswer, conflictedDraft.codeAnswer);
  }, [conflictedDraft, persistNow]);

  const resetToEmpty = useCallback(() => {
    setWrittenAnswerState("");
    setCodeAnswerState("");
    setDraftRestored(false);
    setDraftSaved(false);
    setConflictedDraft(null);
    userEditedRef.current = false;
    hydratedScopeRef.current = null;
  }, []);

  return {
    writtenAnswer,
    setWrittenAnswer,
    codeAnswer,
    setCodeAnswer,
    draftRestored,
    draftSaved,
    conflictedDraft,
    isDirty,
    clearDraft,
    discardDraft,
    keepServerAnswer,
    applyConflictedDraft,
    resetToEmpty
  };
};
