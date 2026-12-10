import { useCallback, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ILLUSTRATIONS } from "../assets/illustrations";
import BrandLogo from "../components/BrandLogo";
import GoogleSignInButton from "../components/GoogleSignInButton";
import ThemeToggle from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export default function RegisterPage() {
  const { isAuthenticated, register, loginWithGoogle } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const isNative = Capacitor.isNativePlatform();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleGoogleCredential = useCallback(
    async (credential) => {
      setError("");
      setInfoNotice("");
      const res = await loginWithGoogle(credential);
      showToast({
        title: `Welcome, ${res.user.name.split(" ")[0]}!`,
        message: "Account connected securely with Google.",
        type: "success",
      });
      navigate("/dashboard", { replace: true });
    },
    [loginWithGoogle, navigate, showToast]
  );

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const pwdChecks = [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "One uppercase letter", ok: /[A-Z]/.test(password) },
    { label: "One lowercase letter", ok: /[a-z]/.test(password) },
    { label: "One number", ok: /\d/.test(password) },
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setInfoNotice("");

    if (name.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please provide a valid email address.");
      return;
    }
    if (!pwdChecks.every((c) => c.ok)) {
      setError("Please satisfy all password requirements below.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        email: trimmedEmail,
        password,
      });
      showToast({
        title: "Account Created!",
        message: "Welcome to FINTRACK. Let's organize your finances.",
        type: "success",
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FC] dark:bg-[#0A1128] text-[#101B3C] dark:text-white relative overflow-hidden pt-safe pb-safe">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-36 -right-36 w-96 h-96 rounded-full bg-[#4361EE]/12 blur-3xl" />
        <div className="absolute -bottom-36 -left-36 w-96 h-96 rounded-full bg-[#13B887]/12 blur-3xl" />
      </div>

      {/* Top Navigation */}
      <div className="relative z-10 flex items-center justify-between px-4 sm:px-8 h-16">
        <Link
          to={isNative ? "/?intro=1" : "/"}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#718096] dark:text-slate-300 hover:text-[#4361EE] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {isNative ? "App Intro" : "Back to Home"}
        </Link>
        <ThemeToggle />
      </div>

      {/* Registration Card */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 py-6 sm:py-8">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#101B3C] shadow-fintrack-lg"
        >
          {/* Left Subtle Visual Panel (Desktop) */}
          <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-8 bg-[#F5F7FC] dark:bg-[#0D1633] border-r border-[#E7EBF3] dark:border-white/10">
            <div className="space-y-4">
              <BrandLogo size="md" showTagline />
              <div className="pt-2">
                <h2 className="text-xl font-extrabold tracking-tight text-[#101B3C] dark:text-white">
                  Build smarter financial habits from day one.
                </h2>
                <p className="text-xs text-[#718096] dark:text-slate-400 mt-1.5 leading-relaxed">
                  Your private ledger, category budgets, analytics suite, and
                  FIN-G AI assistant — all ready immediately.
                </p>
              </div>
            </div>

            <div className="my-6 rounded-2xl overflow-hidden border border-[#E7EBF3] bg-[#F5F7FC] shadow-sm">
              <img
                src={ILLUSTRATIONS.authSecurity}
                alt="FINTRACK account security illustration"
                className="w-full h-auto object-cover block"
              />
            </div>

            <div className="space-y-2 text-xs text-[#718096] dark:text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#13B887] shrink-0" />
                <span>Smart receipt OCR, QR scan &amp; CSV reports</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#4361EE] shrink-0" />
                <span>Private per-user database isolation</span>
              </div>
            </div>
          </div>

          {/* Right Form Column */}
          <div className="lg:col-span-7 p-6 sm:p-9">
            <div className="flex flex-col items-center lg:items-start text-center lg:text-left mb-5">
              <div className="lg:hidden mb-4">
                <BrandLogo size="lg" />
              </div>
              <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#101B3C] dark:text-white">
                Create Your Account
              </h1>
              <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
                Start tracking expenses, budgets, and savings in seconds
              </p>
            </div>

            <div className="space-y-4">
              <GoogleSignInButton
                label="Sign up with Google"
                disabled={submitting}
                onCredential={handleGoogleCredential}
                onError={(msg) => {
                  setInfoNotice("");
                  setError(msg);
                }}
                onConfigRequired={(msg) => {
                  setError("");
                  setInfoNotice(msg);
                }}
              />

              <div className="flex items-center gap-3" aria-hidden="true">
                <div className="flex-1 border-t border-[#E7EBF3] dark:border-white/10" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                  or register with email
                </span>
                <div className="flex-1 border-t border-[#E7EBF3] dark:border-white/10" />
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 mt-4" noValidate>
              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs sm:text-sm font-medium"
                >
                  {error}
                </div>
              )}

              {infoNotice && (
                <div
                  role="status"
                  className="p-3.5 rounded-xl border border-[#4361EE]/30 bg-[#4361EE]/10 text-[#101B3C] dark:text-blue-200 text-xs flex items-start gap-2.5"
                >
                  <Info className="w-4 h-4 text-[#4361EE] shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{infoNotice}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Aarav Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128]/90 text-sm text-[#101B3C] dark:text-white placeholder:text-[#718096]/70 focus:outline-none focus:ring-2 focus:ring-[#4361EE]/40 focus:border-[#4361EE] transition-all"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128]/90 text-sm text-[#101B3C] dark:text-white placeholder:text-[#718096]/70 focus:outline-none focus:ring-2 focus:ring-[#4361EE]/40 focus:border-[#4361EE] transition-all"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Create a strong password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128]/90 text-sm text-[#101B3C] dark:text-white placeholder:text-[#718096]/70 focus:outline-none focus:ring-2 focus:ring-[#4361EE]/40 focus:border-[#4361EE] transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718096] hover:text-[#101B3C] dark:hover:text-white"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 mt-2">
                  {pwdChecks.map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 text-[11px] font-medium ${
                        rule.ok
                          ? "text-[#13B887]"
                          : "text-[#718096] dark:text-slate-400"
                      }`}
                    >
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          rule.ok ? "opacity-100" : "opacity-35"
                        }`}
                      />
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-confirm"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-confirm"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128]/90 text-sm text-[#101B3C] dark:text-white placeholder:text-[#718096]/70 focus:outline-none focus:ring-2 focus:ring-[#4361EE]/40 focus:border-[#4361EE] transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((s) => !s)}
                    aria-label={
                      showConfirm ? "Hide confirm password" : "Show confirm password"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718096] hover:text-[#101B3C] dark:hover:text-white"
                  >
                    {showConfirm ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue transition-all disabled:opacity-60 mt-1 active:scale-[0.99]"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? "Creating Account..." : "Create Account"}
              </button>
            </form>

            <p className="text-center text-sm text-[#718096] dark:text-slate-400 mt-6">
              Already have an account?{" "}
              <Link
                to="/login"
                className="font-bold text-[#4361EE] hover:underline"
              >
                Sign in
              </Link>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
