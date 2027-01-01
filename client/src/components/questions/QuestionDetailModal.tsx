import { Code2, FileText } from "lucide-react";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { difficultyText, isCodingQuestion } from "../../hooks/useQuestionBank";
import { formatTopic } from "../../lib/utils";
import type { Question, SessionMode } from "../../types";

interface QuestionDetailModalProps {
  question: Question | null;
  launchingId: string | null;
  creatingSession: boolean;
  onClose: () => void;
  onLaunch: (q: Question, mode: SessionMode) => void;
}

export const QuestionDetailModal = ({
  question,
  launchingId,
  creatingSession,
  onClose,
  onLaunch
}: QuestionDetailModalProps) => {
  const coding = question ? isCodingQuestion(question) : false;

  return (
    <Modal open={Boolean(question)} onClose={onClose} title={question?.title ?? "Problem"}>
      {question ? (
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
                  loading={creatingSession && launchingId === question.id}
                  onClick={() => onLaunch(question, "code")}
                >
                  <Code2 className="h-4 w-4" aria-hidden="true" />
                  Solve in Code IDE
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={creatingSession && launchingId === question.id}
                  onClick={() => onLaunch(question, "practice")}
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
                  loading={creatingSession && launchingId === question.id}
                  onClick={() => onLaunch(question, "practice")}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Practice written
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={creatingSession && launchingId === question.id}
                  onClick={() => onLaunch(question, "code")}
                >
                  <Code2 className="h-4 w-4" aria-hidden="true" />
                  Open in Code IDE
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
