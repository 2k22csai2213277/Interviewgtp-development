import { useMutation, useQueryClient } from "@tanstack/react-query";
import { evaluationsService } from "../services/evaluations";

export const useEvaluate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionQuestionId: string) => evaluationsService.evaluate(sessionQuestionId),
    onSuccess: (evaluation) => {
      void queryClient.invalidateQueries({ queryKey: ["evaluations", evaluation.session_question_id, {}] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    }
  });
};
