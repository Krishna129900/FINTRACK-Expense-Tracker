import { useCallback, useEffect, useState } from "react";
import { Calendar, TrendingUp } from "lucide-react";
import { useSearchParams } from "react-router-dom";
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
  { key: "custom", label: "Custom Date Range" },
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
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Financial Analytics
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Interactive spending insights, income comparisons, and savings trends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => handleSelectRange(opt.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                range === opt.key
                  ? "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-glow-blue"
                  : "border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#111C2F] text-slate-600 dark:text-slate-300 hover:border-blue-500/40"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Custom Date Range Picker */}
      {range === "custom" && (
        <GlassCard className="p-4">
          <form
            onSubmit={handleApplyCustom}
            className="flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white"
            >
              <Calendar className="w-4 h-4" />
              Apply Range
            </button>
          </form>
        </GlassCard>
      )}

      {/* Period Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Period Income
          </p>
          <p className="text-xl font-extrabold text-emerald-500 mt-1.5">
            <AnimatedNumber value={filtered.income} currency={currency} />
          </p>
        </GlassCard>
        <GlassCard className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Period Expenses
          </p>
          <p className="text-xl font-extrabold text-rose-500 mt-1.5">
            <AnimatedNumber value={filtered.expenses} currency={currency} />
          </p>
        </GlassCard>
        <GlassCard className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Period Net Savings
          </p>
          <p className="text-xl font-extrabold text-blue-500 mt-1.5">
            <AnimatedNumber value={filtered.net_savings} currency={currency} />
          </p>
        </GlassCard>
        <GlassCard className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Transactions Analyzed
          </p>
          <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-1.5 font-mono">
            {filtered.transaction_count}
          </p>
        </GlassCard>
      </div>

      {/* 4 Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassCard className="p-5 sm:p-6 min-w-0">
          <div className="mb-4">
            <h2 className="text-base font-bold">
              Category-wise Expense Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
            <h2 className="text-base font-bold">Income vs Expenses</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
            <h2 className="text-base font-bold">Spending Trends</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
            <h2 className="text-base font-bold">Balance & Savings Trends</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
            <TrendingUp className="w-5 h-5 text-blue-500" />
            <h2 className="text-base font-bold">
              Expense Category Breakdown
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {expenseCats.map((cat, idx) => (
              <div
                key={cat.category}
                className="p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-700/50 bg-slate-50/60 dark:bg-[#0B1220]/50 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{
                      backgroundColor: getCategoryColor(cat.category, idx),
                    }}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {cat.category}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {cat.count} txns • {cat.percentage}%
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold shrink-0">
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
