import { motion, useReducedMotion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { profileApi } from "../services/api";

export default function ThemeToggle({ className = "" }) {
  const { theme, isDark, toggleTheme } = useTheme();
  const { isAuthenticated, updateLocalUser } = useAuth();
  const shouldReduceMotion = useReducedMotion();

  const handleToggle = async () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    toggleTheme();
    if (isAuthenticated) {
      try {
        const res = await profileApi.update({ preferred_theme: nextTheme });
        if (res?.user) updateLocalUser(res.user);
      } catch {
        // Ignore silent theme sync error
      }
    }
  };

  return (
    <motion.button
      type="button"
      onClick={handleToggle}
      whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={`p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-white/80 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:border-blue-500/50 hover:text-blue-500 dark:hover:text-blue-400 transition-colors ${className}`}
    >
      {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-600" />}
    </motion.button>
  );
}
