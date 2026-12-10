import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useToast } from "../../context/ToastContext";

const VARIANT_STYLES = {
  success: {
    icon: CheckCircle2,
    border: "border-[#13B887]/35",
    iconColor: "text-[#13B887]",
    bg: "bg-[#13B887]/12",
  },
  error: {
    icon: XCircle,
    border: "border-rose-500/35",
    iconColor: "text-rose-500",
    bg: "bg-rose-500/12",
  },
  warning: {
    icon: AlertTriangle,
    border: "border-amber-500/35",
    iconColor: "text-amber-500",
    bg: "bg-amber-500/12",
  },
  info: {
    icon: Info,
    border: "border-[#4361EE]/35",
    iconColor: "text-[#4361EE]",
    bg: "bg-[#4361EE]/12",
  },
};

export default function ToastContainer() {
  const { toasts, dismissToast } = useToast();
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      className="fixed top-20 right-4 z-[60] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      aria-live="polite"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.type] || VARIANT_STYLES.info;
          const Icon = style.icon;

          return (
            <motion.div
              key={toast.id}
              layout
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 18, scale: 0.96 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: 40, scale: 0.95 }
              }
              transition={{ duration: shouldReduceMotion ? 0 : 0.22 }}
              className={`pointer-events-auto flex items-start gap-3 p-4 rounded-2xl border ${style.border} bg-white dark:bg-[#101B3C] shadow-fintrack-lg`}
            >
              <div className={`p-1.5 rounded-xl ${style.bg} shrink-0`}>
                <Icon className={`w-5 h-5 ${style.iconColor}`} />
              </div>
              <div className="flex-1 min-w-0">
                {toast.title && (
                  <p className="text-sm font-semibold text-[#101B3C] dark:text-white">
                    {toast.title}
                  </p>
                )}
                {toast.message && (
                  <p className="text-xs text-[#718096] dark:text-slate-300 mt-0.5 leading-relaxed">
                    {toast.message}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg text-[#718096] hover:text-[#101B3C] dark:text-slate-400 dark:hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
