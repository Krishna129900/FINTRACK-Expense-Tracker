import { motion, useReducedMotion } from "framer-motion";
import {
  BarChart3,
  BookOpen,
  Coins,
  CreditCard,
  Laptop,
  PiggyBank,
  Smartphone,
  Wallet,
} from "lucide-react";

export default function StudentHeroFallback({ isDark }) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      className={`fintrack-landing-glass rounded-3xl p-6 sm:p-8 relative overflow-hidden min-h-[380px] sm:min-h-[450px] flex flex-col justify-between ${
        isDark ? "text-white" : "text-slate-900"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-blue-500/15 text-blue-500">
          <Laptop className="w-3.5 h-3.5" />
          FINTRACK Live Workspace
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-emerald-500">
          ₹24,850 Saved
        </span>
      </div>

      {/* Stylized CSS 3D Desk Showcase */}
      <div className="relative my-6 flex items-center justify-center">
        <motion.div
          animate={shouldReduceMotion ? undefined : { y: [0, -6, 0] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
          className="relative w-full max-w-sm rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-600/20 via-slate-900/80 to-emerald-500/20 p-5 text-white shadow-2xl"
        >
          <div className="flex items-center justify-between text-xs text-slate-300 mb-3">
            <span>Student Pocket Balance</span>
            <span className="text-emerald-400 font-semibold">+18% saved</span>
          </div>
          <p className="text-3xl font-extrabold font-mono">₹12,450</p>
          <div className="grid grid-cols-4 gap-2 mt-5 items-end h-20">
            {[45, 72, 58, 92].map((h, i) => (
              <div
                key={i}
                style={{ height: `${h}%` }}
                className={`rounded-t-lg ${
                  i % 2 === 0
                    ? "bg-gradient-to-t from-blue-600 to-cyan-400"
                    : "bg-gradient-to-t from-emerald-600 to-emerald-400"
                }`}
              />
            ))}
          </div>
        </motion.div>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px] font-medium">
        {[
          { icon: Wallet, label: "Wallet" },
          { icon: Coins, label: "Coins" },
          { icon: CreditCard, label: "Cards" },
          { icon: PiggyBank, label: "Savings Jar" },
          { icon: Smartphone, label: "UPI Sync" },
          { icon: BookOpen, label: "Books" },
        ].map(({ icon: Icon, label }) => (
          <div
            key={label}
            className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl border ${
              isDark
                ? "border-slate-700/60 bg-slate-900/50 text-slate-300"
                : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            <Icon className="w-4 h-4 text-blue-500" />
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
