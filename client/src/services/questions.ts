import { api } from "./api";
import type { Difficulty, Question } from "../types";

export type QuestionSort = "newest" | "difficulty" | "avg" | "attempted";

export interface QuestionListMeta {
  hasCompanies: boolean;
  hasScores: boolean;
}

export interface QuestionFilters {
  scope?: "resume";
  section?: "coding" | "written";
  category?: string;
  difficulty?: Difficulty;
  company?: string;
  topic?: string;
  edition?: string;
  search?: string;
  sort?: QuestionSort;
  limit?: number;
  cursor?: number;
}

export interface TopicOption {
  label: string;
  value: string;
  aliases?: string[];
  categorySlug?: string;
}

export interface EditionStatus {
  currentYear: number;
  editionTag: string;
  count: number;
  autoUpdatesAnnually: boolean;
}

export const questionsService = {
  async list(filters: QuestionFilters = {}) {
    const { data } = await api.get<{
      questions: Question[];
      nextCursor: number | null;
      total: number;
      meta?: QuestionListMeta;
    }>("/api/questions", { params: filters });
    return data;
  },

  async get(id: string) {
    const { data } = await api.get<{ question: Question }>(`/api/questions/${id}`);
    return data.question;
  },

  async daily() {
    const { data } = await api.get<{ questions: Question[] }>("/api/questions/daily");
    return data.questions;
  },

  async review() {
    const { data } = await api.get<{ questions: Question[] }>("/api/questions/review");
    return data.questions;
  },

  async topics() {
    const { data } = await api.get<{ topics: TopicOption[] }>("/api/questions/topics");
    return data.topics;
  },

  async edition() {
    const { data } = await api.get<{ edition: EditionStatus }>("/api/questions/edition");
    return data.edition;
  }
};
