import { formatCurrency } from "../utils/formatters";

export default function ChartTooltip({
  active,
  payload,
  label,
  currency = "INR",
}) {
  if (!active || !payload || !payload.length) return null;

  return (
    <div className="rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-white/95 dark:bg-[#101B3C]/95 backdrop-blur-md px-3.5 py-2.5 shadow-fintrack-lg text-xs">
      {label && (
        <p className="font-bold text-[#101B3C] dark:text-white mb-1.5">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[#718096] dark:text-slate-300">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: entry.color || entry.payload?.fill }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-semibold text-[#101B3C] dark:text-white">
              {formatCurrency(entry.value, currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
