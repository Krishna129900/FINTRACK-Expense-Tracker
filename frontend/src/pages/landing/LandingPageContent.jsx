import { lazy, Suspense } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Sparkles, TrendingUp, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { useTheme } from "../../context/ThemeContext";
import LandingNavbar from "./LandingNavbar";
import LandingSections from "./LandingSections";
import StudentHeroFallback from "./StudentHeroFallback";
import "./landing.css";

const StudentFinanceScene = lazy(() => import("./StudentFinanceScene"));

export default function LandingPageContent() {
  const { isDark } = useTheme();
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      id="home"
      className={`fintrack-landing-root ${
        isDark ? "fintrack-landing-dark" : "fintrack-landing-light"
      }`}
    >
      {/* Subtle Scoped Grid Overlay */}
      <div className="pointer-events-none fixed inset-0 fintrack-landing-grid-bg z-0" />

      <LandingNavbar />

      {/* 1. PREMIUM 3D HERO SECTION */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-16 lg:pt-16 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Side */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-5 space-y-6"
          >
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] font-bold tracking-wider uppercase ${
                isDark
                  ? "border-blue-500/40 bg-blue-500/15 text-blue-300"
                  : "border-blue-300 bg-blue-50 text-blue-700"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
              SMART FINANCE MANAGEMENT FOR STUDENTS
            </div>

            <h1
              className={`text-4xl sm:text-5xl lg:text-[56px] font-extrabold tracking-tight leading-[1.08] ${
                isDark ? "text-white" : "text-slate-900"
              }`}
            >
              Your Money.
              <br />
              Your Future.
              <br />
              <span className="fintrack-landing-gradient-text">
                Your FINTRACK.
              </span>
            </h1>

            <p
              className={`text-base sm:text-lg leading-relaxed max-w-xl ${
                isDark ? "text-slate-300" : "text-slate-600"
              }`}
            >
              Manage your pocket money, track daily expenses, control your
              budget, and build smarter financial habits — all in one place.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold bg-gradient-to-r from-blue-600 to-emerald-500 text-white shadow-lg shadow-blue-600/30 hover:opacity-95 transition-all"
              >
                Start Tracking
                <ArrowRight className="w-4 h-4" />
              </Link>

              <a
                href="#features"
                className={`inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold border transition-transform duration-150 hover:-translate-y-0.5 ${
                  isDark
                    ? "border-slate-700 bg-slate-900/60 text-white hover:border-blue-500/50"
                    : "border-slate-300 bg-white text-slate-900 hover:border-blue-500 shadow-sm"
                }`}
              >
                Explore Features
              </a>
            </div>

            <p
              className={`text-xs font-medium tracking-wide ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              Designed for Students. Built for Smarter Spending.
            </p>
          </motion.div>

          {/* Right Side: Interactive 3D College Student & Financial Objects */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="lg:col-span-7 relative"
          >
            <div className="relative">
              {shouldReduceMotion ? (
                <StudentHeroFallback isDark={isDark} />
              ) : (
                <Suspense fallback={<StudentHeroFallback isDark={isDark} />}>
                  <StudentFinanceScene isDark={isDark} />
                </Suspense>
              )}

              {/* Floating Glass Highlight Chips */}
              <div className="hidden sm:flex fintrack-landing-glass fintrack-landing-float-slow rounded-2xl px-4 py-2.5 items-center gap-2.5 absolute bottom-5 left-3 pointer-events-none">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-500 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="leading-tight">
                  <p
                    className={`text-[11px] font-bold ${
                      isDark ? "text-slate-100" : "text-slate-900"
                    }`}
                  >
                    Pocket Money Saved
                  </p>
                  <p
                    className={`text-xs font-mono font-bold ${
                      isDark ? "text-emerald-400" : "text-emerald-600"
                    }`}
                  >
                    +₹4,200 this month
                  </p>
                </div>
              </div>

              <div className="hidden sm:flex fintrack-landing-glass fintrack-landing-float-slow rounded-2xl px-4 py-2.5 items-center gap-2.5 absolute top-5 right-3 pointer-events-none">
                <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-500 flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="leading-tight">
                  <p
                    className={`text-[11px] font-bold ${
                      isDark ? "text-slate-100" : "text-slate-900"
                    }`}
                  >
                    Drag to Rotate 3D
                  </p>
                  <p
                    className={`text-[11px] font-semibold ${
                      isDark ? "text-blue-400" : "text-blue-600"
                    }`}
                  >
                    Interactive Desk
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
