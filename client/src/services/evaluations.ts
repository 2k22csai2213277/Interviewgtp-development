import { api } from "./api";
import type { Evaluation } from "../types";

export const evaluationsService = {
  async evaluate(sessionQuestionId: string) {
    const { data } = await api.post<{ evaluation: Evaluation }>("/api/evaluate", { sessionQuestionId });
    return data.evaluation;
  }
};
