import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import AnimatedNumber from "./ui/AnimatedNumber";
import GlassCard from "./ui/GlassCard";

export default function SummaryCard({
  title,
  amount,
  currency = "INR",
  icon: Icon,
  accent = "blue",
  comparisonPct,
  comparisonLabel,
  subText,
  inverseTrend = false,
  delay = 0,
}) {
  const accentStyles = {
    blue: {
      iconBg: "bg-blue-500/15 border-blue-500/30 text-blue-500 dark:text-blue-400",
      glow: "from-blue-500/15 to-transparent",
    },
    green: {
      iconBg:
        "bg-emerald-500/15 border-emerald-500/30 text-emerald-500 dark:text-emerald-400",
      glow: "from-emerald-500/15 to-transparent",
    },
    red: {
      iconBg: "bg-rose-500/15 border-rose-500/30 text-rose-500 dark:text-rose-400",
      glow: "from-rose-500/15 to-transparent",
    },
    violet: {
      iconBg:
        "bg-violet-500/15 border-violet-500/30 text-violet-500 dark:text-violet-400",
      glow: "from-violet-500/15 to-transparent",
    },
  }[accent] || {
    iconBg: "bg-blue-500/15 border-blue-500/30 text-blue-400",
    glow: "from-blue-500/15 to-transparent",
  };

  const renderBadge = () => {
    if (comparisonPct === null || comparisonPct === undefined) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Minus className="w-3.5 h-3.5" />
          {comparisonLabel || "No prior month data"}
        </span>
      );
    }

    const isPositive = comparisonPct > 0;
    const isZero = comparisonPct === 0;
    const isGood = inverseTrend ? !isPositive : isPositive;

    const pillClass = isZero
      ? "bg-slate-500/10 text-slate-500 dark:text-slate-400"
      : isGood
      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
      : "bg-rose-500/15 text-rose-600 dark:text-rose-400";

    return (
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs font-semibold ${pillClass}`}
        >
          {isZero ? (
            <Minus className="w-3 h-3" />
          ) : isPositive ? (
            <ArrowUpRight className="w-3.5 h-3.5" />
          ) : (
            <ArrowDownRight className="w-3.5 h-3.5" />
          )}
          {Math.abs(comparisonPct).toFixed(1)}%
        </span>
        {comparisonLabel && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {comparisonLabel}
          </span>
        )}
      </div>
    );
  };

  return (
    <GlassCard hover delay={delay} className="relative overflow-hidden p-5">
      <div
        className={`pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full bg-gradient-to-br ${accentStyles.glow} blur-2xl`}
      />

      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {title}
          </p>
          <div className="mt-2.5 text-2xl sm:text-[26px] font-extrabold tracking-tight text-slate-900 dark:text-white">
            <AnimatedNumber value={amount} currency={currency} />
          </div>
        </div>
        <div
          className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${accentStyles.iconBg}`}
        >
          <Icon className="w-5 h-5" />
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-700/40 flex flex-col gap-1">
        {renderBadge()}
        {subText && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{subText}</p>
        )}
      </div>
    </GlassCard>
  );
}
