import { motion, useReducedMotion } from "framer-motion";
import logoMark from "../../assets/fintrack-mark.png";

export default function LoadingSpinner({ label = "Loading FINTRACK..." }) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div className="min-h-[260px] flex flex-col items-center justify-center gap-4 p-6">
      <div className="relative flex items-center justify-center">
        <motion.div
          animate={shouldReduceMotion ? undefined : { rotate: 360 }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
          className="w-16 h-16 rounded-2xl border-2 border-[#4361EE]/20 border-t-[#4361EE] border-r-[#13B887]"
        />
        <div className="absolute w-10 h-10 rounded-xl overflow-hidden shadow-glow-blue border border-[#E7EBF3] dark:border-white/25 bg-[#EAEDF1]">
          <img
            src={logoMark}
            alt="FINTRACK"
            className="w-full h-full object-cover"
          />
        </div>
      </div>
      <p className="text-sm font-medium text-[#718096] dark:text-slate-400">
        {label}
      </p>
    </div>
  );
}
