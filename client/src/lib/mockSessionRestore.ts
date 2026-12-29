import { useEffect, useState } from "react";
import { api, streamPost } from "../services/api";
import type { MockPhase, MockStrictness } from "../types";

export interface RestorableMockMessage {
  role: "assistant" | "user";
  content: string;
}

export interface RestorableMockReport {
  id: string;
  status: string;
  started_at?: string;
  metadata?: Record<string, unknown>;
  session_questions?: Array<{ id: string; order_index?: number }>;
}

const ACTIVE_SESSION_KEY = "interviewgpt:active-mock-session";

export const saveActiveMockSessionId = (id: string | null) => {
  try {
    if (id) window.sessionStorage.setItem(ACTIVE_SESSION_KEY, id);
    else window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Ignore storage errors.
  }
};

export const readActiveMockSessionId = (): string | null => {
  try {
    return window.sessionStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
};

export const parseRestorableMockReport = (report: RestorableMockReport) => {
  const meta = report.metadata ?? {};
  const durationMins = Number(meta.duration ?? 30);
  const startedMs = report.started_at ? new Date(report.started_at).getTime() : NaN;
  const remainingSeconds = Number.isFinite(startedMs)
    ? Math.max(0, Math.floor((startedMs + durationMins * 60_000 - Date.now()) / 1000))
    : durationMins * 60;

  const rawTranscript = Array.isArray(meta.transcript) ? meta.transcript : [];
  const messages: RestorableMockMessage[] = rawTranscript
    .filter((m): m is { role?: string; content?: string } => Boolean(m && typeof m === "object"))
    .map((m) => ({
      role: (m.role === "user" ? "user" : "assistant") as "assistant" | "user",
      content: String(m.content ?? "")
    }))
    .filter((m) => m.content.length > 0);

  const sqs = [...(report.session_questions ?? [])].sort(
    (a, b) => Number(a.order_index ?? 0) - Number(b.order_index ?? 0)
  );

  const strictness =
    meta.strictness === "friendly" || meta.strictness === "standard" || meta.strictness === "ruthless"
      ? (meta.strictness as MockStrictness)
      : null;

  return {
    role: typeof meta.role === "string" && meta.role ? meta.role : null,
    company: typeof meta.company === "string" ? meta.company : null,
    topicFilter: typeof meta.topicFilter === "string" && meta.topicFilter ? meta.topicFilter : null,
    source: (meta.source === "resume" || meta.source === "topic" ? meta.source : null) as
      "resume" | "topic" | null,
    strictness,
    phase: ((meta.phase as MockPhase) || "intro") as MockPhase,
    remainingSeconds,
    messages,
    currentSessionQuestionId: sqs[sqs.length - 1]?.id ?? null
  };
};

export const fetchActiveMockSession = async (resumeId: string) => {
  try {
    const { data } = await api.get<{ report: RestorableMockReport }>(`/api/mock/${resumeId}/report`, {
      showToast: false
    });
    const report = data?.report;
    if (!report || report.status !== "active") {
      saveActiveMockSessionId(null);
      return null;
    }
    return { id: report.id, ...parseRestorableMockReport(report) };
  } catch {
    saveActiveMockSessionId(null);
    return null;
  }
};

export const extractMockStartError = (error: unknown) => {
  if (error && typeof error === "object" && "response" in error) {
    return String(
      (error as { response?: { data?: { error?: string } } }).response?.data?.error ??
        "Unable to start interview"
    );
  }
  return error instanceof Error ? error.message : "Unable to start interview";
};

export const startMockSessionRequest = async (payload: {
  role: string;
  company: string;
  topicFilter?: string;
  resumeId?: string;
  difficulty: string;
  strictness: string;
  duration: number;
}) => {
  const { data } = await api.post<{
    session: { id: string };
    sessionQuestion: { id: string } | null;
    phase?: MockPhase;
    remainingSeconds?: number;
    message: string;
  }>("/api/mock/start", payload);
  return data;
};

export const completeMockSessionRequest = async (sessionId: string) => {
  type CompleteRes = {
    reportEmail?: { status: "sent" | "skipped" | "failed" | "queued"; reason?: string };
  };
  const { data } = await api
    .patch<CompleteRes>(`/api/sessions/${sessionId}/complete`)
    .catch((): { data: CompleteRes } => ({ data: {} }));
  return data;
};

export const streamMockTurnRequest = async (input: {
  sessionId: string;
  sessionQuestionId?: string;
  answer: string;
  onChunk: (text: string) => void;
  onMeta: (meta: { sessionQuestionId?: string; phase?: MockPhase; remainingSeconds?: number }) => void;
}) => {
  let reply = "";
  await streamPost(
    "/api/mock/respond",
    {
      mockSessionId: input.sessionId,
      sessionQuestionId: input.sessionQuestionId,
      answer: input.answer
    },
    (text) => {
      reply += text;
      input.onChunk(text);
    },
    undefined,
    (event, data) => {
      if (event === "meta") {
        input.onMeta(data as { sessionQuestionId?: string; phase?: MockPhase; remainingSeconds?: number });
      }
    }
  );
  return reply;
};

export const useBrowserOnline = () => {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);
  return isOnline;
};
