import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Lock,
  Mic,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import finGLogo from "../../assets/fin-g-logo.png";
import fintrackMark from "../../assets/fintrack-mark.png";
import { ILLUSTRATIONS } from "../../assets/illustrations";
import { useAuth } from "../../context/AuthContext";

gsap.registerPlugin(ScrollTrigger);

const FEATURES = [
  {
    icon: Wallet,
    title: "Expense & Income Tracking",
    desc: "Record UPI, cards, net banking, and cash entries in seconds with live balance recalculation.",
    color: "bg-[#4361EE]/10 text-[#4361EE]",
  },
  {
    icon: PiggyBank,
    title: "Smart Monthly Budgets",
    desc: "Set overall and category spending limits with automatic alerts at 75%, 90%, and 100%.",
    color: "bg-[#13B887]/10 text-[#13B887]",
  },
  {
    icon: BarChart3,
    title: "Interactive Analytics",
    desc: "Compare income vs expenses, category share, and running savings trajectories with Recharts.",
    color: "bg-[#8B78F6]/12 text-[#8B78F6]",
  },
  {
    icon: Camera,
    title: "AI Receipt & QR Scanner",
    desc: "Snap receipts, upload PDFs, paste invoice URLs, or scan UPI QR codes to prefill transactions.",
    color: "bg-[#4361EE]/10 text-[#4361EE]",
  },
  {
    icon: FileSpreadsheet,
    title: "Reports & Clean CSV Export",
    desc: "Generate daily, weekly, monthly, or custom financial summaries and export safe CSV files.",
    color: "bg-[#13B887]/10 text-[#13B887]",
  },
  {
    icon: Sparkles,
    title: "FIN-G AI Action Assistant",
    desc: "Chat or speak in English, Hindi, or Hinglish to log entries and query insights with confirmation.",
    color: "bg-[#8B78F6]/12 text-[#8B78F6]",
  },
];

const HOW_STEPS = [
  {
    num: "01",
    icon: UserPlus,
    title: "Create Your Account",
    desc: "Sign up in seconds. Your transactions, budgets, and reports stay privately isolated to your account.",
    visual: ILLUSTRATIONS.authSecurity,
    alt: "Account security illustration",
  },
  {
    num: "02",
    icon: CreditCard,
    title: "Log or Scan Expenses",
    desc: "Enter transactions manually, scan paper bills with OCR + QR, or simply tell FIN-G what you spent.",
    visual: ILLUSTRATIONS.expenseManagement,
    alt: "Expense management illustration",
  },
  {
    num: "03",
    icon: TrendingUp,
    title: "Plan Budgets & Grow Savings",
    desc: "Monitor category burn rates early, stay under budget thresholds, and watch your savings climb.",
    visual: ILLUSTRATIONS.budgetPlanning,
    alt: "Budget planning illustration",
  },
];

export default function LandingSections({ isDark }) {
  const shouldReduceMotion = useReducedMotion();
  const { isAuthenticated } = useAuth();
  const sectionsRef = useRef(null);

  useEffect(() => {
    if (shouldReduceMotion || !sectionsRef.current) return;

    const ctx = gsap.context(() => {
      gsap.utils.toArray(".fintrack-landing-reveal").forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0, y: 24 },
          {
            opacity: 1,
            y: 0,
            duration: 0.6,
            ease: "power2.out",
            scrollTrigger: {
              trigger: el,
              start: "top 86%",
              once: true,
            },
          }
        );
      });
    }, sectionsRef);

    return () => ctx.revert();
  }, [shouldReduceMotion]);

  const headingText = isDark ? "text-white" : "text-[#101B3C]";
  const mutedText = isDark ? "text-slate-400" : "text-[#718096]";
  const innerCardBg = isDark
    ? "bg-[#0A1128]/75 border-white/10"
    : "bg-[#F5F7FC] border-[#E7EBF3]";

  return (
    <div ref={sectionsRef} className="relative z-10">
      {/* FEATURES */}
      <section
        id="features"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20"
      >
        <div className="text-center max-w-2xl mx-auto mb-14 fintrack-landing-reveal">
          <span className="text-xs font-bold uppercase tracking-widest text-[#4361EE]">
            Core Capabilities
          </span>
          <h2
            className={`text-3xl sm:text-4xl font-extrabold mt-2 tracking-tight ${headingText}`}
          >
            Everything Needed for Modern Money Management
          </h2>
          <p className={`text-sm sm:text-base mt-3 leading-relaxed ${mutedText}`}>
            Designed for clarity and speed — track daily cashflow, stay inside
            monthly budgets, and review clean analytics without spreadsheets.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="fintrack-landing-surface fintrack-landing-card-hover fintrack-landing-reveal rounded-2xl p-6"
              >
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center mb-5 ${feat.color}`}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className={`text-lg font-bold ${headingText}`}>
                  {feat.title}
                </h3>
                <p className={`text-sm mt-2 leading-relaxed ${mutedText}`}>
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section
        id="how-it-works"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <div className="fintrack-landing-surface fintrack-landing-reveal rounded-3xl p-7 sm:p-12">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-widest text-[#13B887]">
              How It Works
            </span>
            <h2
              className={`text-3xl sm:text-4xl font-extrabold mt-2 tracking-tight ${headingText}`}
            >
              Three Steps to Financial Clarity
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            {HOW_STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.num}
                  className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${innerCardBg}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="w-11 h-11 rounded-xl bg-[#4361EE]/12 text-[#4361EE] flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span
                        className={`text-2xl font-extrabold font-mono ${
                          isDark ? "text-slate-600" : "text-[#CBD5E1]"
                        }`}
                      >
                        {st.num}
                      </span>
                    </div>
                    <h3 className={`text-base font-bold ${headingText}`}>
                      {st.title}
                    </h3>
                    <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                      {st.desc}
                    </p>
                  </div>
                  <div className="rounded-xl overflow-hidden border border-[#E7EBF3] bg-[#F5F7FC] aspect-[4/3]">
                    <img
                      src={st.visual}
                      alt={st.alt}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* DASHBOARD PREVIEW */}
      <section
        id="dashboard-preview"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <div className="text-center max-w-2xl mx-auto mb-12 fintrack-landing-reveal">
          <span className="text-xs font-bold uppercase tracking-widest text-[#4361EE]">
            Dashboard Preview
          </span>
          <h2
            className={`text-3xl sm:text-4xl font-extrabold mt-2 tracking-tight ${headingText}`}
          >
            Real-Time Visibility Into Every Rupee
          </h2>
          <p className={`text-sm sm:text-base mt-3 ${mutedText}`}>
            Balance KPIs, interactive Recharts cashflow graphs, and threshold
            progress bars unified in one clean workspace.
          </p>
        </div>

        <div className="fintrack-landing-surface fintrack-landing-reveal rounded-3xl p-5 sm:p-8 space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Total Balance", val: "₹48,250", badge: "+12.4% vs last mo", color: "text-[#4361EE]" },
              { label: "Total Income", val: "₹65,000", badge: "Salary + Freelance", color: "text-[#13B887]" },
              { label: "Total Expenses", val: "₹16,750", badge: "33.5% of budget", color: "text-rose-500" },
              { label: "Monthly Savings", val: "₹28,450", badge: "43.8% savings rate", color: "text-[#8B78F6]" },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className={`rounded-2xl p-4 border ${innerCardBg}`}
              >
                <p className={`text-xs font-semibold ${mutedText}`}>{kpi.label}</p>
                <p
                  className={`text-xl sm:text-2xl font-extrabold font-mono mt-1.5 ${headingText}`}
                >
                  {kpi.val}
                </p>
                <span className={`inline-block mt-2 text-[11px] font-semibold ${kpi.color}`}>
                  {kpi.badge}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className={`lg:col-span-7 rounded-2xl border p-5 flex flex-col justify-between ${innerCardBg}`}>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <span className={`text-sm font-bold ${headingText}`}>
                    Income vs Expense Flow
                  </span>
                  <p className={`text-xs ${mutedText}`}>
                    6-month financial overview
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#13B887]/12 text-[#13B887]">
                  Live Sync
                </span>
              </div>
              <div className="flex items-end justify-between gap-3 h-40 pt-2">
                {[
                  { m: "Jul", inc: 68, exp: 42 },
                  { m: "Aug", inc: 74, exp: 48 },
                  { m: "Sep", inc: 72, exp: 39 },
                  { m: "Oct", inc: 86, exp: 52 },
                  { m: "Nov", inc: 90, exp: 44 },
                  { m: "Dec", inc: 96, exp: 40 },
                ].map((bar) => (
                  <div
                    key={bar.m}
                    className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                  >
                    <div className="w-full flex items-end justify-center gap-1.5 h-full">
                      <div
                        style={{ height: `${bar.inc}%` }}
                        className="w-3 sm:w-4 rounded-t-md bg-[#13B887]"
                      />
                      <div
                        style={{ height: `${bar.exp}%` }}
                        className="w-3 sm:w-4 rounded-t-md bg-[#4361EE]"
                      />
                    </div>
                    <span className={`text-[11px] font-medium ${mutedText}`}>{bar.m}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`lg:col-span-5 rounded-2xl border p-5 flex flex-col justify-between gap-4 ${innerCardBg}`}>
              <div className="flex items-center justify-between">
                <div>
                  <span className={`text-sm font-bold ${headingText}`}>
                    Visual Analytics Suite
                  </span>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    Category splits &amp; savings trends
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#8B78F6]/15 text-[#8B78F6]">
                  4 Chart Views
                </span>
              </div>
              <div className="rounded-xl overflow-hidden border border-[#E7EBF3] bg-[#F5F7FC] aspect-[4/3]">
                <img
                  src={ILLUSTRATIONS.analyticsCharts}
                  alt="3D financial analytics charts illustration"
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FIN-G INTRODUCTION */}
      <section
        id="fin-g"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <div className="fintrack-landing-surface fintrack-landing-reveal rounded-3xl p-7 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="flex items-center gap-3">
              {/* Preserve existing FIN-G asset unchanged */}
              <div className="w-12 h-12 rounded-2xl overflow-hidden border border-[#E7EBF3] dark:border-white/20 bg-[#EAEDF1] shadow-md shrink-0">
                <img
                  src={finGLogo}
                  alt="FIN-G AI Assistant"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#13B887]">
                  Meet FIN-G AI Action Assistant
                </span>
                <p className={`text-sm font-bold ${headingText}`}>
                  &ldquo;Just Ask. FIN-G Gets It Done.&rdquo;
                </p>
              </div>
            </div>

            <h2
              className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${headingText}`}
            >
              Manage Finances Naturally in English, Hindi, or Hinglish
            </h2>

            <p className={`text-sm sm:text-base leading-relaxed ${mutedText}`}>
              Type or speak natural commands to log expenses, configure monthly
              budgets, filter transactions, or analyze spending trends. Every
              database update displays a confirmation card before saving.
            </p>

            <div className="flex flex-wrap gap-4 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#13B887]">
                <CheckCircle2 className="w-4 h-4" />
                One-tap Confirm / Cancel preview
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#4361EE]">
                <Mic className="w-4 h-4" />
                Voice input supported
              </span>
            </div>

            <div className="pt-2">
              <Link
                to={isAuthenticated ? "/dashboard" : "/register"}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-[#101B3C] dark:bg-[#4361EE] hover:opacity-95 text-white shadow-md transition-all"
              >
                {isAuthenticated ? "Open FIN-G in Dashboard" : "Try FIN-G Now"}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className={`rounded-2xl border p-5 space-y-3.5 ${innerCardBg}`}>
              <div className="flex justify-end">
                <div className="rounded-2xl rounded-br-sm bg-[#4361EE] text-white text-xs sm:text-sm px-4 py-2.5 max-w-[85%] shadow-sm">
                  &ldquo;FIN-G, aaj ka ₹250 food expense add kar do.&rdquo;
                </div>
              </div>
              <div className="flex justify-start">
                <div
                  className={`rounded-2xl rounded-bl-sm border text-xs sm:text-sm px-4 py-3 max-w-[90%] space-y-2 ${
                    isDark
                      ? "bg-[#101B3C] border-white/15 text-slate-100"
                      : "bg-white border-[#E7EBF3] text-[#101B3C]"
                  }`}
                >
                  <p className="font-semibold">
                    Confirm Transaction: ₹250 • Food • Today (UPI)
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="px-3 py-1 rounded-lg bg-[#13B887] text-white text-xs font-bold">
                      Confirm &amp; Add
                    </span>
                    <span
                      className={`px-3 py-1 rounded-lg border text-xs font-semibold ${
                        isDark
                          ? "border-white/20 text-slate-300"
                          : "border-[#E7EBF3] text-[#718096]"
                      }`}
                    >
                      Cancel
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex justify-start">
                <div
                  className={`rounded-2xl rounded-bl-sm border text-xs sm:text-sm px-4 py-2.5 max-w-[90%] ${
                    isDark
                      ? "bg-[#13B887]/15 border-[#13B887]/35 text-emerald-300"
                      : "bg-[#13B887]/10 border-[#13B887]/30 text-[#0B7757]"
                  }`}
                >
                  Done! Your ₹250 Food expense has been saved and your balance
                  and budgets are updated.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECURITY & PRIVACY SECTION */}
      <section
        id="security"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <div className="fintrack-landing-surface fintrack-landing-reveal rounded-3xl p-7 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <div className="rounded-2xl overflow-hidden border border-[#E7EBF3] bg-[#F5F7FC] aspect-[4/3]">
              <img
                src={ILLUSTRATIONS.authSecurity}
                alt="FINTRACK security shield and encrypted vault illustration"
                loading="lazy"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <span className="text-xs font-bold uppercase tracking-widest text-[#4361EE]">
              Security &amp; Privacy
            </span>
            <h2
              className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${headingText}`}
            >
              Your Financial Data Stays Strictly Yours
            </h2>
            <p className={`text-sm sm:text-base leading-relaxed ${mutedText}`}>
              FINTRACK is built with privacy-first architecture — never asking
              for external banking credentials or OTPs.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {[
                {
                  icon: ShieldCheck,
                  title: "Zero Bank Passwords",
                  desc: "Manual, receipt-scanned, and AI entries keep your bank accounts completely untouched.",
                },
                {
                  icon: Lock,
                  title: "Isolated & Authenticated",
                  desc: "Salted password hashing, signed session tokens, and strict user-level data boundaries.",
                },
              ].map((sec) => {
                const Icon = sec.icon;
                return (
                  <div
                    key={sec.title}
                    className={`rounded-2xl border p-4 space-y-2 ${innerCardBg}`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#4361EE]/12 text-[#4361EE] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h3 className={`text-sm font-bold ${headingText}`}>
                      {sec.title}
                    </h3>
                    <p className={`text-xs leading-relaxed ${mutedText}`}>
                      {sec.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CALL TO ACTION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 fintrack-landing-reveal">
        <div className="rounded-3xl fintrack-navy-gradient p-8 sm:p-12 text-white shadow-fintrack-lg relative overflow-hidden">
          <div className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full bg-[#13B887]/20 blur-3xl" />
          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-3">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-white/15">
                Start Today
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                Take Control of Your Money Today
              </h2>
              <p className="text-sm sm:text-base text-slate-200 max-w-2xl">
                Log expenses effortlessly, track real-time budgets, scan
                receipts, and let FIN-G simplify your personal finances.
              </p>
            </div>
            <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold bg-white text-[#101B3C] hover:bg-[#F5F7FC] transition-colors shadow-lg"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold border border-white/30 hover:bg-white/10 transition-colors"
              >
                Login
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* CLEAN FOOTER */}
      <footer
        className={`border-t ${
          isDark
            ? "border-white/10 bg-[#070E23]"
            : "border-[#E7EBF3] bg-white"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            {/* Preserve existing FINTRACK logo unchanged */}
            <div className="w-9 h-9 rounded-xl overflow-hidden border border-[#E7EBF3] dark:border-white/20 bg-[#EAEDF1] shrink-0">
              <img
                src={fintrackMark}
                alt="FINTRACK logo"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <span className={`text-base font-extrabold ${headingText}`}>
                FIN<span className="fintrack-landing-gradient-text">TRACK</span>
              </span>
              <p className={`text-[11px] ${mutedText}`}>
                Track Smart. Spend Wisely. Save Better.
              </p>
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-center gap-6 text-xs font-medium ${mutedText}`}
          >
            <a href="#features" className="hover:text-[#4361EE]">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#4361EE]">
              How It Works
            </a>
            <a href="#dashboard-preview" className="hover:text-[#4361EE]">
              Preview
            </a>
            <a href="#fin-g" className="hover:text-[#4361EE]">
              FIN-G AI
            </a>
            <Link to="/login" className="hover:text-[#4361EE]">
              Login
            </Link>
            <Link to="/register" className="hover:text-[#4361EE]">
              Get Started
            </Link>
          </div>

          <p className={`text-xs text-center md:text-right ${mutedText}`}>
            © {new Date().getFullYear()} FINTRACK Personal Finance.
          </p>
        </div>
      </footer>
    </div>
  );
}
