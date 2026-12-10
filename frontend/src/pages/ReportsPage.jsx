import { useCallback, useEffect, useState } from "react";
import {
  Award,
  Download,
  FileSpreadsheet,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import EmptyState from "../components/ui/EmptyState";
import GlassCard from "../components/ui/GlassCard";
import PageTransition from "../components/ui/PageTransition";
import { SummaryCardSkeleton, TableSkeleton } from "../components/ui/Skeleton";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { reportsApi } from "../services/api";
import {
  EXPENSE_CATEGORIES,
  getCategoryColor,
  INCOME_CATEGORIES,
} from "../utils/categories";
import { formatCurrency, formatDate, getTodayISO } from "../utils/formatters";

const PERIODS = [
  { key: "daily", label: "Daily Summary" },
  { key: "weekly", label: "Weekly Summary" },
  { key: "monthly", label: "Monthly Summary" },
  { key: "yearly", label: "Yearly Summary" },
  { key: "all", label: "All Time" },
  { key: "custom", label: "Custom Range" },
];

export default function ReportsPage() {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();
  const [searchParams] = useSearchParams();

  const [period, setPeriod] = useState(searchParams.get("period") || "monthly");
  const [startDate, setStartDate] = useState(searchParams.get("start_date") || "");
  const [endDate, setEndDate] = useState(
    searchParams.get("end_date") || getTodayISO()
  );
  const [category, setCategory] = useState(searchParams.get("category") || "all");
  const [txType, setTxType] = useState(searchParams.get("type") || "all");

  useEffect(() => {
    const pPeriod = searchParams.get("period");
    const pStart = searchParams.get("start_date");
    const pEnd = searchParams.get("end_date");
    const pCat = searchParams.get("category");
    const pType = searchParams.get("type");
    if (pPeriod && ["daily", "weekly", "monthly", "yearly", "all", "custom"].includes(pPeriod)) {
      setPeriod(pPeriod);
    }
    if (pStart) setStartDate(pStart);
    if (pEnd) setEndDate(pEnd);
    if (pCat) setCategory(pCat);
    if (pType) setTxType(pType);
  }, [searchParams]);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [report, setReport] = useState(null);

  const buildFilterParams = useCallback(() => {
    const params = {
      period,
      category,
      type: txType,
    };
    if (period === "custom") {
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
    }
    return params;
  }, [period, category, txType, startDate, endDate]);

  const loadReport = useCallback(async () => {
    if (period === "custom" && startDate && endDate && startDate > endDate) {
      showToast({
        title: "Invalid Date Range",
        message: "Start date must be on or before end date.",
        type: "warning",
      });
      return;
    }
    try {
      setLoading(true);
      const res = await reportsApi.summary(buildFilterParams());
      setReport(res);
    } catch (err) {
      showToast({
        title: "Could not generate report",
        message: err.message,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [buildFilterParams, period, startDate, endDate, showToast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  useEffect(() => {
    const handleRefresh = () => loadReport();
    window.addEventListener("fintrack:dashboard-refresh", handleRefresh);
    return () => window.removeEventListener("fintrack:dashboard-refresh", handleRefresh);
  }, [loadReport]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await reportsApi.exportCsv(buildFilterParams());
      showToast({
        title: "Report Exported",
        message: `Downloaded ${res.filename} with ${res.count} transaction(s).`,
        type: "success",
      });
      refreshNotifications();
    } catch (err) {
      showToast({
        title: "Export Failed",
        message: err.message,
        type: "error",
      });
    } finally {
      setExporting(false);
    }
  };

  const allCats = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101B3C] dark:text-white">
            Financial Reports &amp; CSV Export
          </h1>
          <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
            Generate daily, weekly, monthly, or yearly financial summaries and download CSV statements.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={exporting}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[#13B887] hover:bg-[#109D73] text-white shadow-glow-green transition-all disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          {exporting ? "Preparing CSV..." : "Export Filtered CSV"}
        </button>
      </div>

      {/* Period Selector & Filters */}
      <GlassCard className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                period === p.key
                  ? "bg-[#4361EE] text-white shadow-glow-blue"
                  : "border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-[#718096] dark:text-slate-300 hover:border-[#4361EE]/40"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#E7EBF3] dark:border-white/10">
          <select
            value={txType}
            onChange={(e) => setTxType(e.target.value)}
            aria-label="Filter report by transaction type"
            className="px-3 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-xs sm:text-sm text-[#101B3C] dark:text-white"
          >
            <option value="all">All Transaction Types</option>
            <option value="income">Income Only</option>
            <option value="expense">Expenses Only</option>
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter report by category"
            className="px-3 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-xs sm:text-sm text-[#101B3C] dark:text-white"
          >
            <option value="all">All Categories</option>
            {allCats.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {period === "custom" && (
            <>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Report start date"
                className="px-3 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-xs sm:text-sm text-[#101B3C] dark:text-white"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="Report end date"
                className="px-3 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-xs sm:text-sm text-[#101B3C] dark:text-white"
              />
            </>
          )}
        </div>
      </GlassCard>

      {/* 4 Summary Metrics */}
      {loading || !report ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SummaryCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                Total Income
              </span>
              <div className="w-10 h-10 rounded-xl bg-[#13B887]/12 text-[#13B887] flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-[#13B887]">
              <AnimatedNumber value={report.total_income} currency={currency} />
            </div>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                Total Expenses
              </span>
              <div className="w-10 h-10 rounded-xl bg-rose-500/12 text-rose-500 flex items-center justify-center">
                <TrendingDown className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-rose-500">
              <AnimatedNumber value={report.total_expenses} currency={currency} />
            </div>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                Net Savings
              </span>
              <div className="w-10 h-10 rounded-xl bg-[#4361EE]/12 text-[#4361EE] flex items-center justify-center">
                <Wallet className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-[#101B3C] dark:text-white">
              <AnimatedNumber value={report.net_savings} currency={currency} />
            </div>
            <p className="text-xs text-[#718096] dark:text-slate-400 mt-1">
              Across {report.transaction_count} transaction
              {report.transaction_count === 1 ? "" : "s"}
            </p>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                Top Expense Category
              </span>
              <div className="w-10 h-10 rounded-xl bg-[#8B78F6]/12 text-[#8B78F6] flex items-center justify-center">
                <Award className="w-5 h-5" />
              </div>
            </div>
            {report.most_expensive_category ? (
              <>
                <p className="mt-3 text-xl font-extrabold text-[#101B3C] dark:text-white truncate">
                  {report.most_expensive_category.category}
                </p>
                <p className="text-xs font-mono text-[#8B78F6] font-bold mt-1">
                  {formatCurrency(report.most_expensive_category.amount, currency)}{" "}
                  ({report.most_expensive_category.percentage}%)
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-[#718096] dark:text-slate-400">
                No expenses in range
              </p>
            )}
          </GlassCard>
        </div>
      )}

      {/* Category-wise Spending Report & Transactions Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard className="lg:col-span-5 p-5 sm:p-6">
          <h2 className="text-base font-bold text-[#101B3C] dark:text-white mb-1">
            Category-wise Spending Report
          </h2>
          <p className="text-xs text-[#718096] dark:text-slate-400 mb-4">
            Expense distribution for the selected report filter
          </p>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : !report?.category_breakdown?.length ? (
            <EmptyState
              icon={FileSpreadsheet}
              variant="reports"
              title="No expense categories"
              description="No expense transactions found for this report period."
            />
          ) : (
            <div className="space-y-3.5">
              {report.category_breakdown.map((item, idx) => (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#101B3C] dark:text-slate-200">
                      {item.category} ({item.count})
                    </span>
                    <span className="font-mono font-bold text-[#101B3C] dark:text-white">
                      {formatCurrency(item.amount, currency)} ({item.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F5F7FC] dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${item.percentage}%`,
                        backgroundColor: getCategoryColor(item.category, idx),
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="lg:col-span-7 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
                Filtered Ledger Preview
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400">
                Up to 50 latest matching entries included in CSV export
              </p>
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : !report?.transactions?.length ? (
            <EmptyState
              icon={FileSpreadsheet}
              variant="reports"
              title="No transactions in report"
              description="Adjust your period or category filters to inspect transactions."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E7EBF3] dark:border-white/10 text-[11px] uppercase text-[#718096] dark:text-slate-400">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Description</th>
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF3]/70 dark:divide-white/10">
                  {report.transactions.map((tx) => {
                    const isInc = tx.transaction_type === "income";
                    return (
                      <tr key={tx.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap text-[#718096] dark:text-slate-400">
                          {formatDate(tx.transaction_date)}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-[#101B3C] dark:text-white truncate max-w-[200px]">
                          {tx.description}
                        </td>
                        <td className="py-2.5 pr-3 text-[#718096] dark:text-slate-300">
                          {tx.category}
                        </td>
                        <td
                          className={`py-2.5 text-right font-mono font-bold whitespace-nowrap ${
                            isInc ? "text-[#13B887]" : "text-rose-500"
                          }`}
                        >
                          {isInc ? "+" : "-"}
                          {formatCurrency(tx.amount, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      </div>
    </PageTransition>
  );
}
