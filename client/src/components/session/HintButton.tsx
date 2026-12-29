import { AlertTriangle, Lightbulb } from "lucide-react";
import { useSessionStore } from "../../store/sessionStore";
import { Button } from "../ui/Button";

export const HintButton = ({ hint }: { hint?: string | null }) => {
  const hintRevealed = useSessionStore((state) => state.hintRevealed);
  const revealHint = useSessionStore((state) => state.revealHint);

  if (!hint) return null;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          Using a hint reduces the max score by 10 points.
        </div>
        {!hintRevealed ? (
          <Button type="button" size="sm" variant="outline" onClick={revealHint}>
            <Lightbulb className="h-4 w-4" />
            Show hint
          </Button>
        ) : null}
      </div>
      {hintRevealed ? (
        <p className="mt-3 text-sm leading-6 text-amber-950 dark:text-amber-100">{hint}</p>
      ) : null}
    </div>
  );
};
