import { supabase } from "./client";

export const getSessionForUser = async (sessionId: string, userId: string) =>
  supabase.from("sessions").select("*").eq("id", sessionId).eq("user_id", userId).single();

export const getSessionWithDetails = async (sessionId: string, userId: string) => {
  const result = await supabase
    .from("sessions")
    .select("*, session_questions(*, questions(*, categories(name, slug, color, icon)), evaluations(*))")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .single();

  if (result.data && Array.isArray((result.data as { session_questions?: unknown[] }).session_questions)) {
    const row = result.data as {
      session_questions: Array<Record<string, unknown>>;
    };
    row.session_questions = row.session_questions.map((sq) => ({
      ...sq,
      evaluations: Array.isArray(sq.evaluations) ? sq.evaluations : sq.evaluations ? [sq.evaluations] : []
    }));
  }

  return result;
};
