import { motion, useReducedMotion } from "framer-motion";
import { Inbox } from "lucide-react";
import { ILLUSTRATIONS } from "../../assets/illustrations";

const VARIANT_ILLUSTRATIONS = {
  transactions: {
    src: ILLUSTRATIONS.emptyTransactions,
    alt: "No transactions illustration",
  },
  budgets: {
    src: ILLUSTRATIONS.emptyBudgets,
    alt: "No budgets illustration",
  },
  reports: {
    src: ILLUSTRATIONS.emptyReports,
    alt: "No reports illustration",
  },
  search: {
    src: ILLUSTRATIONS.emptySearch,
    alt: "No search results illustration",
  },
};

export default function EmptyState({
  icon: Icon = Inbox,
  variant,
  title = "No data yet",
  description = "Records will appear here once you start tracking your finances.",
  actionLabel,
  onAction,
}) {
  const shouldReduceMotion = useReducedMotion();
  const illustration = variant ? VARIANT_ILLUSTRATIONS[variant] : null;

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center justify-center text-center py-10 px-6"
    >
      {illustration ? (
        <div className="relative mb-4 w-32 h-32 rounded-3xl bg-[#F5F7FC] border border-[#E7EBF3] dark:border-white/15 overflow-hidden shadow-sm">
          <img
            src={illustration.src}
            alt={illustration.alt}
            loading="lazy"
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <div className="relative mb-4">
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-[#4361EE]/20 to-[#13B887]/20 blur-xl" />
          <div className="relative w-16 h-16 rounded-2xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#16244C] flex items-center justify-center">
            <Icon className="w-8 h-8 text-[#4361EE]" />
          </div>
        </div>
      )}
      <h3 className="text-base font-bold text-[#101B3C] dark:text-white">
        {title}
      </h3>
      <p className="text-sm text-[#718096] dark:text-slate-400 max-w-sm mt-1.5 leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <motion.button
          type="button"
          whileHover={shouldReduceMotion ? undefined : { scale: 1.02, y: -1 }}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
          onClick={onAction}
          className="mt-5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue transition-all"
        >
          {actionLabel}
        </motion.button>
      )}
    </motion.div>
  );
}
