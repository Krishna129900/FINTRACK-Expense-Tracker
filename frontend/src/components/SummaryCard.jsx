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
      iconBg: "bg-[#4361EE]/10 border-[#4361EE]/20 text-[#4361EE]",
      topBar: "from-[#4361EE] to-[#8B78F6]",
      glow: "from-[#4361EE]/12 to-transparent",
    },
    green: {
      iconBg: "bg-[#13B887]/10 border-[#13B887]/20 text-[#13B887]",
      topBar: "from-[#13B887] to-[#4361EE]",
      glow: "from-[#13B887]/12 to-transparent",
    },
    red: {
      iconBg: "bg-rose-500/10 border-rose-500/20 text-rose-500",
      topBar: "from-rose-500 to-amber-500",
      glow: "from-rose-500/10 to-transparent",
    },
    violet: {
      iconBg: "bg-[#8B78F6]/12 border-[#8B78F6]/25 text-[#8B78F6]",
      topBar: "from-[#8B78F6] to-[#4361EE]",
      glow: "from-[#8B78F6]/12 to-transparent",
    },
  }[accent] || {
    iconBg: "bg-[#4361EE]/10 border-[#4361EE]/20 text-[#4361EE]",
    topBar: "from-[#4361EE] to-[#13B887]",
    glow: "from-[#4361EE]/12 to-transparent",
  };

  const renderBadge = () => {
    if (comparisonPct === null || comparisonPct === undefined) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#718096] dark:text-slate-400">
          <Minus className="w-3.5 h-3.5" />
          {comparisonLabel || "No prior month data"}
        </span>
      );
    }

    const isPositive = comparisonPct > 0;
    const isZero = comparisonPct === 0;
    const isGood = inverseTrend ? !isPositive : isPositive;

    const pillClass = isZero
      ? "bg-[#F5F7FC] dark:bg-white/10 text-[#718096] dark:text-slate-300"
      : isGood
      ? "bg-[#13B887]/12 text-[#0E946C] dark:text-[#13B887]"
      : "bg-rose-500/12 text-rose-600 dark:text-rose-400";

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
          <span className="text-xs text-[#718096] dark:text-slate-400">
            {comparisonLabel}
          </span>
        )}
      </div>
    );
  };

  return (
    <GlassCard hover delay={delay} className="relative overflow-hidden p-5">
      <div
        className={`pointer-events-none absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r ${accentStyles.topBar} opacity-85`}
      />
      <div
        className={`pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full bg-gradient-to-br ${accentStyles.glow} blur-2xl`}
      />

      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
            {title}
          </p>
          <div className="mt-2.5 text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#101B3C] dark:text-white">
            <AnimatedNumber value={amount} currency={currency} />
          </div>
        </div>
        <div
          className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${accentStyles.iconBg}`}
        >
          <Icon className="w-5 h-5" />
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[#E7EBF3] dark:border-white/10 flex flex-col gap-1">
        {renderBadge()}
        {subText && (
          <p className="text-[11px] text-[#718096] dark:text-slate-400">{subText}</p>
        )}
      </div>
    </GlassCard>
  );
}
