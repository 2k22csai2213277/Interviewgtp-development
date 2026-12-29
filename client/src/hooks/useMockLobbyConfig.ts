import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { questionsService } from "../services/questions";
import { resumesService } from "../services/resumes";
import type { MockStrictness } from "../types";

export const useMockLobbyConfig = () => {
  const queryClient = useQueryClient();
  const [role, setRole] = useState("Software Engineer");
  const [company, setCompany] = useState("Google");
  const [difficulty, setDifficulty] = useState("medium");
  const [strictness, setStrictness] = useState<MockStrictness>("standard");
  const [duration, setDuration] = useState(30);
  const [source, setSource] = useState<"topic" | "resume">("topic");
  const [topicFilter, setTopicFilter] = useState("system-design");
  const [resumeId, setResumeId] = useState("");
  const [resumeAiConsent, setResumeAiConsent] = useState(false);

  const topicsQuery = useQuery({
    queryKey: ["questions", "topics", {}],
    queryFn: questionsService.topics,
    staleTime: 5 * 60_000
  });
  const resumesQuery = useQuery({
    queryKey: ["resumes", "list", {}],
    queryFn: resumesService.list,
    staleTime: 60_000
  });
  const uploadResume = useMutation({
    mutationFn: (file: File) => resumesService.upload(file, resumeAiConsent),
    onSuccess: async (resume) => {
      setResumeId(resume.id);
      setSource("resume");
      await queryClient.invalidateQueries({ queryKey: ["resumes", "list", {}] });
    }
  });

  return {
    role,
    setRole,
    company,
    setCompany,
    difficulty,
    setDifficulty,
    strictness,
    setStrictness,
    duration,
    setDuration,
    source,
    setSource,
    topicFilter,
    setTopicFilter,
    resumeId,
    setResumeId,
    resumeAiConsent,
    setResumeAiConsent,
    topicsQuery,
    resumesQuery,
    uploadResume
  };
};
