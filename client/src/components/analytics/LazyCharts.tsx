import { Suspense, lazy } from "react";
import { Skeleton } from "../ui/Skeleton";
import type { ScoreLinePoint } from "./ScoreLineChart";
import type { TopicBarDatum } from "./TopicBarChart";

const ScoreLineChartImpl = lazy(() =>
  import("./ScoreLineChart").then((mod) => ({ default: mod.ScoreLineChart }))
);
const TopicBarChartImpl = lazy(() =>
  import("./TopicBarChart").then((mod) => ({ default: mod.TopicBarChart }))
);
const BreakdownChartImpl = lazy(() =>
  import("../feedback/BreakdownChart").then((mod) => ({ default: mod.BreakdownChart }))
);

export const LazyScoreLineChart = (props: {
  data?: ScoreLinePoint[];
  emptyMessage?: string;
  onEmptyAction?: () => void;
}) => (
  <Suspense fallback={<Skeleton className="h-64 w-full sm:h-72" />}>
    <ScoreLineChartImpl {...props} />
  </Suspense>
);

export const LazyTopicBarChart = (props: { data?: TopicBarDatum[]; onEmptyAction?: () => void }) => (
  <Suspense fallback={<Skeleton className="h-56 w-full" />}>
    <TopicBarChartImpl {...props} />
  </Suspense>
);

export const LazyBreakdownChart = (props: { data: Record<string, number> }) => (
  <Suspense fallback={<Skeleton className="h-56 w-full" />}>
    <BreakdownChartImpl {...props} />
  </Suspense>
);
