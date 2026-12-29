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
            tick={{ fill: isDark ? "#9AA39F" : "#4B4B45", fontSize: 11 }}
          />
          <YAxis
            width={32}
            tickLine={false}
            axisLine={false}
            domain={[0, yMax]}
            tick={{ fill: isDark ? "#9AA39F" : "#4B4B45", fontSize: 11 }}
          />
          <Tooltip
            wrapperStyle={{ maxWidth: "calc(100% - 16px)", zIndex: 20 }}
            cursor={{ fill: isDark ? "#1F2422" : "#EFEFED" }}
            contentStyle={{
              backgroundColor: isDark ? "#161918" : "#FFFFFF",
              borderColor: isDark ? "#272D2B" : "#DFDFDA",
              color: isDark ? "#F3F5F4" : "#181816",
              borderRadius: "8px",
              fontSize: "12px"
            }}
          />
          <Bar
            dataKey="value"
            radius={[6, 6, 0, 0]}
            fill={isDark ? "#78D5DF" : "#0F6E7A"}
            maxBarSize={44}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default BreakdownChart;
