import { motion, useReducedMotion } from "framer-motion";
import { Inbox } from "lucide-react";

export default function EmptyState({
  icon: Icon = Inbox,
  title = "No data yet",
  description = "Records will appear here once you start tracking your finances.",
  actionLabel,
  onAction,
}) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center justify-center text-center py-12 px-6"
    >
      <div className="relative mb-4">
        <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-blue-500/25 to-emerald-500/25 blur-xl" />
        <div className="relative w-16 h-16 rounded-2xl border border-slate-200 dark:border-slate-700/60 bg-slate-100/90 dark:bg-slate-800/70 flex items-center justify-center">
          <Icon className="w-8 h-8 text-blue-500 dark:text-blue-400" />
        </div>
      </div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
        {title}
      </h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mt-1.5 leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <motion.button
          type="button"
          whileHover={shouldReduceMotion ? undefined : { scale: 1.02 }}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
          onClick={onAction}
          className="mt-5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-emerald-500 text-white shadow-glow-blue transition-all"
        >
          {actionLabel}
        </motion.button>
      )}
    </motion.div>
  );
}
