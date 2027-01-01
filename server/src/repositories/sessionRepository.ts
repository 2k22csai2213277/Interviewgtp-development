import { supabase } from "../services/supabase/client";
import { getSessionWithDetails } from "../services/supabase/sessions";

export const findOwnedSession = async (sessionId: string, userId: string) =>
  supabase.from("sessions").select("*").eq("id", sessionId).eq("user_id", userId).single();

export const findOwnedSessionWithDetails = async (sessionId: string, userId: string) =>
  getSessionWithDetails(sessionId, userId);

export const listOwnedSessions = async (userId: string, limit: number, cursor: number) =>
  supabase
    .from("sessions")
    .select("*, categories(name, slug, color)", { count: "exact" })
    .eq("user_id", userId)
    .order("started_at", { ascending: false })
    .range(cursor, cursor + limit - 1);

export const findActiveMatchingSession = async (
  userId: string,
  criteria: {
    mode: string;
    topicFilter: string | null;
    companyFilter: string | null;
    resumeId?: string | null;
  }
) => {
  const { data, error } = await supabase
    .from("sessions")
    .select("*, categories(name, slug, color)")
    .eq("user_id", userId)
    .eq("status", "active")
    .eq("mode", criteria.mode)
    .order("started_at", { ascending: false })
    .limit(20);

  if (error || !Array.isArray(data)) {
    return { data: null, error };
  }

  const normalize = (value: unknown) => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim().toLowerCase();
    return trimmed ? trimmed : null;
  };

  const wantTopic = normalize(criteria.topicFilter);
  const wantCompany = normalize(criteria.companyFilter);
  const wantResumeId = normalize(criteria.resumeId ?? null);

  const match = data.find((row) => {
    const metadata = (row.metadata ?? {}) as Record<string, unknown>;
    const rowTopic = normalize(metadata.topicFilter);
    const rowCompany = normalize(row.company_filter);
    const rowResumeId = normalize(metadata.resumeId);
    return rowTopic === wantTopic && rowCompany === wantCompany && rowResumeId === wantResumeId;
  });

  return { data: match ?? null, error: null };
};

export const abandonOwnedSession = async (sessionId: string, userId: string) =>
  supabase
    .from("sessions")
    .update({ status: "abandoned" })
    .eq("id", sessionId)
    .eq("user_id", userId)
    .eq("status", "active")
    .select("*")
    .maybeSingle();

export const createOwnedSessionWithQuestions = async (
  userId: string,
  input: {
    mode: string;
    category_id: string | null;
    difficulty_filter: string | null;
    question_count: number;
    company_filter: string | null;
    metadata: Record<string, unknown>;
    question_ids: string[];
  }
) => {
  const { data, error } = await supabase.rpc("create_session_with_questions", {
    p_user_id: userId,
    p_mode: input.mode,
    p_category_id: input.category_id,
    p_difficulty_filter: input.difficulty_filter,
    p_question_count: input.question_count,
    p_company_filter: input.company_filter,
    p_metadata: input.metadata,
    p_question_ids: input.question_ids
  });

  if (error || !data) {
    return { session: null, sessionQuestions: [] as Array<Record<string, unknown>>, error };
  }

  const parsed = data as {
    session?: Record<string, unknown>;
    session_questions?: Array<Record<string, unknown>>;
  };
  return {
    session: parsed.session ?? null,
    sessionQuestions: parsed.session_questions ?? [],
    error: null
  };
};

export const insertOwnedSession = async (
  userId: string,
  input: {
    mode: string;
    category_id: string | null;
    difficulty_filter: string | null;
    question_count: number;
    company_filter: string | null;
    metadata: Record<string, unknown>;
  }
) =>
  supabase
    .from("sessions")
    .insert({ user_id: userId, ...input })
    .select("*")
    .single();

export const attachQuestionsToOwnedSession = async (
  sessionId: string,
  userId: string,
  rows: Array<{ question_id: string; order_index: number }>
) => {
  const { data: session, error: ownerError } = await findOwnedSession(sessionId, userId);
  if (ownerError || !session) return { data: null, error: ownerError ?? new Error("Session not found") };

  return supabase
    .from("session_questions")
    .insert(rows.map((row) => ({ ...row, session_id: sessionId })))
    .select("*, questions(*, categories(name, slug, color, icon))");
};

export const findOwnedSessionQuestionByQuestionId = async (
  sessionId: string,
  questionId: string,
  userId: string
) => {
  const { data: session, error: ownerError } = await findOwnedSession(sessionId, userId);
  if (ownerError || !session) return { data: null, error: ownerError };

  return supabase
    .from("session_questions")
    .select("*")
    .eq("session_id", sessionId)
    .eq("question_id", questionId)
    .maybeSingle();
};

export const findOwnedMockSessionQuestion = async (
  sessionId: string,
  userId: string,
  sessionQuestionId?: string
) => {
  const { data: session, error: ownerError } = await findOwnedSession(sessionId, userId);
  if (ownerError || !session) return { data: null, error: ownerError };

  const query = supabase.from("session_questions").select("*, questions(*)").eq("session_id", sessionId);

  const result = await (sessionQuestionId
    ? query.eq("id", sessionQuestionId).single()
    : query.order("order_index", { ascending: false }).limit(1).single());
  const question = result.data?.questions as
    { is_resume_question?: boolean; owner_user_id?: string } | undefined;
  return question?.is_resume_question && question.owner_user_id !== userId
    ? { ...result, data: null }
    : result;
};

export const getOwnedSessionQuestionIds = async (sessionId: string, userId: string) => {
  const { data: session, error: ownerError } = await findOwnedSession(sessionId, userId);
  if (ownerError || !session) {
    return { owned: false as const, session: null, ids: [] as string[], error: ownerError };
  }

  const { data, error } = await supabase.from("session_questions").select("id").eq("session_id", sessionId);

  if (error) {
    return { owned: true as const, session, ids: [] as string[], error };
  }

  return {
    owned: true as const,
    session,
    ids: (data ?? []).map((row) => String(row.id)),
    error: null
  };
};

export const saveOwnedSessionQuestionAnswer = async (
  sessionId: string,
  userId: string,
  existingId: string | undefined,
  payload: {
    question_id: string;
    user_answer: string | null;
    voice_transcript: string | null;
    code_answer: string | null;
    time_spent_secs: number;
    hints_used: number;
    submitted_at: string;
    order_index: number;
  }
) => {
  const { data: session, error: ownerError } = await findOwnedSession(sessionId, userId);
  if (ownerError || !session) return { data: null, error: ownerError ?? new Error("Session not found") };

  const query = existingId
    ? supabase.from("session_questions").update(payload).eq("id", existingId).eq("session_id", sessionId)
    : supabase.from("session_questions").insert({ ...payload, session_id: sessionId });

  return query.select("*").single();
};

export const completeOwnedSession = async (
  sessionId: string,
  userId: string,
  overallScore: number | null,
  metadataPatch?: Record<string, unknown>
) => {
  const patch: Record<string, unknown> = {
    status: "completed",
    overall_score: overallScore,
    completed_at: new Date().toISOString()
  };
  if (metadataPatch) {
    patch.metadata = metadataPatch;
  }

  return supabase
    .from("sessions")
    .update(patch)
    .eq("id", sessionId)
    .eq("user_id", userId)
    .eq("status", "active")
    .select("*")
    .maybeSingle();
};

export const updateOwnedSession = async (sessionId: string, userId: string, patch: Record<string, unknown>) =>
  supabase.from("sessions").update(patch).eq("id", sessionId).eq("user_id", userId).select("*").single();

export const getNextMockOrderIndex = async (sessionId: string, userId: string) => {
  const { data: session } = await findOwnedSession(sessionId, userId);
  if (!session) return 1;
  const { data } = await supabase
    .from("session_questions")
    .select("order_index")
    .eq("session_id", sessionId)
    .order("order_index", { ascending: false })
    .limit(1);
  return Number(data?.[0]?.order_index ?? 0) + 1;
};

export const listOwnedMockMessages = async (sessionId: string, userId: string, limit = 24) => {
  const { data: session, error: ownerError } = await findOwnedSession(sessionId, userId);
  if (ownerError || !session)
    return { data: [] as Array<{ role: "assistant" | "user"; content: string }>, error: ownerError };

  const { data, error } = await supabase
    .from("mock_messages")
    .select("role, content")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .order("turn_index", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(limit);

  return {
    data: Array.isArray(data)
      ? (data.map((m) => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: String(m.content ?? "")
        })) as Array<{ role: "assistant" | "user"; content: string }>)
      : [],
    error
  };
};

export const appendOwnedMockMessages = async (
  sessionId: string,
  userId: string,
  messages: Array<{ role: "assistant" | "user"; content: string; turnIndex: number }>
) => {
  if (!messages.length) return { error: null };
  const { error } = await supabase.from("mock_messages").insert(
    messages.map((m) => ({
      session_id: sessionId,
      user_id: userId,
      role: m.role,
      content: m.content.slice(0, 10_000),
      turn_index: m.turnIndex
    }))
  );
  return { error };
};

export const getOwnedSessionScores = async (sessionId: string, userId: string) => {
  const { data: session } = await findOwnedSession(sessionId, userId);
  if (!session) return [] as number[];
  const { data } = await supabase
    .from("session_questions")
    .select("evaluations(score,status)")
    .eq("session_id", sessionId);

  return (
    data
      ?.flatMap((row) =>
        Array.isArray(row.evaluations) ? row.evaluations : row.evaluations ? [row.evaluations] : []
      )
      .filter((evaluation) => evaluation.status === "completed" && evaluation.score !== null)
      .map((evaluation) => Number(evaluation.score))
      .filter(Number.isFinite) ?? []
  );
};
