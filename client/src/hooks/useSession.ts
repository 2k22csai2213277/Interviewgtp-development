import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionsService, type CreateSessionInput } from "../services/sessions";

export const useSession = (id?: string) => {
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: ["sessions", id ?? "current", {}],
    enabled: Boolean(id),
    queryFn: () => sessionsService.get(id as string)
  });

  const createSession = useMutation({
    mutationFn: (input: CreateSessionInput) => sessionsService.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sessions"] })
  });

  const answer = useMutation({
    mutationFn: (input: {
      sessionId: string;
      questionId: string;
      userAnswer?: string;
      voiceTranscript?: string;
      codeAnswer?: string;
      timeSpent: number;
      hintsUsed: number;
    }) => {
      const { sessionId, ...payload } = input;
      return sessionsService.answer(sessionId, payload);
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: ["sessions", input.sessionId, {}] });
      return { input };
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["sessions", variables.sessionId, {}] });
    }
  });

  return { sessionQuery, createSession, answer };
};
