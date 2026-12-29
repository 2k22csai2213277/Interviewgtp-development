import { useState } from "react";
import { Eye, Lightbulb } from "lucide-react";
import type { Evaluation } from "../../types";
import { Card, CardContent } from "../ui/Card";
import { Button } from "../ui/Button";
import { ScoreRing } from "./ScoreRing";
import { LazyBreakdownChart } from "../analytics/LazyCharts";

export const FeedbackCard = ({ evaluation, onNext }: { evaluation: Evaluation; onNext?: () => void }) => {
  const [hintVisible, setHintVisible] = useState(false);

  return (
    <Card>
      <CardContent className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[160px_1fr]">
          <div className="flex items-center justify-center">
            <ScoreRing score={evaluation.score} />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Rubric breakdown</h3>
            <LazyBreakdownChart data={evaluation.rubric_breakdown ?? {}} />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">Strengths</h4>
            <p className="mt-2 text-sm leading-6 text-emerald-950 dark:text-emerald-100">
              {evaluation.strengths}
            </p>
          </section>
          <section className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-900/60 dark:bg-red-950/30">
            <h4 className="text-sm font-semibold text-red-900 dark:text-red-300">Gaps</h4>
            <p className="mt-2 text-sm leading-6 text-red-950 dark:text-red-100">{evaluation.gaps}</p>
          </section>
        </div>

        <section>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Suggestions</h4>
          <ul className="mt-3 grid gap-2 text-sm text-slate-700 dark:text-slate-300">
            {(evaluation.suggestions ?? []).map((suggestion) => (
              <li
                key={suggestion}
                className="flex gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
              >
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                {suggestion}
              </li>
            ))}
          </ul>
        </section>

        {evaluation.model_answer_hint ? (
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Model answer hint</h4>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setHintVisible((value) => !value)}
              >
                <Eye className="h-4 w-4" />
                {hintVisible ? "Hide" : "Reveal"}
              </Button>
            </div>
            <p
              className={`mt-3 text-sm leading-6 text-slate-700 dark:text-slate-300 ${
                hintVisible ? "" : "blur-sm select-none"
              }`}
            >
              {evaluation.model_answer_hint}
            </p>
          </section>
        ) : null}

        {onNext ? (
          <div className="flex justify-end">
            <Button type="button" onClick={onNext}>
              Next question
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
};
