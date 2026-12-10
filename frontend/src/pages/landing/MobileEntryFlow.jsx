import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronRight, ShieldCheck, Sparkles } from "lucide-react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import fintrackMark from "../../assets/fintrack-mark.png";
import { ILLUSTRATIONS } from "../../assets/illustrations";
import { useAuth } from "../../context/AuthContext";

const ONBOARDED_KEY = "fintrack_android_onboarded_v2";
const SPLASH_SEEN_KEY = "fintrack_splash_seen";

const SLIDES = [
  {
    badge: "Expense Clarity",
    title: "Take Control of Your Money.",
    desc: "Track daily UPI, card, and cash transactions effortlessly with clean visual clarity.",
    image: ILLUSTRATIONS.expenseManagement,
    alt: "Expense tracking illustration",
  },
  {
    badge: "Smart Budgets",
    title: "Stay Ahead of Every Budget.",
    desc: "Set monthly and category spending caps with timely alerts at 75%, 90%, and 100%.",
    image: ILLUSTRATIONS.budgetPlanning,
    alt: "Budget planning illustration",
  },
  {
    badge: "AI & Receipt Scan",
    title: "Scan Receipts & Ask FIN-G.",
    desc: "Capture bills with instant OCR + QR scanning or chat with FIN-G in English, Hindi, or Hinglish.",
    image: ILLUSTRATIONS.receiptScanner,
    alt: "Receipt scanner illustration",
  },
];

export default function MobileEntryFlow() {
  const { isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const forceIntro = searchParams.get("intro") === "1";
  const shouldReduceMotion = useReducedMotion();

  const [showSplash, setShowSplash] = useState(() => {
    if (forceIntro) return false;
    try {
      return !sessionStorage.getItem(SPLASH_SEEN_KEY);
    } catch {
      return true;
    }
  });
  const [slideIndex, setSlideIndex] = useState(0);
  const [alreadyOnboarded] = useState(() => {
    try {
      return localStorage.getItem(ONBOARDED_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!showSplash) return undefined;
    const delay = shouldReduceMotion ? 350 : 1200;
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
      } catch {
        // ignore
      }
      setShowSplash(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [showSplash, shouldReduceMotion]);

  if (showSplash || loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#101B3C] text-white px-6 relative overflow-hidden pt-safe pb-safe">
        <div className="pointer-events-none absolute -top-32 -right-24 w-72 h-72 rounded-full bg-[#4361EE]/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 w-72 h-72 rounded-full bg-[#13B887]/25 blur-3xl" />

        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.88 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex flex-col items-center text-center"
        >
          {/* Preserved exact existing FINTRACK logo asset */}
          <div className="w-24 h-24 rounded-3xl overflow-hidden border border-white/25 bg-[#EAEDF1] shadow-[0_20px_50px_-10px_rgba(67,97,238,0.6)]">
            <img
              src={fintrackMark}
              alt="FINTRACK logo"
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="mt-6 text-3xl font-extrabold tracking-tight">
            FIN<span className="gradient-text">TRACK</span>
          </h1>
          <p className="mt-1.5 text-xs font-medium text-slate-300 tracking-wide">
            Track Smart. Spend Wisely. Save Better.
          </p>

          <div className="mt-8 w-36 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <motion.div
              initial={shouldReduceMotion ? { width: "100%" } : { x: "-100%" }}
              animate={shouldReduceMotion ? { width: "100%" } : { x: "100%" }}
              transition={{ duration: 1.0, repeat: Infinity, ease: "easeInOut" }}
              className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#4361EE] via-[#8B78F6] to-[#13B887]"
            />
          </div>
        </motion.div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  if (alreadyOnboarded && !forceIntro) {
    return <Navigate to="/login" replace />;
  }

  const completeOnboarding = (targetPath) => {
    try {
      localStorage.setItem(ONBOARDED_KEY, "1");
    } catch {
      // ignore
    }
    navigate(targetPath, { replace: true });
  };

  const current = SLIDES[slideIndex];
  const isLast = slideIndex === SLIDES.length - 1;

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F5F7FC] dark:bg-[#0A1128] text-[#101B3C] dark:text-white px-5 py-6 pt-safe pb-safe">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl overflow-hidden border border-[#E7EBF3] dark:border-white/20 bg-[#EAEDF1]">
            <img
              src={fintrackMark}
              alt="FINTRACK logo"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="text-base font-extrabold tracking-tight">
            FIN<span className="gradient-text">TRACK</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => completeOnboarding("/login")}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#718096] dark:text-slate-300 hover:text-[#4361EE]"
        >
          Skip
        </button>
      </div>

      {/* Onboarding Slide Stage */}
      <div className="flex-1 flex flex-col justify-center py-6 max-w-md w-full mx-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={slideIndex}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 22 }}
            animate={{ opacity: 1, x: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: -22 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            <div className="rounded-3xl bg-white dark:bg-[#101B3C] border border-[#E7EBF3] dark:border-white/15 p-3 shadow-glass">
              <div className="rounded-2xl overflow-hidden bg-[#F5F7FC] aspect-[4/3]">
                <img
                  src={current.image}
                  alt={current.alt}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="space-y-2.5 text-center px-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#4361EE]/10 text-[#4361EE]">
                <Sparkles className="w-3 h-3 text-[#13B887]" />
                {current.badge}
              </span>
              <h2 className="text-2xl font-extrabold tracking-tight leading-snug">
                {current.title}
              </h2>
              <p className="text-sm text-[#718096] dark:text-slate-300 leading-relaxed">
                {current.desc}
              </p>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Progress Dots */}
        <div className="flex items-center justify-center gap-2 mt-6">
          {SLIDES.map((s, idx) => (
            <button
              key={s.badge}
              type="button"
              onClick={() => setSlideIndex(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              className={`h-2 rounded-full transition-all ${
                idx === slideIndex
                  ? "w-7 bg-[#4361EE]"
                  : "w-2 bg-[#E7EBF3] dark:bg-white/20"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Bottom CTAs */}
      <div className="max-w-md w-full mx-auto space-y-3">
        {isLast ? (
          <>
            <button
              type="button"
              onClick={() => completeOnboarding("/register")}
              className="w-full py-3.5 rounded-2xl text-sm font-bold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
            >
              Get Started
              <ArrowRight className="w-4 h-4" />
            </button>
            <Link
              to="/login"
              onClick={() => {
                try {
                  localStorage.setItem(ONBOARDED_KEY, "1");
                } catch {
                  // ignore
                }
              }}
              className="w-full py-3.5 rounded-2xl text-sm font-semibold border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#101B3C] text-[#101B3C] dark:text-white inline-flex items-center justify-center gap-2"
            >
              Already have an account? Sign In
            </Link>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setSlideIndex((i) => Math.min(SLIDES.length - 1, i + 1))}
            className="w-full py-3.5 rounded-2xl text-sm font-bold bg-[#101B3C] dark:bg-[#4361EE] text-white shadow-lg inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
          >
            Continue
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#718096] dark:text-slate-400 pt-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#13B887]" />
          <span>Encrypted &amp; Private Personal Ledger</span>
        </div>
      </div>
    </div>
  );
}
