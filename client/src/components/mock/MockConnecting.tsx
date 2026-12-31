import { X } from "lucide-react";
import { PageWrapper } from "../layout/PageWrapper";
import { Button } from "../ui/Button";
import { VoiceMark } from "../ui/VoiceMark";
import type { MockStrictness } from "../../types";

interface MockConnectingProps {
  source: "topic" | "resume";
  topicFilter: string;
  role: string;
  company: string;
  difficulty: string;
  strictness: MockStrictness;
  onCancel: () => void;
}

export const MockConnecting = ({
  source,
  topicFilter,
  role,
  company,
  difficulty,
  strictness,
  onCancel
}: MockConnectingProps) => (
  <PageWrapper
    className="fixed inset-0 z-[80] overflow-y-auto bg-canvas text-ink"
    style={{
      backgroundImage: "radial-gradient(ellipse at 20% 0%, rgba(49, 88, 235, 0.12), transparent 62%)"
    }}
  >
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-lg rounded-[24px] border border-border-default bg-surface p-8 text-center shadow-elevated">
        <div className="mx-auto flex justify-center">
          <VoiceMark size={112} state="speaking" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-semibold tracking-[-0.03em] text-ink">
          Entering Zara&apos;s Interview Studio
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-muted">
          Preparing your opening prompt and configuring server-side session timers.
        </p>
        <div className="mt-6 rounded-[14px] border border-border-default bg-canvas p-4 text-left text-sm text-muted">
          <div className="font-semibold text-ink">
            {source === "resume" ? "Resume-grounded interview" : `Track: ${topicFilter}`}
          </div>
          <div className="mt-1 capitalize text-subtle">
            {role} · {company} · {difficulty} · {strictness}
          </div>
        </div>
        <Button type="button" className="mt-6" variant="outline" onClick={onCancel}>
          <X className="h-4 w-4" aria-hidden="true" />
          Cancel
        </Button>
      </div>
    </div>
  </PageWrapper>
);
