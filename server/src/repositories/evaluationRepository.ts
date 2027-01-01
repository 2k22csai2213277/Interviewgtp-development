import { supabase } from "../services/supabase/client";

export const findOwnedSessionQuestionForEvaluation = async (sessionQuestionId: string, userId: string) =>
  supabase
    .from("session_questions")
    .select("*, questions(*), sessions!inner(user_id)")
    .eq("id", sessionQuestionId)
    .eq("sessions.user_id", userId)
    .single()
    .then((result) => {
      const question = result.data?.questions as
        { is_resume_question?: boolean; owner_user_id?: string } | undefined;
      return question?.is_resume_question && question.owner_user_id !== userId
        ? { ...result, data: null }
        : result;
    });

export const findCompletedEvaluationForSessionQuestion = async (sessionQuestionId: string, userId: string) =>
  supabase
    .from("evaluations")
    .select("*")
    .eq("session_question_id", sessionQuestionId)
    .eq("user_id", userId)
    .eq("status", "completed")
    .maybeSingle();

export const listCompletedEvaluationsForSessionQuestions = async (
  sessionQuestionIds: string[],
  userId: string
) => {
  if (!sessionQuestionIds.length) {
    return { data: [] as Array<{ score: number | null }>, error: null };
  }
  return supabase
    .from("evaluations")
    .select("score")
    .eq("user_id", userId)
    .in("session_question_id", sessionQuestionIds)
    .eq("status", "completed");
};

export const clearEvaluationsForSessionQuestion = async (sessionQuestionId: string, userId: string) =>
  supabase.from("evaluations").delete().eq("session_question_id", sessionQuestionId).eq("user_id", userId);
