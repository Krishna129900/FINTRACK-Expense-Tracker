import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Percent,
  PiggyBank,
  Plus,
  Trash2,
  TrendingDown,
  Wallet,
  XCircle,
} from "lucide-react";
import { ILLUSTRATIONS } from "../assets/illustrations";
import BudgetModal from "../components/BudgetModal";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import EmptyState from "../components/ui/EmptyState";
import GlassCard from "../components/ui/GlassCard";
import PageTransition from "../components/ui/PageTransition";
import { SummaryCardSkeleton, TableSkeleton } from "../components/ui/Skeleton";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { budgetsApi } from "../services/api";
import { getCategoryColor } from "../utils/categories";
import { formatCurrency, MONTH_NAMES } from "../utils/formatters";

const STATUS_CONFIG = {
  healthy: {
    label: "On Track",
    badge: "bg-[#13B887]/12 text-[#0E946C] dark:text-[#13B887]",
    bar: "from-[#4361EE] to-[#13B887]",
    icon: CheckCircle2,
  },
  warning: {
    label: "75%+ Used",
    badge: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
    bar: "from-amber-500 to-yellow-400",
    icon: AlertTriangle,
  },
  critical: {
    label: "90%+ Critical",
    badge: "bg-orange-500/12 text-orange-600 dark:text-orange-400",
    bar: "from-orange-500 to-rose-400",
    icon: AlertTriangle,
  },
  exceeded: {
    label: "Exceeded",
    badge: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
    bar: "from-rose-600 to-red-500",
    icon: XCircle,
  },
};

export default function BudgetsPage() {
  const now = new Date();
  const { currency } = useAuth();
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();
  const shouldReduceMotion = useReducedMotion();

  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [loading, setLoading] = useState(true);
  const [budgets, setBudgets] = useState([]);
  const [summary, setSummary] = useState({
    total_budget: 0,
    total_spent: 0,
    total_month_expenses: 0,
    remaining_budget: 0,
    usage_percentage: 0,
    status: "healthy",
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState(null);
  const [deletingBudget, setDeletingBudget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const loadBudgets = useCallback(async () => {
    try {
      setLoading(true);
      const res = await budgetsApi.list({ month, year });
      setBudgets(res.budgets || []);
      setSummary(
        res.summary || {
          total_budget: 0,
          total_spent: 0,
          total_month_expenses: 0,
          remaining_budget: 0,
          usage_percentage: 0,
          status: "healthy",
        }
      );
    } catch (err) {
      showToast({
        title: "Failed to load budgets",
        message: err.message,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [month, year, showToast]);

  useEffect(() => {
    loadBudgets();
  }, [loadBudgets]);

  useEffect(() => {
    const handleRefresh = () => loadBudgets();
    window.addEventListener("fintrack:dashboard-refresh", handleRefresh);
    return () => window.removeEventListener("fintrack:dashboard-refresh", handleRefresh);
  }, [loadBudgets]);

  const handleDelete = async () => {
    if (!deletingBudget) return;
    setDeleteLoading(true);
    try {
      await budgetsApi.remove(deletingBudget.id);
      showToast({
        title: "Budget Deleted",
        message: `Removed ${deletingBudget.category} budget.`,
        type: "info",
      });
      setDeletingBudget(null);
      refreshNotifications();
      loadBudgets();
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

  const yearOptions = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const alertBudgets = budgets.filter((b) => b.usage_percentage >= 75);

  return (
    <PageTransition className="space-y-6">
      {/* Header Banner */}
      <GlassCard className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="hidden sm:block w-20 h-16 rounded-2xl overflow-hidden border border-[#E7EBF3] bg-[#F5F7FC] shrink-0">
            <img
              src={ILLUSTRATIONS.budgetPlanning}
              alt="Budget planning illustration"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101B3C] dark:text-white">
              Budget Management
            </h1>
            <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
              Plan monthly and category spending limits with automated threshold warnings.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            aria-label="Select budget month"
            className="px-3.5 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-sm font-semibold text-[#101B3C] dark:text-white"
          >
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>

          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="Select budget year"
            className="px-3.5 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-sm font-semibold text-[#101B3C] dark:text-white"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setEditingBudget(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue transition-all"
          >
            <Plus className="w-4 h-4" />
            Set Budget
          </button>
        </div>
      </GlassCard>

      {/* Budget Alert Banner */}
      {!loading && alertBudgets.length > 0 && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 space-y-1">
            <p className="font-bold">Budget Utilization Alert</p>
            <p>
              {alertBudgets
                .map((b) => `${b.category} (${b.usage_percentage}% used)`)
                .join(", ")}{" "}
              for {MONTH_NAMES[month - 1]} {year}.
            </p>
          </div>
        </div>
      )}

      {/* 4 Summary Cards */}
      {loading ? (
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
                Total Budget
              </span>
              <div className="w-10 h-10 rounded-xl bg-[#4361EE]/10 text-[#4361EE] flex items-center justify-center">
                <PiggyBank className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-[#101B3C] dark:text-white">
              <AnimatedNumber value={summary.total_budget} currency={currency} />
            </div>
            <p className="text-xs text-[#718096] dark:text-slate-400 mt-1">
              {MONTH_NAMES[month - 1]} {year}
            </p>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                Total Spent
              </span>
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
                <TrendingDown className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-[#101B3C] dark:text-white">
              <AnimatedNumber value={summary.total_spent} currency={currency} />
            </div>
            <p className="text-xs text-[#718096] dark:text-slate-400 mt-1">
              All month expenses:{" "}
              {formatCurrency(summary.total_month_expenses, currency)}
            </p>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                Remaining Budget
              </span>
              <div className="w-10 h-10 rounded-xl bg-[#13B887]/10 text-[#13B887] flex items-center justify-center">
                <Wallet className="w-5 h-5" />
              </div>
            </div>
            <div
              className={`mt-3 text-2xl font-extrabold ${
                summary.remaining_budget < 0
                  ? "text-rose-500"
                  : "text-[#101B3C] dark:text-white"
              }`}
            >
              <AnimatedNumber
                value={summary.remaining_budget}
                currency={currency}
              />
            </div>
            <p className="text-xs text-[#718096] dark:text-slate-400 mt-1">
              {summary.remaining_budget < 0
                ? "Over budget limit"
                : "Available to spend"}
            </p>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400">
                Budget Usage
              </span>
              <div className="w-10 h-10 rounded-xl bg-[#8B78F6]/12 text-[#8B78F6] flex items-center justify-center">
                <Percent className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-[#101B3C] dark:text-white">
              <AnimatedNumber
                value={summary.usage_percentage}
                isCurrency={false}
                suffix="%"
                decimals={1}
              />
            </div>
            <div className="mt-2.5 h-2 rounded-full bg-[#F5F7FC] dark:bg-white/10 overflow-hidden">
              <motion.div
                initial={shouldReduceMotion ? false : { width: 0 }}
                animate={{
                  width: `${Math.min(100, summary.usage_percentage)}%`,
                }}
                transition={{ duration: 0.7, ease: "easeOut" }}
                className={`h-full rounded-full bg-gradient-to-r ${
                  (STATUS_CONFIG[summary.status] || STATUS_CONFIG.healthy).bar
                }`}
              />
            </div>
          </GlassCard>
        </div>
      )}

      {/* Budgets List */}
      {loading ? (
        <GlassCard className="p-4">
          <TableSkeleton rows={4} />
        </GlassCard>
      ) : budgets.length === 0 ? (
        <GlassCard>
          <EmptyState
            icon={PiggyBank}
            variant="budgets"
            title={`No budgets set for ${MONTH_NAMES[month - 1]} ${year}`}
            description="Create an Overall Monthly budget or category-specific spending limits to monitor your expenses."
            actionLabel="Set Your First Budget"
            onAction={() => {
              setEditingBudget(null);
              setModalOpen(true);
            }}
          />
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {budgets.map((budget, index) => {
            const cfg = STATUS_CONFIG[budget.status] || STATUS_CONFIG.healthy;
            const StatusIcon = cfg.icon;
            const barWidth = Math.min(100, budget.usage_percentage);
            const dotColor = getCategoryColor(budget.category, index);

            return (
              <GlassCard key={budget.id} hover delay={index * 0.04} className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: dotColor }}
                    />
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#101B3C] dark:text-white truncate">
                        {budget.category}
                      </h3>
                      <p className="text-xs text-[#718096] dark:text-slate-400">
                        {budget.is_overall
                          ? "Tracks all expenses for this month"
                          : `Tracks ${budget.category} expenses`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${cfg.badge}`}
                    >
                      <StatusIcon className="w-3 h-3" />
                      {cfg.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBudget(budget);
                        setModalOpen(true);
                      }}
                      aria-label={`Edit ${budget.category} budget`}
                      className="p-1.5 rounded-lg text-[#718096] hover:text-[#4361EE] hover:bg-[#4361EE]/10"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingBudget(budget)}
                      aria-label={`Delete ${budget.category} budget`}
                      className="p-1.5 rounded-lg text-[#718096] hover:text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-[#101B3C] dark:text-white">
                      {formatCurrency(budget.spent, currency)} spent
                    </span>
                    <span className="font-mono text-[#718096] dark:text-slate-400">
                      Limit: {formatCurrency(budget.amount, currency)}
                    </span>
                  </div>

                  <div className="h-3 rounded-full bg-[#F5F7FC] dark:bg-white/10 overflow-hidden">
                    <motion.div
                      initial={shouldReduceMotion ? false : { width: 0 }}
                      animate={{ width: `${barWidth}%` }}
                      transition={{ duration: 0.75, ease: "easeOut" }}
                      className={`h-full rounded-full bg-gradient-to-r ${cfg.bar}`}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <span
                      className={`font-semibold ${
                        budget.remaining < 0
                          ? "text-rose-500"
                          : "text-[#13B887]"
                      }`}
                    >
                      {budget.remaining < 0
                        ? `Exceeded by ${formatCurrency(
                            Math.abs(budget.remaining),
                            currency
                          )}`
                        : `${formatCurrency(
                            budget.remaining,
                            currency
                          )} remaining`}
                    </span>
                    <span className="font-mono font-bold text-[#101B3C] dark:text-slate-200">
                      {budget.usage_percentage}%
                    </span>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      <BudgetModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingBudget(null);
        }}
        initialData={editingBudget}
        defaultMonth={month}
        defaultYear={year}
        onSuccess={loadBudgets}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingBudget)}
        onClose={() => setDeletingBudget(null)}
        onConfirm={handleDelete}
        loading={deleteLoading}
        title="Delete Budget"
        message={
          deletingBudget
            ? `Delete the ${deletingBudget.category} budget for ${
                MONTH_NAMES[deletingBudget.month - 1]
              } ${deletingBudget.year}?`
            : ""
        }
      />
    </PageTransition>
  );
}
