import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Menu, Moon, Sun, X } from "lucide-react";
import { Link } from "react-router-dom";
import fintrackMark from "../../assets/fintrack-mark.png";
import { useTheme } from "../../context/ThemeContext";

export default function LandingNavbar() {
  const { isDark, toggleTheme } = useTheme();
  const shouldReduceMotion = useReducedMotion();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "#features", label: "Features" },
    { href: "#how-it-works", label: "How It Works" },
    { href: "#dashboard-preview", label: "Preview" },
    { href: "#fin-g", label: "FIN-G AI" },
    { href: "#security", label: "Security" },
  ];

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-xl transition-colors ${
        isDark
          ? "border-white/10 bg-[#0A1128]/85"
          : "border-[#E7EBF3] bg-white/90"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Preserved Existing FINTRACK Logo */}
        <a href="#home" className="flex items-center gap-3 select-none group">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-[#E7EBF3] dark:border-white/20 shadow-[0_6px_18px_-4px_rgba(67,97,238,0.3)] bg-[#EAEDF1] shrink-0 transition-transform duration-200 group-hover:scale-105">
            <img
              src={fintrackMark}
              alt="FINTRACK logo"
              className="w-full h-full object-cover"
            />
          </div>
          <span
            className={`text-lg font-extrabold tracking-tight ${
              isDark ? "text-white" : "text-[#101B3C]"
            }`}
          >
            FIN<span className="fintrack-landing-gradient-text">TRACK</span>
          </span>
        </a>

        {/* Desktop Links */}
        <nav
          className={`hidden md:flex items-center gap-7 text-sm font-medium ${
            isDark ? "text-slate-300" : "text-[#718096]"
          }`}
        >
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-[#4361EE] transition-colors"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Desktop Actions */}
        <div className="hidden md:flex items-center gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className={`p-2.5 rounded-xl border transition-colors ${
              isDark
                ? "border-white/15 bg-[#16244C] text-amber-400 hover:border-[#4361EE]/60"
                : "border-[#E7EBF3] bg-white text-[#4361EE] hover:border-[#4361EE]/50 hover:bg-[#F5F7FC]"
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <Link
            to="/login"
            className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
              isDark
                ? "border-white/15 text-slate-200 hover:bg-white/10"
                : "border-[#E7EBF3] text-[#101B3C] bg-white hover:bg-[#F5F7FC]"
            }`}
          >
            Login
          </Link>

          <Link
            to="/register"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue transition-all hover:-translate-y-0.5"
          >
            Get Started
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Mobile Actions */}
        <div className="flex md:hidden items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className={`p-2 rounded-xl border ${
              isDark
                ? "border-white/15 bg-[#16244C] text-amber-400"
                : "border-[#E7EBF3] bg-white text-[#4361EE]"
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className={`p-2 rounded-xl border ${
              isDark
                ? "border-white/15 bg-[#16244C] text-white"
                : "border-[#E7EBF3] bg-white text-[#101B3C]"
            }`}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            className={`md:hidden border-t px-4 py-4 space-y-2 overflow-hidden ${
              isDark
                ? "border-white/10 bg-[#101B3C]"
                : "border-[#E7EBF3] bg-white"
            }`}
          >
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={`block px-3 py-2.5 rounded-xl text-sm font-medium ${
                  isDark
                    ? "text-slate-200 hover:bg-white/10"
                    : "text-[#101B3C] hover:bg-[#F5F7FC]"
                }`}
              >
                {link.label}
              </a>
            ))}
            <div className="pt-2 flex flex-col gap-2">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className={`w-full text-center py-2.5 rounded-xl text-sm font-semibold border ${
                  isDark
                    ? "border-white/15 text-white"
                    : "border-[#E7EBF3] text-[#101B3C]"
                }`}
              >
                Login
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="w-full text-center py-2.5 rounded-xl text-sm font-semibold bg-[#4361EE] text-white shadow-glow-blue"
              >
                Get Started
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
