import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownCircle,
  ArrowRight,
  ArrowUpCircle,
  Edit2,
  PiggyBank,
  Plus,
  QrCode,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import CategoryPieChart from "../charts/CategoryPieChart";
import IncomeExpenseBarChart from "../charts/IncomeExpenseBarChart";
import SummaryCard from "../components/SummaryCard";
import TransactionFormModal from "../components/TransactionFormModal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import EmptyState from "../components/ui/EmptyState";
import GlassCard from "../components/ui/GlassCard";
import PageTransition from "../components/ui/PageTransition";
import { SummaryCardSkeleton, TableSkeleton } from "../components/ui/Skeleton";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import {
  analyticsApi,
  budgetsApi,
  transactionsApi,
} from "../services/api";
import { formatCurrency, formatDate } from "../utils/formatters";

export default function OverviewPage() {
  const { user, currency } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [categoriesData, setCategoriesData] = useState([]);
  const [monthlySeries, setMonthlySeries] = useState([]);
  const [hasMonthlyTx, setHasMonthlyTx] = useState(false);
  const [recentTx, setRecentTx] = useState([]);
  const [budgetsData, setBudgetsData] = useState([]);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [modalDefaultType, setModalDefaultType] = useState("expense");
  const [editingTx, setEditingTx] = useState(null);
  const [deletingTx, setDeletingTx] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      const now = new Date();
      const [sumRes, catRes, monRes, txRes, budRes] = await Promise.all([
        analyticsApi.summary(),
        analyticsApi.categories({ range: "30d" }),
        analyticsApi.monthly({ range: "6m" }),
        transactionsApi.list({ page: 1, per_page: 5 }),
        budgetsApi.list({ month: now.getMonth() + 1, year: now.getFullYear() }),
      ]);

      setSummary(sumRes);
      setCategoriesData(catRes.expense_categories || []);
      setMonthlySeries(monRes.series || []);
      setHasMonthlyTx(Boolean(monRes.has_transactions));
      setRecentTx(txRes.transactions || []);
      setBudgetsData(budRes.budgets || []);
    } catch (err) {
      showToast({
        title: "Failed to load dashboard",
        message: err.message,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const handleRefresh = () => loadDashboard();
    window.addEventListener("fintrack:dashboard-refresh", handleRefresh);
    return () => window.removeEventListener("fintrack:dashboard-refresh", handleRefresh);
  }, [loadDashboard]);

  const handleConfirmDelete = async () => {
    if (!deletingTx) return;
    setDeleteLoading(true);
    try {
      await transactionsApi.remove(deletingTx.id);
      showToast({
        title: "Transaction Deleted",
        message: "The transaction was removed and balances were recalculated.",
        type: "info",
      });
      setDeletingTx(null);
      refreshNotifications();
      loadDashboard();
    } catch (err) {
      showToast({
        title: "Delete Failed",
        message: err.message,
        type: "error",
      });
    } finally {
      setDeleteLoading(false);
    }
  };

  const firstName = user?.name?.split(" ")[0] || "there";

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101B3C] dark:text-white">
            Welcome back, <span className="gradient-text">{firstName}</span>
          </h1>
          <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
            Monthly financial overview calculated live from your records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/dashboard/add-transaction"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#101B3C] text-[#101B3C] dark:text-slate-200 hover:border-[#4361EE]/50 transition-all"
          >
            <QrCode className="w-4 h-4 text-[#8B78F6]" />
            Scan Receipt
          </Link>
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalDefaultType("income");
              setTxModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#13B887]/35 bg-[#13B887]/10 text-[#0E946C] dark:text-[#13B887] hover:bg-[#13B887]/15 transition-all"
          >
            <ArrowDownCircle className="w-4 h-4" />
            Add Income
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalDefaultType("expense");
              setTxModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>
      </div>

      {/* 4 Summary Cards */}
      {loading || !summary ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SummaryCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <SummaryCard
            title="Total Balance"
            amount={summary.total_balance}
            currency={currency}
            icon={Wallet}
            accent="blue"
            comparisonPct={summary.comparisons?.balance_change_pct}
            comparisonLabel={
              summary.previous_month?.has_prior_balance
                ? `vs end of ${summary.previous_month.label}`
                : "All-time net balance"
            }
            subText={`${summary.transaction_count} total transaction${
              summary.transaction_count === 1 ? "" : "s"
            }`}
            delay={0}
          />
          <SummaryCard
            title="Total Income"
            amount={summary.total_income}
            currency={currency}
            icon={ArrowDownCircle}
            accent="green"
            comparisonPct={summary.comparisons?.income_change_pct}
            comparisonLabel={
              summary.previous_month?.has_data
                ? `this month vs ${summary.previous_month.label}`
                : "No prior month income"
            }
            subText={`This month (${summary.current_month.label}): ${formatCurrency(
              summary.current_month.income,
              currency
            )}`}
            delay={0.05}
          />
          <SummaryCard
            title="Total Expenses"
            amount={summary.total_expenses}
            currency={currency}
            icon={ArrowUpCircle}
            accent="red"
            inverseTrend
            comparisonPct={summary.comparisons?.expense_change_pct}
            comparisonLabel={
              summary.previous_month?.has_data
                ? `this month vs ${summary.previous_month.label}`
                : "No prior month expenses"
            }
            subText={`This month (${summary.current_month.label}): ${formatCurrency(
              summary.current_month.expenses,
              currency
            )}`}
            delay={0.1}
          />
          <SummaryCard
            title="Monthly Savings"
            amount={summary.monthly_savings}
            currency={currency}
            icon={TrendingUp}
            accent="violet"
            comparisonPct={summary.comparisons?.savings_change_pct}
            comparisonLabel={
              summary.previous_month?.has_data
                ? `vs ${summary.previous_month.label}`
                : "Current month net"
            }
            subText={`Savings rate: ${summary.savings_rate}% this month`}
            delay={0.15}
          />
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard className="lg:col-span-7 p-5 sm:p-6 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
                Income vs Expenses (Last 6 Months)
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400">
                Monthly cashflow comparison from recorded transactions
              </p>
            </div>
            <Link
              to="/dashboard/analytics"
              className="text-xs font-semibold text-[#4361EE] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Analytics
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {loading ? (
            <TableSkeleton rows={4} />
          ) : (
            <IncomeExpenseBarChart
              data={monthlySeries}
              hasTransactions={hasMonthlyTx}
              currency={currency}
              height={290}
            />
          )}
        </GlassCard>

        <GlassCard className="lg:col-span-5 p-5 sm:p-6 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
                Expense Categories
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400">
                Last 30 days by category
              </p>
            </div>
            <Link
              to="/dashboard/reports"
              className="text-xs font-semibold text-[#4361EE] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Reports
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {loading ? (
            <TableSkeleton rows={4} />
          ) : (
            <CategoryPieChart
              data={categoriesData}
              currency={currency}
              height={290}
            />
          )}
        </GlassCard>
      </div>

      {/* Bottom Row: Budgets + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard className="lg:col-span-5 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
                Budget Progress
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400">
                Spending progress for the current month
              </p>
            </div>
            <Link
              to="/dashboard/budgets"
              className="text-xs font-semibold text-[#4361EE] hover:underline inline-flex items-center gap-1"
            >
              All Budgets
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <TableSkeleton rows={3} />
          ) : budgetsData.length === 0 ? (
            <EmptyState
              icon={PiggyBank}
              variant="budgets"
              title="No budgets configured"
              description="Set a monthly or category budget to track utilization and receive smart threshold alerts."
              actionLabel="Set a Budget"
              onAction={() => navigate("/dashboard/budgets")}
            />
          ) : (
            <div className="space-y-4">
              {budgetsData.slice(0, 4).map((b) => {
                const pct = Math.min(100, b.usage_percentage);
                const barColor =
                  b.status === "exceeded"
                    ? "bg-rose-500"
                    : b.status === "critical"
                    ? "bg-orange-500"
                    : b.status === "warning"
                    ? "bg-amber-500"
                    : "bg-gradient-to-r from-[#4361EE] to-[#13B887]";

                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#101B3C] dark:text-slate-200">
                        {b.category}
                      </span>
                      <span className="font-mono text-[#718096] dark:text-slate-400">
                        {formatCurrency(b.spent, currency)} /{" "}
                        {formatCurrency(b.amount, currency)} ({b.usage_percentage}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F5F7FC] dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>

        <GlassCard className="lg:col-span-7 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
                Recent Transactions
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400">
                Latest 5 income and expense records
              </p>
            </div>
            <Link
              to="/dashboard/transactions"
              className="text-xs font-semibold text-[#4361EE] hover:underline inline-flex items-center gap-1"
            >
              View All
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <TableSkeleton rows={4} />
          ) : recentTx.length === 0 ? (
            <EmptyState
              icon={Wallet}
              variant="transactions"
              title="No transactions recorded yet"
              description="Add your first income or expense entry to populate your dashboard and analytics."
              actionLabel="Add First Transaction"
              onAction={() => {
                setEditingTx(null);
                setModalDefaultType("expense");
                setTxModalOpen(true);
              }}
            />
          ) : (
            <div className="divide-y divide-[#E7EBF3] dark:divide-white/10">
              {recentTx.map((tx) => {
                const isIncome = tx.transaction_type === "income";
                return (
                  <div
                    key={tx.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-[#F5F7FC]/70 dark:hover:bg-white/5 -mx-2 px-2 rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isIncome
                            ? "bg-[#13B887]/12 text-[#13B887]"
                            : "bg-rose-500/12 text-rose-500"
                        }`}
                      >
                        {isIncome ? (
                          <ArrowDownCircle className="w-5 h-5" />
                        ) : (
                          <ArrowUpCircle className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#101B3C] dark:text-white truncate">
                          {tx.description}
                        </p>
                        <p className="text-xs text-[#718096] dark:text-slate-400 truncate">
                          {tx.category} • {tx.payment_method} •{" "}
                          {formatDate(tx.transaction_date)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono text-sm font-bold ${
                          isIncome
                            ? "text-[#13B887]"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {isIncome ? "+" : "-"}
                        {formatCurrency(tx.amount, currency)}
                      </span>
                      <div className="hidden sm:flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTx(tx);
                            setTxModalOpen(true);
                          }}
                          aria-label="Edit transaction"
                          className="p-1.5 rounded-lg text-[#718096] hover:text-[#4361EE] hover:bg-[#4361EE]/10 transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTx(tx)}
                          aria-label="Delete transaction"
                          className="p-1.5 rounded-lg text-[#718096] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      </div>

      <TransactionFormModal
        isOpen={txModalOpen}
        defaultType={modalDefaultType}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        initialData={editingTx}
        onSuccess={loadDashboard}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingTx)}
        onClose={() => setDeletingTx(null)}
        onConfirm={handleConfirmDelete}
        loading={deleteLoading}
        title="Delete Transaction"
        message={
          deletingTx
            ? `Are you sure you want to delete "${deletingTx.description}" (${formatCurrency(
                deletingTx.amount,
                currency
              )})? This will update your balances immediately.`
            : ""
        }
      />
    </PageTransition>
  );
}
