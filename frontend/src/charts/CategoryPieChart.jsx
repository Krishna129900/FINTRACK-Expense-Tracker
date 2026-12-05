import { useReducedMotion } from "framer-motion";
import { PieChart as PieIcon } from "lucide-react";
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import EmptyState from "../components/ui/EmptyState";
import { getCategoryColor } from "../utils/categories";
import { formatCurrency } from "../utils/formatters";

export default function CategoryPieChart({
  data = [],
  currency = "INR",
  height = 300,
}) {
  const shouldReduceMotion = useReducedMotion();

  if (!data || data.length === 0) {
    return (
      <EmptyState
        icon={PieIcon}
        title="No expense distribution yet"
        description="Add expense transactions in this date range to view your category breakdown."
      />
    );
  }

  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="amount"
            nameKey="category"
            cx="50%"
            cy="46%"
            innerRadius="52%"
            outerRadius="78%"
            paddingAngle={3}
            isAnimationActive={!shouldReduceMotion}
          >
            {data.map((entry, index) => (
              <Cell
                key={entry.category}
                fill={getCategoryColor(entry.category, index)}
                stroke="transparent"
              />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const item = payload[0].payload;
              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-[#0B1220]/95 backdrop-blur-md px-3.5 py-2.5 shadow-xl text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {item.category}
                  </p>
                  <p className="font-mono font-semibold text-blue-500 mt-1">
                    {formatCurrency(item.amount, currency)} ({item.percentage}%)
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.count} transaction{item.count === 1 ? "" : "s"}
                  </p>
                </div>
              );
            }}
          />
          <Legend
            verticalAlign="bottom"
            iconType="circle"
            iconSize={8}
            formatter={(value) => (
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {value}
              </span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
