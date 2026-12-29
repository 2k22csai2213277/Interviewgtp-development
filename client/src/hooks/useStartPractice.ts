import { useCallback, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSession } from "./useSession";
import { sessionsService, type CreateSessionInput } from "../services/sessions";
import type { PracticeSession } from "../types";

/**
 * Shared launcher that guards against double-clicks and checks whether the user
 * already has an active session matching mode + topic + company before creating a new one.
 */
export const useStartPractice = () => {
  const navigate = useNavigate();
  const { createSession } = useSession();
  const inFlightRef = useRef(false);
  const [checking, setChecking] = useState(false);
  const [pendingMatch, setPendingMatch] = useState<{
    session: PracticeSession;
    input: CreateSessionInput;
  } | null>(null);

  const launchFresh = useCallback(
    (input: CreateSessionInput) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      createSession.mutate(input, {
        onSuccess: ({ session }) => {
          setPendingMatch(null);
          void navigate(`/session/${session.id}`);
        },
        onSettled: () => {
          inFlightRef.current = false;
        }
      });
    },
    [createSession, navigate]
  );

  const requestStart = useCallback(
    async (input: CreateSessionInput) => {
      if (inFlightRef.current) return;

      // Resume-backed sessions don't match by topic/company alone; skip reuse lookup.
      if (input.resumeId || input.questionId) {
        launchFresh(input);
        return;
      }

      inFlightRef.current = true;
      setChecking(true);
      try {
        const match = await sessionsService.findActiveMatch({
          mode: input.mode,
          topicFilter: input.topicFilter,
          companyFilter: input.companyFilter
        });
        if (match) {
          setPendingMatch({ session: match, input });
          inFlightRef.current = false;
          setChecking(false);
          return;
        }
      } catch {
        // Fall through to creating a new session if match check fails transiently.
      }

      setChecking(false);
      createSession.mutate(input, {
        onSuccess: ({ session }) => {
          void navigate(`/session/${session.id}`);
        },
        onSettled: () => {
          inFlightRef.current = false;
        }
      });
    },
    [createSession, launchFresh, navigate]
  );

  const resumeMatch = useCallback(
    (session: PracticeSession) => {
      setPendingMatch(null);
      void navigate(session.mode === "mock" ? "/mock" : `/session/${session.id}`);
    },
    [navigate]
  );

  const startFreshFromPrompt = useCallback(() => {
    if (!pendingMatch) return;
    launchFresh(pendingMatch.input);
  }, [launchFresh, pendingMatch]);

  const dismissPrompt = useCallback(() => {
    setPendingMatch(null);
  }, []);

  return {
    requestStart,
    isBusy: checking || createSession.isPending,
    pendingSession: pendingMatch?.session ?? null,
    resumeMatch,
    startFreshFromPrompt,
    dismissPrompt
  };
};
