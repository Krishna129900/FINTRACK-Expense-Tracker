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
    { href: "#student-money", label: "Students" },
    { href: "#fin-g", label: "Discover FIN-G" },
  ];

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-xl ${
        isDark
          ? "border-slate-800/80 bg-[#070D1A]/80"
          : "border-slate-200/80 bg-white/90"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Existing FINTRACK Logo */}
        <a href="#home" className="flex items-center gap-3 select-none">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/25 dark:border-slate-600/50 shadow-md bg-[#EAEDF1] shrink-0">
            <img
              src={fintrackMark}
              alt="FINTRACK logo"
              className="w-full h-full object-cover"
            />
          </div>
          <span
            className={`text-lg font-extrabold tracking-tight ${
              isDark ? "text-white" : "text-slate-900"
            }`}
          >
            FIN<span className="fintrack-landing-gradient-text">TRACK</span>
          </span>
        </a>

        {/* Desktop Links */}
        <nav
          className={`hidden md:flex items-center gap-7 text-sm font-medium ${
            isDark ? "text-slate-300" : "text-slate-700"
          }`}
        >
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-blue-500"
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
            className={`p-2.5 rounded-xl border ${
              isDark
                ? "border-slate-700/60 bg-slate-800/60 text-amber-400 hover:border-blue-500/50"
                : "border-slate-200 bg-white text-blue-600 hover:border-blue-500/50"
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <Link
            to="/login"
            className={`px-4 py-2 rounded-xl text-sm font-semibold ${
              isDark
                ? "text-slate-200 hover:bg-slate-800/70"
                : "text-slate-800 hover:bg-slate-100"
            }`}
          >
            Login
          </Link>

          <Link
            to="/register"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-emerald-500 text-white shadow-lg shadow-blue-600/25 hover:opacity-95 transition-all"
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
                ? "border-slate-700/60 bg-slate-800/60 text-amber-400"
                : "border-slate-200 bg-white text-blue-600"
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
                ? "border-slate-700/60 bg-slate-800/60 text-white"
                : "border-slate-200 bg-white text-slate-800"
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
                ? "border-slate-800 bg-[#0B1220]"
                : "border-slate-200 bg-white"
            }`}
          >
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={`block px-3 py-2 rounded-xl text-sm font-medium ${
                  isDark
                    ? "text-slate-200 hover:bg-slate-800"
                    : "text-slate-700 hover:bg-slate-100"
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
                    ? "border-slate-700 text-white"
                    : "border-slate-200 text-slate-800"
                }`}
              >
                Login
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="w-full text-center py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-emerald-500 text-white"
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
