import { Play, Plus } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { formatDate, formatTopic } from "../../lib/utils";
import type { PracticeSession } from "../../types";

interface ActiveSessionPromptProps {
  session: PracticeSession | null;
  startingFresh: boolean;
  onClose: () => void;
  onResume: (session: PracticeSession) => void;
  onStartFresh: () => void;
}

export const ActiveSessionPrompt = ({
  session,
  startingFresh,
  onClose,
  onResume,
  onStartFresh
}: ActiveSessionPromptProps) => {
  const topicLabel = session
    ? formatTopic(
        String(
          session.metadata?.topicLabel ??
            session.company_filter ??
            session.categories?.name ??
            session.metadata?.source ??
            "General"
        )
      )
    : "";

  return (
    <Modal open={Boolean(session)} onClose={onClose} title="Resume matching session?">
      {session ? (
        <div className="space-y-4">
          <p className="text-sm leading-6 text-muted">
            You already have an unfinished <span className="font-medium text-ink">{session.mode}</span>{" "}
            session for <span className="font-medium text-ink">{topicLabel}</span> started on{" "}
            <span className="font-medium text-ink">{formatDate(session.started_at)}</span>.
          </p>
          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" loading={startingFresh} onClick={onStartFresh}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Start fresh
            </Button>
            <Button type="button" variant="primary" onClick={() => onResume(session)}>
              <Play className="h-4 w-4" aria-hidden="true" />
              Resume session
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
