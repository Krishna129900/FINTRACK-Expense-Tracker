import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";
import { ILLUSTRATIONS } from "../../assets/illustrations";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import LandingNavbar from "./LandingNavbar";
import LandingSections from "./LandingSections";
import "./landing.css";

export default function LandingPageContent() {
  const { isDark } = useTheme();
  const { isAuthenticated } = useAuth();
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      id="home"
      className={`fintrack-landing-root ${
        isDark ? "fintrack-landing-dark" : "fintrack-landing-light"
      }`}
    >
      {/* Subtle Ambient Animated Elements & Grid */}
      <div className="pointer-events-none fixed inset-0 fintrack-landing-grid-bg z-0" />
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <motion.div
          animate={
            shouldReduceMotion
              ? undefined
              : { scale: [1, 1.08, 1], opacity: [0.35, 0.55, 0.35] }
          }
          transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-[#4361EE]/15 blur-3xl"
        />
        <motion.div
          animate={
            shouldReduceMotion
              ? undefined
              : { scale: [1, 1.06, 1], opacity: [0.28, 0.48, 0.28] }
          }
          transition={{ duration: 11, repeat: Infinity, ease: "easeInOut", delay: 1.5 }}
          className="absolute top-1/4 -right-24 w-96 h-96 rounded-full bg-[#13B887]/12 blur-3xl"
        />
      </div>

      <LandingNavbar />

      {/* HERO SECTION */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left Copy Column */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 space-y-6"
          >
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold ${
                isDark
                  ? "border-[#4361EE]/40 bg-[#4361EE]/15 text-blue-200"
                  : "border-[#E7EBF3] bg-white text-[#101B3C] shadow-sm"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#13B887]" />
              <span>Personal Finance, Simplified</span>
            </div>

            <h1
              className={`text-4xl sm:text-5xl lg:text-[56px] font-extrabold tracking-tight leading-[1.08] ${
                isDark ? "text-white" : "text-[#101B3C]"
              }`}
            >
              Take Control of{" "}
              <span className="fintrack-landing-gradient-text">
                Your Money.
              </span>
            </h1>

            <p
              className={`text-base sm:text-lg leading-relaxed max-w-xl ${
                isDark ? "text-slate-300" : "text-[#718096]"
              }`}
            >
              Track expenses, manage budgets, understand your spending habits,
              and make smarter financial decisions with FINTRACK.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Link
                to={isAuthenticated ? "/dashboard" : "/register"}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue transition-all hover:-translate-y-0.5"
              >
                {isAuthenticated ? "Go to Dashboard" : "Get Started"}
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                to="/login"
                className={`inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold border transition-all hover:-translate-y-0.5 ${
                  isDark
                    ? "border-white/15 bg-[#101B3C] text-white hover:border-[#4361EE]/60"
                    : "border-[#E7EBF3] bg-white text-[#101B3C] hover:border-[#4361EE] shadow-sm"
                }`}
              >
                Login
              </Link>
            </div>

            <div
              className={`flex flex-wrap items-center gap-5 pt-2 text-xs font-medium ${
                isDark ? "text-slate-400" : "text-[#718096]"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#13B887]" />
                INR-native ledger &amp; UPI methods
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#4361EE]" />
                No bank credentials required
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#8B78F6]" />
                FIN-G AI &amp; Smart Receipt OCR
              </span>
            </div>
          </motion.div>

          {/* Right Hero Visual Column with AI 3D Wallet Illustration & Floating Fintech Cards */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 relative"
          >
            <div className="relative rounded-3xl p-3 sm:p-4 fintrack-landing-surface">
              <div className="relative rounded-2xl overflow-hidden bg-[#F5F7FC] border border-[#E7EBF3]">
                <img
                  src={ILLUSTRATIONS.heroWallet}
                  alt="3D fintech wallet with floating payment cards, emerald coins, and financial growth chart"
                  className="w-full h-auto object-cover block"
                />
              </div>

              {/* Animated Floating Card 1: Monthly Savings */}
              <div className="hidden sm:flex fintrack-landing-surface fintrack-landing-float-slow rounded-2xl px-4 py-3 items-center gap-3 absolute -bottom-5 -left-4 pointer-events-none">
                <div className="w-10 h-10 rounded-xl bg-[#13B887]/12 text-[#13B887] flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div className="leading-tight">
                  <p
                    className={`text-[11px] font-semibold ${
                      isDark ? "text-slate-400" : "text-[#718096]"
                    }`}
                  >
                    Monthly Savings
                  </p>
                  <p className="text-sm font-mono font-extrabold text-[#13B887]">
                    +₹18,450 (+14.2%)
                  </p>
                </div>
              </div>

              {/* Animated Floating Card 2: Smart Budget Card */}
              <div className="hidden sm:flex fintrack-landing-surface fintrack-landing-float-delayed rounded-2xl px-4 py-3 items-center gap-3 absolute -top-5 -right-3 pointer-events-none">
                <div className="w-10 h-10 rounded-xl bg-[#4361EE]/12 text-[#4361EE] flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div className="leading-tight">
                  <p
                    className={`text-[11px] font-semibold ${
                      isDark ? "text-slate-400" : "text-[#718096]"
                    }`}
                  >
                    Smart Budget Shield
                  </p>
                  <p
                    className={`text-xs font-bold ${
                      isDark ? "text-white" : "text-[#101B3C]"
                    }`}
                  >
                    68% On Track
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <LandingSections isDark={isDark} />
    </div>
  );
}
