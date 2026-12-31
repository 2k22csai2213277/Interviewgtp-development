import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { useThemeStore } from "../../store/themeStore";
import { formatTopic } from "../../lib/utils";
import { EmptyState } from "../ui/EmptyState";

export interface TopicBarDatum {
  topic: string;
  mastery: number;
  attempts?: number;
}

interface TopicBarChartProps {
  data?: TopicBarDatum[];
  onEmptyAction?: () => void;
}

const truncateLabel = (value: string, maxLen: number): string =>
  value.length > maxLen ? `${value.slice(0, maxLen - 1)}…` : value;

const useIsNarrow = (breakpoint = 480) => {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < breakpoint : false
  );
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < breakpoint);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [breakpoint]);
  return narrow;
};

export const TopicBarChart = ({ data = [], onEmptyAction }: TopicBarChartProps) => {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const isDark = resolvedTheme === "dark";
  const isNarrow = useIsNarrow(480);

  if (!data.length) {
    return (
      <EmptyState
        compact
        icon={BarChart3}
        title="No topic scores yet"
        description="Complete at least one evaluated answer to measure topic mastery."
        {...(onEmptyAction
          ? { actionLabel: "Start practice", onAction: onEmptyAction }
          : { actionLabel: "Browse questions", actionTo: "/questions" })}
      />
    );
  }

  const chartData = data.map((item) => ({
    ...item,
    label: formatTopic(item.topic),
    mastery: Math.max(0, Math.min(100, Number(item.mastery ?? 0)))
  }));

  const height = Math.max(152, chartData.length * 36 + 36);
  const yAxisWidth = isNarrow ? 104 : 148;
  const maxChars = isNarrow ? 12 : 20;

  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 6, right: 16, left: 0, bottom: 6 }}
          barCategoryGap="24%"
        >
          <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke={isDark ? "#2A3A57" : "#DFE5F0"} />
          <XAxis
            type="number"
            domain={[0, 100]}
            ticks={isNarrow ? [0, 50, 100] : [0, 25, 50, 75, 100]}
            tickFormatter={(v) => `${v}%`}
            tickLine={false}
            axisLine={false}
            tick={{ fill: isDark ? "#A1B1CE" : "#465570", fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={yAxisWidth}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: string) => truncateLabel(value, maxChars)}
            tick={{ fill: isDark ? "#C3CEE2" : "#465570", fontSize: isNarrow ? 11 : 12 }}
          />
          <Tooltip
            wrapperStyle={{ maxWidth: "calc(100% - 16px)", zIndex: 20 }}
            cursor={{ fill: isDark ? "#1D2C48" : "#EFF3F9" }}
            formatter={(value) => [`${Number(value).toFixed(1)}%`, "Mastery"]}
            labelFormatter={(label) => String(label)}
            contentStyle={{
              backgroundColor: isDark ? "#142039" : "#FFFFFF",
              borderRadius: "8px",
              border: `1px solid ${isDark ? "#2A3A57" : "#DFE5F0"}`,
              color: isDark ? "#F5F8FF" : "#101C36",
              fontSize: "12px"
            }}
          />
          <Bar
            dataKey="mastery"
            name="Mastery (%)"
            fill={isDark ? "#8EAFFF" : "#3158EB"}
            radius={[0, 6, 6, 0]}
            barSize={isNarrow ? 16 : 20}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default TopicBarChart;
