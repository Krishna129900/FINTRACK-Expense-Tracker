import { useReducedMotion } from "framer-motion";
import { BarChart3 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import EmptyState from "../components/ui/EmptyState";
import { useTheme } from "../context/ThemeContext";
import { formatCompactCurrency } from "../utils/formatters";
import ChartTooltip from "./ChartTooltip";

export default function IncomeExpenseBarChart({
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
        icon={BarChart3}
        variant="reports"
        title="No income or expense data"
        description="Log transactions to compare income against expenses over time."
      />
    );
  }

  const gridColor = isDark ? "rgba(231,235,243,0.1)" : "#E7EBF3";
  const tickColor = isDark ? "#94A3B8" : "#718096";

  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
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
              <span className="text-xs text-[#718096] dark:text-slate-300">
                {value}
              </span>
            )}
          />
          <Bar
            dataKey="income"
            name="Income"
            fill="#13B887"
            radius={[6, 6, 0, 0]}
            maxBarSize={34}
            isAnimationActive={!shouldReduceMotion}
          />
          <Bar
            dataKey="expenses"
            name="Expenses"
            fill="#4361EE"
            radius={[6, 6, 0, 0]}
            maxBarSize={34}
            isAnimationActive={!shouldReduceMotion}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
