import logoMark from "../assets/fintrack-mark.png";

export default function BrandLogo({
  showTagline = false,
  collapsed = false,
  size = "md",
  inverse = false,
}) {
  const iconBoxClass =
    size === "lg"
      ? "w-14 h-14 rounded-2xl"
      : size === "sm"
      ? "w-9 h-9 rounded-xl"
      : "w-10 h-10 rounded-xl";

  return (
    <div className="flex items-center gap-3 select-none">
      {/* Preserve exact existing FINTRACK logo asset unchanged */}
      <div
        className={`relative ${iconBoxClass} overflow-hidden border border-[#E7EBF3] dark:border-white/20 shadow-[0_8px_20px_-6px_rgba(67,97,238,0.35)] shrink-0 bg-[#EAEDF1]`}
      >
        <img
          src={logoMark}
          alt="FINTRACK logo"
          className="w-full h-full object-cover"
        />
      </div>
      {!collapsed && (
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span
              className={`text-lg font-extrabold tracking-tight ${
                inverse
                  ? "text-white"
                  : "text-[#101B3C] dark:text-white"
              }`}
            >
              FIN<span className="gradient-text">TRACK</span>
            </span>
          </div>
          {showTagline && (
            <p
              className={`text-[11px] font-medium ${
                inverse
                  ? "text-slate-300"
                  : "text-[#718096] dark:text-slate-400"
              }`}
            >
              Track Smart. Spend Wisely. Save Better.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
