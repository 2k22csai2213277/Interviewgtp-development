import { Loader2, X } from "lucide-react";
import { PageWrapper } from "../layout/PageWrapper";
import { Button } from "../ui/Button";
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
  <PageWrapper className="fixed inset-0 z-[80] overflow-y-auto bg-slate-950 text-white">
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-blue-600">
          <Loader2 className="h-7 w-7 animate-spin" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-bold">Entering Zara&apos;s Interview Studio</h1>
        <p className="mt-2.5 text-sm leading-6 text-slate-400">
          Preparing your opening prompt and configuring server-side session timers.
        </p>
        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950 p-4 text-left text-sm text-slate-300">
          <div className="font-semibold text-white">
            {source === "resume" ? "Resume-grounded interview" : `Track: ${topicFilter}`}
          </div>
          <div className="mt-1 text-slate-400">
            {role} · {company} · {difficulty} · {strictness}
          </div>
        </div>
        <Button type="button" className="mt-6" variant="outline" onClick={onCancel}>
          <X className="h-4 w-4" />
          Cancel
        </Button>
      </div>
    </div>
  </PageWrapper>
);
