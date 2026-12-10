import { useCallback, useEffect, useState } from "react";
import { Calendar, TrendingUp } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { ILLUSTRATIONS } from "../assets/illustrations";
import BalanceSavingsAreaChart from "../charts/BalanceSavingsAreaChart";
import CategoryPieChart from "../charts/CategoryPieChart";
import IncomeExpenseBarChart from "../charts/IncomeExpenseBarChart";
import SpendingTrendLineChart from "../charts/SpendingTrendLineChart";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import GlassCard from "../components/ui/GlassCard";
import PageTransition from "../components/ui/PageTransition";
import { TableSkeleton } from "../components/ui/Skeleton";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { analyticsApi } from "../services/api";
import { getCategoryColor } from "../utils/categories";
import { formatCurrency, getTodayISO } from "../utils/formatters";

const RANGE_OPTIONS = [
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "6m", label: "Last 6 Months" },
  { key: "year", label: "This Year" },
  { key: "custom", label: "Custom Range" },
];

export default function AnalyticsPage() {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [range, setRange] = useState(searchParams.get("range") || "6m");
  const [customStart, setCustomStart] = useState(() => {
    const paramStart = searchParams.get("start_date");
    if (paramStart) return paramStart;
    const dt = new Date();
    dt.setDate(dt.getDate() - 29);
    return dt.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(
    searchParams.get("end_date") || getTodayISO()
  );
  const [appliedCustom, setAppliedCustom] = useState({
    start: searchParams.get("start_date") || "",
    end: searchParams.get("end_date") || "",
  });

  useEffect(() => {
    const pRange = searchParams.get("range");
    const pStart = searchParams.get("start_date");
    const pEnd = searchParams.get("end_date");
    if (pRange && ["7d", "30d", "6m", "year", "custom"].includes(pRange)) {
      setRange(pRange);
      if (pRange === "custom" && pStart && pEnd) {
        setCustomStart(pStart);
        setCustomEnd(pEnd);
        setAppliedCustom({ start: pStart, end: pEnd });
      }
    }
  }, [searchParams]);

  const [loading, setLoading] = useState(true);
  const [summaryData, setSummaryData] = useState(null);
  const [categoryData, setCategoryData] = useState(null);
  const [seriesData, setSeriesData] = useState(null);

  const loadAnalytics = useCallback(async () => {
    if (range === "custom" && (!appliedCustom.start || !appliedCustom.end)) {
      return;
    }

    const params =
      range === "custom"
        ? {
            range: "custom",
            start_date: appliedCustom.start,
            end_date: appliedCustom.end,
          }
        : { range };

    try {
      setLoading(true);
      const [sumRes, catRes, serRes] = await Promise.all([
        analyticsApi.summary(params),
        analyticsApi.categories(params),
        analyticsApi.monthly(params),
      ]);
      setSummaryData(sumRes);
      setCategoryData(catRes);
      setSeriesData(serRes);
    } catch (err) {
      showToast({
        title: "Failed to load analytics",
        message: err.message,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [range, appliedCustom, showToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    const handleRefresh = () => loadAnalytics();
    window.addEventListener("fintrack:dashboard-refresh", handleRefresh);
    return () => window.removeEventListener("fintrack:dashboard-refresh", handleRefresh);
  }, [loadAnalytics]);

  const handleSelectRange = (nextKey) => {
    setRange(nextKey);
    if (nextKey === "custom") {
      if (customStart && customEnd && customStart <= customEnd) {
        setAppliedCustom({ start: customStart, end: customEnd });
      }
    }
  };

  const handleApplyCustom = (e) => {
    e.preventDefault();
    if (!customStart || !customEnd) {
      showToast({
        title: "Missing Dates",
        message: "Select both start and end dates.",
        type: "warning",
      });
      return;
    }
    if (customStart > customEnd) {
      showToast({
        title: "Invalid Range",
        message: "Start date must be on or before end date.",
        type: "warning",
      });
      return;
    }
    setAppliedCustom({ start: customStart, end: customEnd });
  };

  const filtered = summaryData?.filtered || {
    income: 0,
    expenses: 0,
    net_savings: 0,
    transaction_count: 0,
  };
  const series = seriesData?.series || [];
  const hasTx = Boolean(seriesData?.has_transactions);
  const expenseCats = categoryData?.expense_categories || [];

  return (
    <PageTransition className="space-y-6">
      {/* Header & Range Controls */}
      <GlassCard className="p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="hidden sm:block w-20 h-16 rounded-2xl overflow-hidden border border-[#E7EBF3] bg-[#F5F7FC] shrink-0">
            <img
              src={ILLUSTRATIONS.analyticsCharts}
              alt="Financial analytics illustration"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101B3C] dark:text-white">
              Financial Analytics
            </h1>
            <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
              Interactive spending insights, income comparisons, and savings trends.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => handleSelectRange(opt.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                range === opt.key
                  ? "bg-[#4361EE] text-white shadow-glow-blue"
                  : "border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-[#718096] dark:text-slate-300 hover:border-[#4361EE]/50 hover:text-[#101B3C] dark:hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </GlassCard>

      {/* Custom Date Range Picker */}
      {range === "custom" && (
        <GlassCard className="p-4">
          <form
            onSubmit={handleApplyCustom}
            className="flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-sm text-[#101B3C] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-sm text-[#101B3C] dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue"
            >
              <Calendar className="w-4 h-4" />
              Apply Range
            </button>
          </form>
        </GlassCard>
      )}

      {/* Period Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
            Period Income
          </p>
          <p className="text-2xl font-extrabold text-[#13B887] mt-1.5">
            <AnimatedNumber value={filtered.income} currency={currency} />
          </p>
        </GlassCard>
        <GlassCard className="p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
            Period Expenses
          </p>
          <p className="text-2xl font-extrabold text-rose-500 mt-1.5">
            <AnimatedNumber value={filtered.expenses} currency={currency} />
          </p>
        </GlassCard>
        <GlassCard className="p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
            Period Net Savings
          </p>
          <p className="text-2xl font-extrabold text-[#4361EE] mt-1.5">
            <AnimatedNumber value={filtered.net_savings} currency={currency} />
          </p>
        </GlassCard>
        <GlassCard className="p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
            Transactions Analyzed
          </p>
          <p className="text-2xl font-extrabold text-[#101B3C] dark:text-white mt-1.5 font-mono">
            {filtered.transaction_count}
          </p>
        </GlassCard>
      </div>

      {/* 4 Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassCard className="p-5 sm:p-6 min-w-0">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
              Category-wise Spending
            </h2>
            <p className="text-xs text-[#718096] dark:text-slate-400">
              Share of spending across expense categories
            </p>
          </div>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <CategoryPieChart
              data={expenseCats}
              currency={currency}
              height={310}
            />
          )}
        </GlassCard>

        <GlassCard className="p-5 sm:p-6 min-w-0">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
              Income vs Expense
            </h2>
            <p className="text-xs text-[#718096] dark:text-slate-400">
              {seriesData?.granularity === "day"
                ? "Daily cashflow comparison"
                : "Monthly cashflow comparison"}
            </p>
          </div>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <IncomeExpenseBarChart
              data={series}
              hasTransactions={hasTx}
              currency={currency}
              height={310}
            />
          )}
        </GlassCard>

        <GlassCard className="p-5 sm:p-6 min-w-0">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
              Monthly Expense Trends
            </h2>
            <p className="text-xs text-[#718096] dark:text-slate-400">
              Expense trajectory over selected timeframe
            </p>
          </div>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <SpendingTrendLineChart
              data={series}
              hasTransactions={hasTx}
              currency={currency}
              height={310}
            />
          )}
        </GlassCard>

        <GlassCard className="p-5 sm:p-6 min-w-0">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
              Savings Overview &amp; Balance
            </h2>
            <p className="text-xs text-[#718096] dark:text-slate-400">
              Running account balance and period savings flow
            </p>
          </div>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <BalanceSavingsAreaChart
              data={series}
              hasTransactions={hasTx}
              currency={currency}
              height={310}
            />
          )}
        </GlassCard>
      </div>

      {/* Category Breakdown Detail */}
      {expenseCats.length > 0 && (
        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-5 h-5 text-[#4361EE]" />
            <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
              Financial Category Breakdown
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {expenseCats.map((cat, idx) => (
              <div
                key={cat.category}
                className="p-3.5 rounded-xl border border-[#E7EBF3] dark:border-white/10 bg-[#F5F7FC] dark:bg-[#0A1128]/60 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{
                      backgroundColor: getCategoryColor(cat.category, idx),
                    }}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#101B3C] dark:text-white truncate">
                      {cat.category}
                    </p>
                    <p className="text-[11px] text-[#718096] dark:text-slate-400">
                      {cat.count} txns • {cat.percentage}%
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-[#101B3C] dark:text-white shrink-0">
                  {formatCurrency(cat.amount, currency)}
                </span>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </PageTransition>
  );
}
