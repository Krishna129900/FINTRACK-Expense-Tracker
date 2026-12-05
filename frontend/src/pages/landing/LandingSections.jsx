import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Coffee,
  CreditCard,
  FileSpreadsheet,
  History,
  Lock,
  Mic,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  Train,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import finGLogo from "../../assets/fin-g-logo.png";
import fintrackMark from "../../assets/fintrack-mark.png";
import { useAuth } from "../../context/AuthContext";

gsap.registerPlugin(ScrollTrigger);

const FEATURES = [
  {
    icon: Wallet,
    title: "Expense Tracking",
    desc: "Log canteen chai, mess bills, books, and UPI spends in seconds with instant balance updates.",
    accent: "from-blue-500 to-cyan-400",
  },
  {
    icon: TrendingUp,
    title: "Income Management",
    desc: "Track monthly pocket money, scholarships, internship stipends, and freelance payouts in ₹.",
    accent: "from-emerald-500 to-teal-400",
  },
  {
    icon: PiggyBank,
    title: "Smart Budgeting",
    desc: "Set category & monthly limits and receive instant alerts at 75%, 90%, and 100% usage.",
    accent: "from-violet-500 to-indigo-400",
  },
  {
    icon: BarChart3,
    title: "Financial Analytics",
    desc: "Visual Pie, Bar, Line, and Area charts show exactly where your student budget flows.",
    accent: "from-amber-500 to-orange-400",
  },
  {
    icon: History,
    title: "Transaction History",
    desc: "Search, filter by date or category, sort amounts, and edit or remove entries effortlessly.",
    accent: "from-rose-500 to-pink-400",
  },
  {
    icon: FileSpreadsheet,
    title: "Monthly Reports & CSV",
    desc: "Generate daily, weekly, monthly, or yearly summaries and download clean CSV reports.",
    accent: "from-sky-500 to-blue-600",
  },
];

const HOW_STEPS = [
  {
    num: "01",
    icon: UserPlus,
    title: "Create Your Account",
    desc: "Register in seconds with encrypted credentials. Your personal ledger stays private and isolated.",
  },
  {
    num: "02",
    icon: CreditCard,
    title: "Track Your Transactions",
    desc: "Log income & expenses manually—or just ask FIN-G in English, Hindi, or Hinglish to record them.",
  },
  {
    num: "03",
    icon: Sparkles,
    title: "Analyze & Save Better",
    desc: "Spot overspending early, stay inside monthly budgets, and grow your semester savings jar.",
  },
];

const STUDENT_PERSONAS = {
  hostel: {
    label: "Hostel Student",
    allowance: "₹10,000 / month",
    savings: "₹2,300 saved",
    items: [
      { icon: Coffee, label: "Mess & Canteen Food", amount: "₹4,200", pct: 42 },
      { icon: BookOpen, label: "Books & Printouts", amount: "₹1,400", pct: 14 },
      { icon: Train, label: "Metro & Weekend Travel", amount: "₹1,200", pct: 12 },
      { icon: Wallet, label: "Hostel Essentials & Recharge", amount: "₹900", pct: 9 },
    ],
  },
  dayscholar: {
    label: "Day Scholar",
    allowance: "₹6,500 / month",
    savings: "₹1,850 saved",
    items: [
      { icon: Train, label: "Daily Bus / Metro Pass", amount: "₹1,600", pct: 25 },
      { icon: Coffee, label: "Campus Snacks & Lunch", amount: "₹1,800", pct: 28 },
      { icon: BookOpen, label: "Lab & Exam Stationery", amount: "₹750", pct: 12 },
      { icon: Wallet, label: "Data & Subscriptions", amount: "₹500", pct: 8 },
    ],
  },
  intern: {
    label: "Intern / Freelancer",
    allowance: "₹22,000 / month",
    savings: "₹8,500 saved",
    items: [
      { icon: Wallet, label: "PG Rent & Utilities", amount: "₹7,500", pct: 34 },
      { icon: Coffee, label: "Food & Groceries", amount: "₹3,800", pct: 17 },
      { icon: BookOpen, label: "Skill Courses & Gear", amount: "₹1,400", pct: 6 },
      { icon: Train, label: "Commute & Cab", amount: "₹800", pct: 4 },
    ],
  },
};

export default function LandingSections({ isDark }) {
  const shouldReduceMotion = useReducedMotion();
  const { isAuthenticated } = useAuth();
  const sectionsRef = useRef(null);
  const [personaKey, setPersonaKey] = useState("hostel");

  useEffect(() => {
    if (shouldReduceMotion || !sectionsRef.current) return;

    const ctx = gsap.context(() => {
      gsap.utils.toArray(".fintrack-landing-reveal").forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0, y: 28 },
          {
            opacity: 1,
            y: 0,
            duration: 0.65,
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

  const mutedText = isDark ? "text-slate-400" : "text-slate-600";
  const headingText = isDark ? "text-white" : "text-slate-900";
  const persona = STUDENT_PERSONAS[personaKey];

  return (
    <div ref={sectionsRef} className="relative z-10">
      {/* 2. FINTRACK FEATURES */}
      <section
        id="features"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20"
      >
        <div className="text-center max-w-2xl mx-auto mb-14 fintrack-landing-reveal">
          <span className="text-xs font-bold uppercase tracking-widest text-blue-500">
            FINTRACK Features
          </span>
          <h2 className={`text-3xl sm:text-4xl font-extrabold mt-2 tracking-tight ${headingText}`}>
            Every Tool a Student Needs to Control Money
          </h2>
          <p className={`text-sm sm:text-base mt-3 ${mutedText}`}>
            Built around real college life in India—fast entry, clear INR
            charts, smart alerts, and zero financial jargon.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="fintrack-landing-glass fintrack-landing-card-3d fintrack-landing-reveal rounded-2xl p-6"
              >
                <div
                  className={`w-12 h-12 rounded-xl bg-gradient-to-br ${feat.accent} flex items-center justify-center text-white shadow-lg mb-5`}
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

      {/* 3. HOW FINTRACK WORKS */}
      <section
        id="how-it-works"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <div className="fintrack-landing-glass fintrack-landing-reveal rounded-3xl p-8 sm:p-12">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-500">
              How FINTRACK Works
            </span>
            <h2 className={`text-3xl sm:text-4xl font-extrabold mt-2 tracking-tight ${headingText}`}>
              Three Simple Steps to Financial Clarity
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {HOW_STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div key={st.num} className="relative space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-500">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span
                      className={`text-3xl font-extrabold font-mono ${
                        isDark ? "text-slate-700" : "text-slate-200"
                      }`}
                    >
                      {st.num}
                    </span>
                  </div>
                  <h3 className={`text-lg font-bold ${headingText}`}>{st.title}</h3>
                  <p className={`text-sm leading-relaxed ${mutedText}`}>{st.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. STUDENT MONEY MANAGEMENT */}
      <section
        id="student-money"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center fintrack-landing-reveal">
          <div className="lg:col-span-5 space-y-5">
            <span className="text-xs font-bold uppercase tracking-widest text-blue-500">
              Student Money Management
            </span>
            <h2 className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${headingText}`}>
              Built Around Real Campus Expenses
            </h2>
            <p className={`text-sm sm:text-base leading-relaxed ${mutedText}`}>
              Stop wondering where your monthly allowance vanished by the 20th.
              Switch student profiles to see how FINTRACK organizes hostel mess
              fees, metro passes, books, and weekend hangouts.
            </p>

            <div className="flex flex-wrap gap-2 pt-2">
              {Object.entries(STUDENT_PERSONAS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPersonaKey(key)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-transform duration-150 hover:-translate-y-0.5 ${
                    personaKey === key
                      ? "bg-gradient-to-r from-blue-600 to-emerald-500 text-white shadow-md"
                      : isDark
                      ? "bg-slate-800/70 text-slate-300 border border-slate-700 hover:border-blue-500/50"
                      : "bg-white text-slate-700 border border-slate-200 hover:border-blue-400"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="fintrack-landing-glass rounded-3xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/60 dark:border-slate-700/60">
                <div>
                  <p className={`text-xs font-semibold uppercase tracking-wider ${mutedText}`}>
                    Sample Monthly Plan • {persona.label}
                  </p>
                  <p className={`text-2xl font-extrabold font-mono mt-1 ${headingText}`}>
                    {persona.allowance}
                  </p>
                </div>
                <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-500">
                  {persona.savings}
                </span>
              </div>

              <div className="space-y-4">
                {persona.items.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs sm:text-sm">
                        <span className={`inline-flex items-center gap-2 font-semibold ${headingText}`}>
                          <Icon className="w-4 h-4 text-blue-500" />
                          {row.label}
                        </span>
                        <span className="font-mono font-bold text-blue-500">
                          {row.amount} ({row.pct}%)
                        </span>
                      </div>
                      <div
                        className={`h-2.5 rounded-full overflow-hidden ${
                          isDark ? "bg-slate-800" : "bg-slate-200"
                        }`}
                      >
                        <motion.div
                          key={`${personaKey}-${row.label}`}
                          initial={shouldReduceMotion ? false : { width: 0 }}
                          animate={{ width: `${row.pct}%` }}
                          transition={{ duration: 0.55, ease: "easeOut" }}
                          className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FIN-G AI ASSISTANT INTRODUCTION */}
      <section
        id="fin-g"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20"
      >
        <div className="fintrack-landing-glass fintrack-landing-reveal rounded-3xl p-7 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl overflow-hidden border border-white/25 bg-[#EAEDF1] shadow-lg shrink-0">
                <img
                  src={finGLogo}
                  alt="FIN-G AI Assistant"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-emerald-500">
                  Meet FIN-G AI Action Assistant
                </span>
                <p className={`text-sm font-bold ${headingText}`}>
                  &ldquo;Just Ask. FIN-G Gets It Done.&rdquo;
                </p>
              </div>
            </div>

            <h2 className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${headingText}`}>
              Track Expenses by Chatting in English, Hindi, or Hinglish
            </h2>

            <p className={`text-sm sm:text-base leading-relaxed ${mutedText}`}>
              Speak or type natural commands like adding expenses, setting
              monthly budgets, or checking where you spent the most. FIN-G
              previews every change for your confirmation before updating your
              dashboard.
            </p>

            <div className="flex flex-wrap gap-4 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 text-emerald-500">
                <CheckCircle2 className="w-4 h-4" />
                One-tap Confirm / Cancel preview
              </span>
              <span className="inline-flex items-center gap-1.5 text-blue-500">
                <Mic className="w-4 h-4" />
                Voice commands supported
              </span>
            </div>

            <div className="pt-2">
              <Link
                to={isAuthenticated ? "/dashboard" : "/register"}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-emerald-500 text-white shadow-lg shadow-blue-600/25 hover:opacity-95 transition-all"
              >
                {isAuthenticated ? "Open FIN-G in Dashboard" : "Try FIN-G Free"}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div
              className={`rounded-2xl border p-5 space-y-3.5 shadow-xl ${
                isDark
                  ? "bg-[#0B1220] border-slate-700/70"
                  : "bg-slate-50 border-slate-200"
              }`}
            >
              <div className="flex justify-end">
                <div className="rounded-2xl rounded-br-sm bg-[#2563EB] text-white text-xs sm:text-sm px-4 py-2.5 max-w-[85%]">
                  &ldquo;FIN-G, aaj ka ₹250 food expense add kar do.&rdquo;
                </div>
              </div>
              <div className="flex justify-start">
                <div
                  className={`rounded-2xl rounded-bl-sm border text-xs sm:text-sm px-4 py-3 max-w-[90%] space-y-2 ${
                    isDark
                      ? "bg-[#1E293B] border-slate-700 text-slate-100"
                      : "bg-white border-slate-200 text-slate-800"
                  }`}
                >
                  <p className="font-semibold">
                    Confirm Transaction: ₹250 • Food • Today (UPI)
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="px-3 py-1 rounded-lg bg-[#10B981] text-white text-xs font-bold">
                      Confirm &amp; Add
                    </span>
                    <span
                      className={`px-3 py-1 rounded-lg border text-xs font-semibold ${
                        isDark
                          ? "border-slate-600 text-slate-300"
                          : "border-slate-300 text-slate-600"
                      }`}
                    >
                      Cancel
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex justify-end">
                <div className="rounded-2xl rounded-br-sm bg-[#2563EB] text-white text-xs sm:text-sm px-4 py-2">
                  &ldquo;Yes, add it.&rdquo;
                </div>
              </div>
              <div className="flex justify-start">
                <div
                  className={`rounded-2xl rounded-bl-sm border text-xs sm:text-sm px-4 py-2.5 max-w-[90%] ${
                    isDark
                      ? "bg-[#1E293B] border-emerald-500/40 text-emerald-300"
                      : "bg-emerald-50 border-emerald-200 text-emerald-800"
                  }`}
                >
                  Done! Your ₹250 Food expense has been added and your
                  dashboard is updated.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. ANIMATED DASHBOARD PREVIEW */}
      <section
        id="dashboard-preview"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <div className="text-center max-w-2xl mx-auto mb-12 fintrack-landing-reveal">
          <span className="text-xs font-bold uppercase tracking-widest text-blue-500">
            Animated Dashboard Preview
          </span>
          <h2 className={`text-3xl sm:text-4xl font-extrabold mt-2 tracking-tight ${headingText}`}>
            Real-Time Visibility Into Every Rupee
          </h2>
        </div>

        <div className="fintrack-landing-glass fintrack-landing-card-3d fintrack-landing-reveal rounded-3xl p-5 sm:p-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Total Balance", val: "₹18,450", badge: "+12.4%", color: "text-blue-500" },
              { label: "Monthly Income", val: "₹25,000", badge: "Allowance + Stipend", color: "text-emerald-500" },
              { label: "Monthly Expenses", val: "₹6,550", badge: "26.2% of budget", color: "text-rose-500" },
              { label: "Monthly Savings", val: "₹18,450", badge: "Goal: ₹20,000", color: "text-violet-500" },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className={`rounded-2xl p-4 border ${
                  isDark
                    ? "bg-[#0B1220]/70 border-slate-700/60"
                    : "bg-white border-slate-200"
                }`}
              >
                <p className={`text-xs font-medium ${mutedText}`}>{kpi.label}</p>
                <p className={`text-xl sm:text-2xl font-extrabold font-mono mt-1.5 ${headingText}`}>
                  {kpi.val}
                </p>
                <span className={`inline-block mt-2 text-[11px] font-semibold ${kpi.color}`}>
                  {kpi.badge}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 mt-6">
            <div
              className={`md:col-span-7 rounded-2xl border p-5 ${
                isDark
                  ? "bg-[#0B1220]/70 border-slate-700/60"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between mb-4">
                <span className={`text-sm font-bold ${headingText}`}>
                  6-Month Income vs Expense Flow
                </span>
                <span className="text-xs font-semibold text-emerald-500">
                  Interactive Recharts
                </span>
              </div>
              <div className="flex items-end justify-between gap-3 h-36 pt-2">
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
                        className="w-3 sm:w-4 rounded-t-md bg-emerald-500"
                      />
                      <div
                        style={{ height: `${bar.exp}%` }}
                        className="w-3 sm:w-4 rounded-t-md bg-blue-500"
                      />
                    </div>
                    <span className={`text-[11px] ${mutedText}`}>{bar.m}</span>
                  </div>
                ))}
              </div>
            </div>

            <div
              className={`md:col-span-5 rounded-2xl border p-5 flex flex-col justify-between ${
                isDark
                  ? "bg-[#0B1220]/70 border-slate-700/60"
                  : "bg-white border-slate-200"
              }`}
            >
              <div>
                <span className={`text-sm font-bold ${headingText}`}>
                  Smart Budget Thresholds
                </span>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Automated alerts before overspending
                </p>
              </div>
              <div className="space-y-3.5 my-4">
                {[
                  { name: "Food & Canteen", pct: 68, col: "from-blue-500 to-emerald-500" },
                  { name: "Shopping", pct: 82, col: "from-amber-500 to-orange-400" },
                  { name: "Transportation", pct: 45, col: "from-cyan-500 to-blue-500" },
                ].map((b) => (
                  <div key={b.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className={headingText}>{b.name}</span>
                      <span className={mutedText}>{b.pct}% used</span>
                    </div>
                    <div
                      className={`h-2 rounded-full overflow-hidden ${
                        isDark ? "bg-slate-800" : "bg-slate-200"
                      }`}
                    >
                      <div
                        style={{ width: `${b.pct}%` }}
                        className={`h-full rounded-full bg-gradient-to-r ${b.col}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. WHY CHOOSE FINTRACK */}
      <section
        id="why-fintrack"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20"
      >
        <div className="text-center max-w-2xl mx-auto mb-12 fintrack-landing-reveal">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-500">
            Why Choose FINTRACK
          </span>
          <h2 className={`text-3xl sm:text-4xl font-extrabold mt-2 tracking-tight ${headingText}`}>
            Fast, Private, and Designed for Students
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 fintrack-landing-reveal">
          {[
            {
              icon: ShieldCheck,
              title: "No Bank Passwords",
              desc: "Your privacy comes first—never share external bank logins or OTPs.",
            },
            {
              icon: Lock,
              title: "Encrypted & Isolated",
              desc: "Salted password hashing and strict user-level database isolation.",
            },
            {
              icon: Sparkles,
              title: "AI Action Assistant",
              desc: "FIN-G executes confirmed transactions & dashboard filters naturally.",
            },
            {
              icon: Wallet,
              title: "Built for INR (₹)",
              desc: "Indian numbering, UPI/Cash methods, and student-friendly categories.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="fintrack-landing-glass fintrack-landing-card-3d rounded-2xl p-6 space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className={`text-base font-bold ${headingText}`}>{item.title}</h3>
                <p className={`text-xs leading-relaxed ${mutedText}`}>{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 8. FINAL CALL TO ACTION */}
      <section
        id="cta"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 fintrack-landing-reveal"
      >
        <div className="rounded-3xl bg-gradient-to-br from-blue-600 via-[#111C2F] to-emerald-600 p-8 sm:p-12 text-white shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-3">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-white/15">
                Start Today — Free for Students
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                Take Control of Your Student Budget Today
              </h2>
              <p className="text-sm sm:text-base text-slate-200 max-w-2xl">
                Join FINTRACK to log daily expenses, watch real-time charts,
                and let FIN-G keep your monthly budget on track.
              </p>
            </div>
            <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold bg-white text-slate-900 hover:bg-slate-100 transition-colors shadow-lg"
              >
                Start Tracking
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

      {/* 9. PROFESSIONAL FOOTER */}
      <footer
        className={`border-t ${
          isDark
            ? "border-slate-800/80 bg-[#060B16]/90"
            : "border-slate-200/80 bg-white/90"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl overflow-hidden border border-white/25 bg-[#EAEDF1] shrink-0">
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
            <a href="#features" className="hover:text-blue-500">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-blue-500">
              How It Works
            </a>
            <a href="#student-money" className="hover:text-blue-500">
              Students
            </a>
            <a href="#fin-g" className="hover:text-blue-500">
              Discover FIN-G
            </a>
            <Link to="/login" className="hover:text-blue-500">
              Login
            </Link>
            <Link to="/register" className="hover:text-blue-500">
              Get Started
            </Link>
          </div>

          <p className={`text-xs text-center md:text-right ${mutedText}`}>
            © {new Date().getFullYear()} FINTRACK Personal Finance. Built for
            Students.
          </p>
        </div>
      </footer>
    </div>
  );
}
