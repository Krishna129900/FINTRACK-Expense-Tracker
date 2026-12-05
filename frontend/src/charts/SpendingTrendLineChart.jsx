import { useReducedMotion } from "framer-motion";
import { LineChart as LineIcon } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import EmptyState from "../components/ui/EmptyState";
import { useTheme } from "../context/ThemeContext";
import { formatCompactCurrency } from "../utils/formatters";
import ChartTooltip from "./ChartTooltip";

export default function SpendingTrendLineChart({
  data = [],
  hasTransactions = false,
  currency = "INR",
  height = 300,
}) {
  const { isDark } = useTheme();
  const shouldReduceMotion = useReducedMotion();

  if (!hasTransactions || !data.length) {
    return (
      <EmptyState
        icon={LineIcon}
        title="No spending trend data"
        description="Your spending trajectory will appear once expenses are recorded."
      />
    );
  }

  const gridColor = isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)";
  const tickColor = isDark ? "#94A3B8" : "#475569";

  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => formatCompactCurrency(v, currency)}
            width={56}
          />
          <Tooltip content={<ChartTooltip currency={currency} />} />
          <Legend
            iconType="circle"
            iconSize={8}
            formatter={(value) => (
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {value}
              </span>
            )}
          />
          <Line
            type="monotone"
            dataKey="expenses"
            name="Spending"
            stroke="#F43F5E"
            strokeWidth={2.75}
            dot={{ r: 3.5, fill: "#F43F5E" }}
            activeDot={{ r: 6 }}
            isAnimationActive={!shouldReduceMotion}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
