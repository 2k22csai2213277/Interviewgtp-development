import { Badge } from "../ui/Badge";
import { Card, CardContent } from "../ui/Card";
import type { Question } from "../../types";

const difficultyLabel = (difficulty: Question["difficulty"]) =>
  difficulty.charAt(0).toUpperCase() + difficulty.slice(1);

export const QuestionCard = ({ question }: { question: Question }) => (
  <Card>
    <CardContent className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {question.categories ? <Badge tone="indigo">{question.categories.name}</Badge> : null}
        <Badge
          tone={
            question.difficulty === "hard" ? "red" : question.difficulty === "medium" ? "amber" : "emerald"
          }
        >
          {difficultyLabel(question.difficulty)}
        </Badge>
        {question.company_tags?.slice(0, 2).map((company) => (
          <Badge key={company} tone="cyan">
            {company}
          </Badge>
        ))}
      </div>
      <div>
        <h1 className="font-display text-2xl font-bold text-ink">{question.title}</h1>
        {question.body ? (
          <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted">{question.body}</p>
        ) : null}
      </div>
    </CardContent>
  </Card>
);
