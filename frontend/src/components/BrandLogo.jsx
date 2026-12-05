import logoMark from "../assets/fintrack-mark.png";

export default function BrandLogo({
  showTagline = false,
  collapsed = false,
  size = "md",
}) {
  const iconBoxClass =
    size === "lg" ? "w-14 h-14 rounded-2xl" : "w-10 h-10 rounded-xl";

  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className={`relative ${iconBoxClass} overflow-hidden border border-white/25 dark:border-slate-600/50 shadow-glow-blue shrink-0 bg-[#EAEDF1]`}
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
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              FIN<span className="gradient-text">TRACK</span>
            </span>
          </div>
          {showTagline && (
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Track Smart. Spend Wisely. Save Better.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
