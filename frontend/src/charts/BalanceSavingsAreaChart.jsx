import { useReducedMotion } from "framer-motion";
import { TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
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

export default function BalanceSavingsAreaChart({
  data = [],
  hasTransactions = false,
  currency = "INR",
  height = 300,
}) {
  const { isDark } = useTheme();
  const shouldReduceMotion = useReducedMotion();

  if (!hasTransactions || data.length < 2) {
    return (
      <EmptyState
        icon={TrendingUp}
        variant="reports"
        title="Insufficient trend data"
        description="Add transactions across multiple days or months to visualize your balance and savings trajectory."
      />
    );
  }

  const gridColor = isDark ? "rgba(231,235,243,0.1)" : "#E7EBF3";
  const tickColor = isDark ? "#94A3B8" : "#718096";

  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="ftBalanceFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#4361EE" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#4361EE" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="ftSavingsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#13B887" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#13B887" stopOpacity={0} />
            </linearGradient>
          </defs>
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
          <Area
            type="monotone"
            dataKey="balance"
            name="Running Balance"
            stroke="#4361EE"
            strokeWidth={2.5}
            fill="url(#ftBalanceFill)"
            isAnimationActive={!shouldReduceMotion}
          />
          <Area
            type="monotone"
            dataKey="savings"
            name="Period Net Savings"
            stroke="#13B887"
            strokeWidth={2.2}
            fill="url(#ftSavingsFill)"
            isAnimationActive={!shouldReduceMotion}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
