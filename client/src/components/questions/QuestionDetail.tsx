import { Code2, FileText } from "lucide-react";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";

import { difficultyText, isCodingQuestion } from "../../hooks/useQuestionBank";
import { formatTopic } from "../../lib/utils";
import type { SessionMode } from "../../types";

import { useParams, useNavigate, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../../store/authStore";
import { useSession } from "../../hooks/useSession";
import { questionsService } from "../../services/questions";
import { PageContainer, PageHeader } from "../layout/PageContainer";
import { PageWrapper } from "../layout/PageWrapper";

export default function QuestionDetail() {
  const { id = "" } = useParams();
  const viewer = useAuthStore((state) => state.session?.user.id);
  const navigate = useNavigate();
  const { createSession } = useSession();
  const {
    data: question,
    isLoading,
    error
  } = useQuery({
    queryKey: ["questions", "detail", viewer, id],
    queryFn: () => questionsService.get(id),
    retry: false
  });
  if (isLoading)
    return (
      <p role="status" className="p-6">
        Loading question...
      </p>
    );
  if (error || !question)
    return (
      <div className="p-6">
        <p role="alert">This question is unavailable or requires additional access.</p>
        <Link className="underline" to="/questions">
          Open Question Bank
        </Link>
      </div>
    );
  const coding = isCodingQuestion(question);
  const onLaunch = (mode: SessionMode) => {
    if (createSession.isPending) return;
    createSession.mutate(
      { mode, questionId: question.id, questionCount: 1, difficultyFilter: question.difficulty },
      {
        onSuccess: ({ session }) => navigate(`/session/${session.id}`)
      }
    );
  };
  return (
    <PageWrapper className="bg-canvas">
      <PageContainer className="max-w-3xl space-y-5">
        <PageHeader title={question.title} />
        {createSession.isError && <p role="alert">Could not start the session. Please try again.</p>}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={coding ? "indigo" : "cyan"} className="whitespace-nowrap">
              {coding ? "Code IDE" : "Written"}
            </Badge>
            <Badge tone="gray">{question.categories?.name ?? "General"}</Badge>
            <span className={`text-xs font-semibold capitalize ${difficultyText(question.difficulty)}`}>
              {question.difficulty}
            </span>
            {(question.company_tags ?? []).map((tag) => (
              <Badge key={tag} tone="gray">
                {tag}
              </Badge>
            ))}
          </div>

          <div className="space-y-4 text-sm leading-6 text-ink">
            {(question.body ?? "")
              .replace(/\r\n/g, "\n")
              .split(/\n\n(?=Example \d+|Constraints\n)/)
              .map((block, index) => {
                const [heading, ...lines] = block.split("\n");
                if (!lines.length || !/^(Description|Example \d+|Constraints)$/.test(heading))
                  return (
                    <p key={index} className="whitespace-pre-wrap">
                      {block}
                    </p>
                  );
                return (
                  <section key={index}>
                    <h3 className="mb-1 font-semibold">{heading}</h3>
                    <div
                      className={
                        heading.startsWith("Example")
                          ? "rounded-lg bg-canvas p-3 font-mono whitespace-pre-wrap break-words"
                          : "whitespace-pre-wrap"
                      }
                    >
                      {lines.join("\n")}
                    </div>
                  </section>
                );
              })}
          </div>

          {(question.tags ?? []).length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {(question.tags ?? []).map((tag) => (
                <Badge key={tag} tone="gray">
                  {formatTopic(tag)}
                </Badge>
              ))}
            </div>
          ) : null}

          <div className="rounded-xl border border-border-default bg-surface-muted/60 p-4 text-sm leading-6 text-muted">
            <strong className="block text-ink">Reference notes</strong>
            <span className="mt-1 block">
              {question.expected_answer ?? "Upgrade to Pro to reveal the full reference answer."}
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {coding ? (
              <>
                <Button
                  type="button"
                  variant="primary"
                  loading={createSession.isPending}
                  onClick={() => onLaunch("code")}
                >
                  <Code2 className="h-4 w-4" aria-hidden="true" />
                  Solve in Code IDE
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={createSession.isPending}
                  onClick={() => onLaunch("practice")}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Practice written
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="primary"
                  loading={createSession.isPending}
                  onClick={() => onLaunch("practice")}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Practice written
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={createSession.isPending}
                  onClick={() => onLaunch("code")}
                >
                  <Code2 className="h-4 w-4" aria-hidden="true" />
                  Open in Code IDE
                </Button>
              </>
            )}
          </div>
        </div>
      </PageContainer>
    </PageWrapper>
  );
}
