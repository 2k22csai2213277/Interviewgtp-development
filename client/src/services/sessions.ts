import { api } from "./api";
import type { Difficulty, PracticeSession, SessionMode, SessionQuestion } from "../types";

export interface CreateSessionInput {
  mode: SessionMode;
  questionId?: string;
  categoryId?: string;
  difficultyFilter?: Difficulty;
  topicFilter?: string;
  resumeId?: string;
  questionCount: number;
  companyFilter?: string;
}

export const sessionsService = {
  async create(input: CreateSessionInput) {
    const { data } = await api.post<{
      session: PracticeSession;
      firstQuestion: SessionQuestion;
      sessionQuestions: SessionQuestion[];
    }>("/api/sessions", input);
    return data;
  },

  async get(id: string) {
    const { data } = await api.get<{ session: PracticeSession }>(`/api/sessions/${id}`);
    return data.session;
  },

  async answer(
    sessionId: string,
    input: {
      questionId: string;
      userAnswer?: string;
      voiceTranscript?: string;
      codeAnswer?: string;
      timeSpent: number;
      hintsUsed: number;
    }
  ) {
    const { data } = await api.post<{ sessionQuestion: SessionQuestion }>(
      `/api/sessions/${sessionId}/answer`,
      input
    );
    return data.sessionQuestion;
  },

  async complete(id: string) {
    const { data } = await api.patch<{ session: PracticeSession }>(`/api/sessions/${id}/complete`);
    return data.session;
  },

  async results(id: string) {
    const { data } = await api.get<{ session: PracticeSession }>(`/api/sessions/${id}/results`);
    return data.session;
  },

  async retryScorecard(id: string) {
    const { data } = await api.post<{ sessionId: string; scorecardStatus: string }>(
      `/api/sessions/${id}/scorecard/retry`
    );
    return data;
  },

  async history(cursor = 0, limit = 20) {
    const { data } = await api.get<{ sessions: PracticeSession[]; nextCursor: number | null; total: number }>(
      "/api/sessions",
      { params: { cursor, limit } }
    );
    return data;
  },

  async findActiveMatch(params: { mode: SessionMode; topicFilter?: string; companyFilter?: string }) {
    const { data } = await api.get<{ session: PracticeSession | null }>("/api/sessions/active-match", {
      params: {
        mode: params.mode,
        topicFilter: params.topicFilter || undefined,
        companyFilter: params.companyFilter || undefined
      },
      showToast: false
    });
    return data.session;
  },

  async abandon(id: string) {
    const { data } = await api.patch<{ session: PracticeSession }>(`/api/sessions/${id}/abandon`);
    return data.session;
  }
};
