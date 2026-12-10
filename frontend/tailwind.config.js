/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        fintrack: {
          navy: "#101B3C",
          electric: "#4361EE",
          emerald: "#13B887",
          softbg: "#F5F7FC",
          white: "#FFFFFF",
          secondary: "#718096",
          border: "#E7EBF3",
          violet: "#8B78F6",
          // Semantic aliases preserved for component compatibility
          bg: "#0A1128",
          surface: "#101B3C",
          card: "#16244C",
          blue: "#4361EE",
          green: "#13B887",
          muted: "#718096",
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        glass:
          "0 10px 30px -10px rgba(16, 27, 60, 0.08), 0 1px 3px rgba(16, 27, 60, 0.04)",
        "fintrack-lg":
          "0 22px 50px -16px rgba(16, 27, 60, 0.14), 0 4px 12px -4px rgba(67, 97, 238, 0.08)",
        "glow-blue": "0 10px 26px -6px rgba(67, 97, 238, 0.42)",
        "glow-green": "0 10px 26px -6px rgba(19, 184, 135, 0.36)",
        "glow-violet": "0 10px 26px -6px rgba(139, 120, 246, 0.36)",
      },
    },
  },
  plugins: [],
};
