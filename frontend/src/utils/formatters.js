const CURRENCY_CONFIG = {
  INR: { locale: "en-IN", currency: "INR", symbol: "₹" },
  USD: { locale: "en-US", currency: "USD", symbol: "$" },
  EUR: { locale: "de-DE", currency: "EUR", symbol: "€" },
  GBP: { locale: "en-GB", currency: "GBP", symbol: "£" },
};

export function formatCurrency(amount, currencyCode = "INR", options = {}) {
  const num = Number(amount || 0);
  const safeNum = Number.isFinite(num) ? num : 0;
  const cfg = CURRENCY_CONFIG[currencyCode] || CURRENCY_CONFIG.INR;

  return new Intl.NumberFormat(cfg.locale, {
    style: "currency",
    currency: cfg.currency,
    minimumFractionDigits: options.decimals ?? (safeNum % 1 === 0 ? 0 : 2),
    maximumFractionDigits: options.decimals ?? 2,
  }).format(safeNum);
}

export function formatCompactCurrency(amount, currencyCode = "INR") {
  const num = Number(amount || 0);
  const cfg = CURRENCY_CONFIG[currencyCode] || CURRENCY_CONFIG.INR;
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";

  if (currencyCode === "INR") {
    if (abs >= 10000000) return `${sign}${cfg.symbol}${(abs / 10000000).toFixed(1)}Cr`;
    if (abs >= 100000) return `${sign}${cfg.symbol}${(abs / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `${sign}${cfg.symbol}${(abs / 1000).toFixed(1)}k`;
    return `${sign}${cfg.symbol}${abs.toFixed(0)}`;
  }

  if (abs >= 1000000) return `${sign}${cfg.symbol}${(abs / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${sign}${cfg.symbol}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${cfg.symbol}${abs.toFixed(0)}`;
}

export function formatDate(isoDate) {
  if (!isoDate) return "—";
  const parts = String(isoDate).split("T")[0].split("-");
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatRelativeTime(isoString) {
  if (!isoString) return "";
  const dt = new Date(isoString);
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
