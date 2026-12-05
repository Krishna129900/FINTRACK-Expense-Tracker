/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        fintrack: {
          bg: "#0B1220",
          surface: "#111C2F",
          card: "#152238",
          blue: "#3B82F6",
          green: "#10B981",
          muted: "#94A3B8",
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        glass: "0 12px 40px -12px rgba(2, 6, 23, 0.55)",
        "glow-blue": "0 0 28px -6px rgba(59, 130, 246, 0.45)",
        "glow-green": "0 0 28px -6px rgba(16, 185, 129, 0.4)",
      },
    },
  },
  plugins: [],
};
