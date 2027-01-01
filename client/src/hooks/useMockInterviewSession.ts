import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { useSpeechRecognition } from "./useSpeechRecognition";
import { useZaraSpeech } from "./useZaraSpeech";
import { useMockFocusEvents } from "./useMockFocusEvents";
import { useMockLobbyConfig } from "./useMockLobbyConfig";
import {
  completeMockSessionRequest,
  extractMockStartError,
  fetchActiveMockSession,
  readActiveMockSessionId,
  saveActiveMockSessionId,
  startMockSessionRequest,
  streamMockTurnRequest,
  useBrowserOnline,
  type RestorableMockMessage
} from "../lib/mockSessionRestore";
import type { MockPhase } from "../types";

export type MockMessage = RestorableMockMessage;
export type MockStage = "lobby" | "connecting" | "active";

export const useMockInterviewSession = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const lobby = useMockLobbyConfig();
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhase] = useState<MockPhase>("intro");
  const [remainingSeconds, setRemainingSeconds] = useState(30 * 60);
  const [stage, setStage] = useState<MockStage>("lobby");
  const [restoring, setRestoring] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const isOnline = useBrowserOnline();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [currentSessionQuestionId, setCurrentSessionQuestionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MockMessage[]>([]);
  const [answer, setAnswer] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [ending, setEnding] = useState(false);
  const [muted, setMuted] = useState(false);

  const speech = useSpeechRecognition(setAnswer);
  const { speakText, stopZaraSpeech } = useZaraSpeech(muted);
  const focus = useMockFocusEvents(sessionId, stage === "active");

  const syncSessionParam = useCallback(
    (id: string | null) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set("session", id);
          else next.delete("session");
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );

  useEffect(() => {
    mountedRef.current = true;
    const cleanup = () => {
      stopZaraSpeech();
      speech.stop();
    };
    cleanup();
    window.addEventListener("beforeunload", cleanup);
    window.addEventListener("pagehide", cleanup);
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      cleanup();
      window.removeEventListener("beforeunload", cleanup);
      window.removeEventListener("pagehide", cleanup);
    };
  }, [speech.stop, stopZaraSpeech]);

  useEffect(() => {
    const resumeId = searchParams.get("session") || readActiveMockSessionId();
    if (!resumeId || sessionId || stage !== "lobby") return;
    let cancelled = false;
    setRestoring(true);
    void fetchActiveMockSession(resumeId)
      .then((restored) => {
        if (cancelled || !mountedRef.current) return;
        if (!restored) {
          if (searchParams.get("session")) syncSessionParam(null);
          return;
        }
        if (restored.role) lobby.setRole(restored.role);
        if (restored.company !== null) lobby.setCompany(restored.company);
        if (restored.topicFilter) lobby.setTopicFilter(restored.topicFilter);
        if (restored.source) lobby.setSource(restored.source);
        if (restored.strictness) lobby.setStrictness(restored.strictness);
        setSessionId(restored.id);
        setCurrentSessionQuestionId(restored.currentSessionQuestionId);
        setPhase(restored.phase);
        setRemainingSeconds(restored.remainingSeconds);
        setMessages(restored.messages);
        setStage("active");
        saveActiveMockSessionId(restored.id);
        if (!searchParams.get("session")) syncSessionParam(restored.id);
      })
      .finally(() => {
        if (!cancelled && mountedRef.current) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (stage === "connecting") {
      const id = window.setTimeout(() => {
        requestIdRef.current += 1;
        stopZaraSpeech();
        setStage("lobby");
        setStartError("The interview room took too long to open. Please try again.");
        void focus.exitFullscreen();
      }, 75_000);
      return () => window.clearTimeout(id);
    }
    if (stage === "active") {
      const id = window.setInterval(() => setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0)), 1000);
      return () => window.clearInterval(id);
    }
    return undefined;
  }, [focus.exitFullscreen, stage, stopZaraSpeech]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages.length, streaming]);

  const cancelStart = async () => {
    requestIdRef.current += 1;
    stopZaraSpeech();
    speech.stop();
    saveActiveMockSessionId(null);
    syncSessionParam(null);
    setStage("lobby");
    await focus.exitFullscreen();
  };

  const start = async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    stopZaraSpeech();
    speech.stop();
    speech.reset();
    setStartError(null);
    setConnectionError(null);
    setMessages([]);
    setSessionId(null);
    setCurrentSessionQuestionId(null);
    focus.resetEvents();
    setStage("connecting");
    void focus.enterFullscreen();

    try {
      const data = await startMockSessionRequest({
        role: lobby.role,
        company: lobby.company,
        topicFilter: lobby.source === "topic" ? lobby.topicFilter : undefined,
        resumeId: lobby.source === "resume" ? lobby.resumeId || undefined : undefined,
        difficulty: lobby.difficulty,
        strictness: lobby.strictness,
        duration: lobby.duration
      });
      if (!mountedRef.current || requestIdRef.current !== requestId) return;
      setSessionId(data.session.id);
      setCurrentSessionQuestionId(data.sessionQuestion?.id ?? null);
      setPhase(data.phase ?? "intro");
      setRemainingSeconds(data.remainingSeconds ?? lobby.duration * 60);
      setMessages([{ role: "assistant", content: data.message }]);
      setStage("active");
      saveActiveMockSessionId(data.session.id);
      syncSessionParam(data.session.id);
      speakText(data.message);
    } catch (error) {
      if (!mountedRef.current || requestIdRef.current !== requestId) return;
      const message = extractMockStartError(error);
      stopZaraSpeech();
      setStage("lobby");
      setStartError(message);
      await focus.exitFullscreen();
      toast.error(message);
    }
  };

  const endSession = async () => {
    setEnding(true);
    stopZaraSpeech();
    speech.stop();
    requestIdRef.current += 1;
    try {
      if (sessionId) {
        const data = await completeMockSessionRequest(sessionId);
        if (data.reportEmail?.status === "sent") toast.success("Mock scorecard emailed to your account");
        if (data.reportEmail?.status === "failed")
          toast.error(data.reportEmail.reason ?? "Mock report email failed");
      }
      saveActiveMockSessionId(null);
      await focus.exitFullscreen();
      if (sessionId) void navigate(`/sessions/${sessionId}/results`);
      else setStage("lobby");
    } finally {
      if (mountedRef.current) setEnding(false);
    }
  };

  const respond = async () => {
    if (!sessionId || !answer.trim() || streaming || ending) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setConnectionError("You appear to be offline. Your answer is kept below — reconnect and click Retry.");
      return;
    }
    stopZaraSpeech();
    const submittedText = answer;
    const priorTranscript = messages;
    setConnectionError(null);
    setMessages((cur) => [
      ...cur,
      { role: "user", content: submittedText },
      { role: "assistant", content: "" }
    ]);
    speech.stop();
    speech.reset();
    setAnswer("");
    setStreaming(true);

    try {
      const assistantReply = await streamMockTurnRequest({
        sessionId,
        sessionQuestionId: currentSessionQuestionId ?? undefined,
        answer: submittedText,
        onChunk: (text) =>
          setMessages((cur) => {
            const copy = [...cur];
            copy[copy.length - 1] = {
              ...copy[copy.length - 1],
              content: `${copy[copy.length - 1].content}${text}`
            };
            return copy;
          }),
        onMeta: (meta) => {
          if (meta.sessionQuestionId) setCurrentSessionQuestionId(meta.sessionQuestionId);
          if (meta.phase) setPhase(meta.phase);
          if (typeof meta.remainingSeconds === "number") setRemainingSeconds(meta.remainingSeconds);
        }
      });
      if (assistantReply.trim()) speakText(assistantReply);
    } catch (error) {
      stopZaraSpeech();
      setMessages(priorTranscript);
      setAnswer(submittedText);
      const msg = error instanceof Error ? error.message : "Connection lost while sending your answer.";
      setConnectionError(`${msg} Your answer is saved in the box below.`);
      toast.error(msg, { id: "mock-respond-error" });
    } finally {
      setStreaming(false);
    }
  };

  return {
    ...lobby,
    phase,
    remainingSeconds,
    stage,
    restoring,
    startError,
    connectionError,
    isOnline,
    messages,
    answer,
    setAnswer,
    streaming,
    ending,
    muted,
    setMuted,
    stopZaraSpeech,
    speech,
    integrityEvents: focus.events,
    isFullscreen: focus.isFullscreen,
    enterFullscreen: focus.enterFullscreen,
    exitFullscreen: focus.exitFullscreen,
    messagesEndRef,
    start,
    cancelStart,
    endSession,
    respond
  };
};
