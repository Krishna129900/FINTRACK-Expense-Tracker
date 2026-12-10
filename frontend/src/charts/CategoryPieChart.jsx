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
        variant="transactions"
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
            innerRadius="54%"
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
                <div className="rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-white/95 dark:bg-[#101B3C]/95 backdrop-blur-md px-3.5 py-2.5 shadow-fintrack-lg text-xs">
                  <p className="font-bold text-[#101B3C] dark:text-white">
                    {item.category}
                  </p>
                  <p className="font-mono font-semibold text-[#4361EE] mt-1">
                    {formatCurrency(item.amount, currency)} ({item.percentage}%)
                  </p>
                  <p className="text-[#718096] dark:text-slate-400 mt-0.5">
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
              <span className="text-xs text-[#718096] dark:text-slate-300">
                {value}
              </span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
