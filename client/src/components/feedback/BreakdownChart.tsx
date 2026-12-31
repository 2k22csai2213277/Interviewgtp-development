import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useThemeStore } from "../../store/themeStore";
import { formatTopic } from "../../lib/utils";

export const BreakdownChart = ({ data }: { data: Record<string, number> }) => {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const chartData = Object.entries(data).map(([name, value]) => ({
    name: formatTopic(name),
    value: Number(value) || 0
  }));
  const isDark = resolvedTheme === "dark";
  const maxVal = chartData.reduce((acc, item) => Math.max(acc, item.value), 0);
  const yMax = Math.max(10, Math.ceil(maxVal / 10) * 10);

  if (!chartData.length) return null;

  return (
    <div className="h-56 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
          <XAxis
            dataKey="name"
            tickLine={false}
            axisLine={false}
            interval={0}
            tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)}
            tick={{ fill: isDark ? "#A1B1CE" : "#465570", fontSize: 11 }}
          />
          <YAxis
            width={32}
            tickLine={false}
            axisLine={false}
            domain={[0, yMax]}
            tick={{ fill: isDark ? "#A1B1CE" : "#465570", fontSize: 11 }}
          />
          <Tooltip
            wrapperStyle={{ maxWidth: "calc(100% - 16px)", zIndex: 20 }}
            cursor={{ fill: isDark ? "#1D2C48" : "#EFF3F9" }}
            contentStyle={{
              backgroundColor: isDark ? "#142039" : "#FFFFFF",
              borderColor: isDark ? "#2A3A57" : "#DFE5F0",
              color: isDark ? "#F5F8FF" : "#101C36",
              borderRadius: "8px",
              fontSize: "12px"
            }}
          />
          <Bar
            dataKey="value"
            radius={[6, 6, 0, 0]}
            fill={isDark ? "#8EAFFF" : "#3158EB"}
            maxBarSize={44}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default BreakdownChart;
