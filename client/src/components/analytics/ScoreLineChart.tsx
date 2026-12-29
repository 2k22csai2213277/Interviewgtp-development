import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LineChart as LineChartIcon } from "lucide-react";
import { useThemeStore } from "../../store/themeStore";
import { EmptyState } from "../ui/EmptyState";

export interface ScoreLinePoint {
  date: string;
  score: number;
  mode?: string;
}

interface ScoreLineChartProps {
  data?: ScoreLinePoint[];
  emptyMessage?: string;
  onEmptyAction?: () => void;
}

export const ScoreLineChart = ({
  data = [],
  emptyMessage = "Complete a scored session to plot your trend.",
  onEmptyAction
}: ScoreLineChartProps) => {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const isDark = resolvedTheme === "dark";

  if (!data.length) {
    return (
      <EmptyState
        compact
        icon={LineChartIcon}
        title="No score trend yet"
        description={emptyMessage}
        {...(onEmptyAction
          ? { actionLabel: "Start practice", onAction: onEmptyAction }
          : { actionLabel: "Browse questions", actionTo: "/questions" })}
      />
    );
  }

  return (
    <div className="h-64 w-full min-w-0 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 20, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#272D2B" : "#DFDFDA"} />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={20}
            padding={{ left: 8, right: 8 }}
            tick={{ fill: isDark ? "#9AA39F" : "#4B4B45", fontSize: 11 }}
          />
          <YAxis
            width={34}
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickLine={false}
            axisLine={false}
            tick={{ fill: isDark ? "#9AA39F" : "#4B4B45", fontSize: 11 }}
          />
          <Tooltip
            wrapperStyle={{ maxWidth: "calc(100% - 16px)", zIndex: 20 }}
            formatter={(value) => [`${Number(value).toFixed(1)}%`, "Score"]}
            contentStyle={{
              backgroundColor: isDark ? "#161918" : "#FFFFFF",
              borderRadius: "8px",
              border: `1px solid ${isDark ? "#272D2B" : "#DFDFDA"}`,
              color: isDark ? "#F3F5F4" : "#181816",
              fontSize: "12px"
            }}
          />
          <Line
            type="monotone"
            dataKey="score"
            stroke={isDark ? "#78D5DF" : "#0F6E7A"}
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: isDark ? "#78D5DF" : "#0F6E7A" }}
            activeDot={{ r: 5, fill: isDark ? "#78D5DF" : "#0F6E7A" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default ScoreLineChart;
