import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Eye,
  FilterX,
  Plus,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { ILLUSTRATIONS } from "../assets/illustrations";
import TransactionFormModal from "../components/TransactionFormModal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import EmptyState from "../components/ui/EmptyState";
import GlassCard from "../components/ui/GlassCard";
import Modal from "../components/ui/Modal";
import PageTransition from "../components/ui/PageTransition";
import { TableSkeleton } from "../components/ui/Skeleton";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { useDebounce } from "../hooks/useDebounce";
import { reportsApi, transactionsApi } from "../services/api";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "../utils/categories";
import { formatCurrency, formatDate } from "../utils/formatters";

const ALL_CATEGORIES = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];

export default function TransactionsPage() {
  const { currency } = useAuth();
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") || "");
  const debouncedSearch = useDebounce(search, 300);

  const [txType, setTxType] = useState(searchParams.get("type") || "all");
  const [category, setCategory] = useState(searchParams.get("category") || "all");
  const [startDate, setStartDate] = useState(searchParams.get("start_date") || "");
  const [endDate, setEndDate] = useState(searchParams.get("end_date") || "");
  const [sortBy, setSortBy] = useState("date");
  const [sortOrder, setSortOrder] = useState("desc");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 1,
    has_next: false,
    has_prev: false,
  });
  const [totals, setTotals] = useState({ income: 0, expenses: 0, net: 0 });

  const [modalOpen, setModalOpen] = useState(false);
  const [modalDefaultType, setModalDefaultType] = useState("expense");
  const [editingTx, setEditingTx] = useState(null);
  const [viewingTx, setViewingTx] = useState(null);
  const [deletingTx, setDeletingTx] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const paramSearch = searchParams.get("search") || "";
    const paramType = searchParams.get("type") || "all";
    const paramCategory = searchParams.get("category") || "all";
    const paramStart = searchParams.get("start_date") || "";
    const paramEnd = searchParams.get("end_date") || "";

    setSearch(paramSearch);
    setTxType(paramType);
    setCategory(paramCategory);
    setStartDate(paramStart);
    setEndDate(paramEnd);
    setPage(1);
  }, [searchParams]);

  const fetchTransactions = useCallback(async () => {
    if (startDate && endDate && startDate > endDate) {
      showToast({
        title: "Invalid Date Range",
        message: "Start date must be on or before end date.",
        type: "warning",
      });
      return;
    }

    try {
      setLoading(true);
      const data = await transactionsApi.list({
        search: debouncedSearch,
        type: txType,
        category,
        start_date: startDate,
        end_date: endDate,
        sort_by: sortBy,
        sort_order: sortOrder,
        page,
        per_page: 10,
      });
      setTransactions(data.transactions || []);
      setPagination(data.pagination || pagination);
      setTotals(data.totals || { income: 0, expenses: 0, net: 0 });
    } catch (err) {
      showToast({
        title: "Could not load transactions",
        message: err.message,
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [
    debouncedSearch,
    txType,
    category,
    startDate,
    endDate,
    sortBy,
    sortOrder,
    page,
    showToast,
  ]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  useEffect(() => {
    const handleRefresh = () => fetchTransactions();
    window.addEventListener("fintrack:dashboard-refresh", handleRefresh);
    return () => window.removeEventListener("fintrack:dashboard-refresh", handleRefresh);
  }, [fetchTransactions]);

  const handleResetFilters = () => {
    setSearch("");
    setTxType("all");
    setCategory("all");
    setStartDate("");
    setEndDate("");
    setSortBy("date");
    setSortOrder("desc");
    setPage(1);
    setSearchParams({});
  };

  const handleDelete = async () => {
    if (!deletingTx) return;
    setDeleteLoading(true);
    try {
      await transactionsApi.remove(deletingTx.id);
      showToast({
        title: "Transaction Deleted",
        message: `"${deletingTx.description}" was permanently deleted.`,
        type: "info",
      });
      setDeletingTx(null);
      refreshNotifications();
      fetchTransactions();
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

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await reportsApi.exportCsv({
        period: "all",
        search: debouncedSearch,
        type: txType,
        category,
        start_date: startDate,
        end_date: endDate,
      });
      showToast({
        title: "CSV Exported",
        message: `Downloaded ${res.count} filtered transaction(s).`,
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

  const toggleSort = (field) => {
    if (sortBy === field) {
      setSortOrder((o) => (o === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(field);
      setSortOrder("desc");
    }
    setPage(1);
  };

  const categoryOptions =
    txType === "income"
      ? INCOME_CATEGORIES
      : txType === "expense"
      ? EXPENSE_CATEGORIES
      : ALL_CATEGORIES;

  const hasActiveFilters = Boolean(
    debouncedSearch || txType !== "all" || category !== "all" || startDate || endDate
  );

  const inputClass =
    "w-full px-3 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128]/90 text-xs sm:text-sm text-[#101B3C] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4361EE]/40 focus:border-[#4361EE]";

  return (
    <PageTransition className="space-y-6">
      {/* Header Banner */}
      <GlassCard className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="hidden sm:block w-20 h-16 rounded-2xl overflow-hidden border border-[#E7EBF3] bg-[#F5F7FC] shrink-0">
            <img
              src={ILLUSTRATIONS.expenseManagement}
              alt="Transaction management illustration"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101B3C] dark:text-white">
              Transaction History
            </h1>
            <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
              Search, filter, sort, edit, and export your complete financial ledger.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#16244C] text-[#101B3C] dark:text-slate-200 hover:border-[#13B887]/60 transition-all disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-[#13B887]" />
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalDefaultType("income");
              setModalOpen(true);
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
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>
      </GlassCard>

      {/* Filters Card */}
      <GlassCard className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search description, category, ID..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <select
            value={txType}
            onChange={(e) => {
              setTxType(e.target.value);
              setCategory("all");
              setPage(1);
            }}
            aria-label="Filter by transaction type"
            className={inputClass}
          >
            <option value="all">All Types</option>
            <option value="income">Income Only</option>
            <option value="expense">Expense Only</option>
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className={inputClass}
          >
            <option value="all">All Categories</option>
            {categoryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            aria-label="Filter from start date"
            className={inputClass}
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            aria-label="Filter to end date"
            className={inputClass}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E7EBF3] dark:border-white/10">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="text-[#718096] dark:text-slate-400">
              Showing{" "}
              <strong className="text-[#101B3C] dark:text-white">
                {pagination.total}
              </strong>{" "}
              matching record{pagination.total === 1 ? "" : "s"}
            </span>
            <span className="font-mono font-bold text-[#13B887]">
              Income: {formatCurrency(totals.income, currency)}
            </span>
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
              Expenses: {formatCurrency(totals.expenses, currency)}
            </span>
            <span className="font-mono font-bold text-[#4361EE]">
              Net: {formatCurrency(totals.net, currency)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [by, ord] = e.target.value.split(":");
                setSortBy(by);
                setSortOrder(ord);
                setPage(1);
              }}
              aria-label="Sort transactions"
              className="px-3 py-1.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128] text-xs font-semibold text-[#101B3C] dark:text-slate-200"
            >
              <option value="date:desc">Newest Date First</option>
              <option value="date:asc">Oldest Date First</option>
              <option value="amount:desc">Highest Amount</option>
              <option value="amount:asc">Lowest Amount</option>
            </select>

            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E7EBF3] dark:border-white/15 text-[#718096] dark:text-slate-300 hover:bg-[#F5F7FC] dark:hover:bg-white/10"
            >
              <FilterX className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>
      </GlassCard>

      {/* Transactions Table / Mobile Cards */}
      <GlassCard className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : transactions.length === 0 ? (
          <EmptyState
            icon={Wallet}
            variant={hasActiveFilters ? "search" : "transactions"}
            title={
              hasActiveFilters
                ? "No matching transactions found"
                : "No transactions yet"
            }
            description={
              hasActiveFilters
                ? "Try clearing or adjusting your search keywords, date window, or category filter."
                : "Add your first income or expense record to start building your ledger."
            }
            actionLabel={hasActiveFilters ? "Clear Filters" : "Add Transaction"}
            onAction={() => {
              if (hasActiveFilters) {
                handleResetFilters();
              } else {
                setEditingTx(null);
                setModalDefaultType("expense");
                setModalOpen(true);
              }
            }}
          />
        ) : (
          <>
            {/* Desktop & Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E7EBF3] dark:border-white/10 text-[11px] font-bold uppercase tracking-wider text-[#718096] dark:text-slate-400 bg-[#F5F7FC] dark:bg-[#0D1633]">
                    <th className="py-3.5 px-4">ID</th>
                    <th className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort("date")}
                        className="inline-flex items-center gap-1 hover:text-[#4361EE]"
                      >
                        Date
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Description</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Method</th>
                    <th className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("amount")}
                        className="inline-flex items-center gap-1 hover:text-[#4361EE] ml-auto"
                      >
                        Amount
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF3]/80 dark:divide-white/10 text-sm">
                  {transactions.map((tx) => {
                    const isIncome = tx.transaction_type === "income";
                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-[#F5F7FC]/80 dark:hover:bg-white/5 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-mono text-xs text-[#718096] dark:text-slate-400">
                          TXN-{tx.id}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-[#718096] dark:text-slate-300">
                          {formatDate(tx.transaction_date)}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#101B3C] dark:text-white max-w-[240px] truncate">
                          {tx.description}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#F5F7FC] dark:bg-white/10 text-[#101B3C] dark:text-slate-200 border border-[#E7EBF3] dark:border-white/10">
                            {tx.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                              isIncome
                                ? "bg-[#13B887]/12 text-[#0E946C] dark:text-[#13B887]"
                                : "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {isIncome ? "Income" : "Expense"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#718096] dark:text-slate-400 whitespace-nowrap">
                          {tx.payment_method}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono font-bold whitespace-nowrap ${
                            isIncome
                              ? "text-[#13B887]"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {isIncome ? "+" : "-"}
                          {formatCurrency(tx.amount, currency)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingTx(tx)}
                              aria-label="View transaction details"
                              className="p-1.5 rounded-lg text-[#718096] hover:text-[#101B3C] dark:hover:text-white hover:bg-[#F5F7FC] dark:hover:bg-white/10"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTx(tx);
                                setModalOpen(true);
                              }}
                              aria-label="Edit transaction"
                              className="p-1.5 rounded-lg text-[#718096] hover:text-[#4361EE] hover:bg-[#4361EE]/10"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTx(tx)}
                              aria-label="Delete transaction"
                              className="p-1.5 rounded-lg text-[#718096] hover:text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#E7EBF3] dark:divide-white/10">
              {transactions.map((tx) => {
                const isIncome = tx.transaction_type === "income";
                return (
                  <div key={tx.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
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
                          <p className="text-[11px] text-[#718096] dark:text-slate-400">
                            TXN-{tx.id} • {formatDate(tx.transaction_date)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono text-sm font-bold shrink-0 ${
                          isIncome
                            ? "text-[#13B887]"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {isIncome ? "+" : "-"}
                        {formatCurrency(tx.amount, currency)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#F5F7FC] dark:bg-white/10 border border-[#E7EBF3] dark:border-white/10 text-[#101B3C] dark:text-slate-200 font-medium">
                          {tx.category}
                        </span>
                        <span className="text-[#718096] dark:text-slate-400">
                          {tx.payment_method}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingTx(tx)}
                          aria-label="View details"
                          className="p-2 rounded-lg text-[#718096] hover:text-[#101B3C] dark:hover:text-white"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTx(tx);
                            setModalOpen(true);
                          }}
                          aria-label="Edit transaction"
                          className="p-2 rounded-lg text-[#718096] hover:text-[#4361EE]"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTx(tx)}
                          aria-label="Delete transaction"
                          className="p-2 rounded-lg text-[#718096] hover:text-rose-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            <div className="px-4 py-3.5 border-t border-[#E7EBF3] dark:border-white/10 flex items-center justify-between gap-4">
              <p className="text-xs font-medium text-[#718096] dark:text-slate-400">
                Page {pagination.page} of {pagination.total_pages}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!pagination.has_prev}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E7EBF3] dark:border-white/15 text-[#101B3C] dark:text-slate-200 hover:bg-[#F5F7FC] dark:hover:bg-white/10 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination.has_next}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E7EBF3] dark:border-white/15 text-[#101B3C] dark:text-slate-200 hover:bg-[#F5F7FC] dark:hover:bg-white/10 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </GlassCard>

      {/* View Transaction Details Modal */}
      <Modal
        isOpen={Boolean(viewingTx)}
        onClose={() => setViewingTx(null)}
        title="Transaction Details"
        subtitle={viewingTx ? `Reference ID: TXN-${viewingTx.id}` : ""}
        maxWidth="max-w-md"
      >
        {viewingTx && (
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-2xl bg-[#F5F7FC] dark:bg-[#16244C] border border-[#E7EBF3] dark:border-white/10 flex items-center justify-between">
              <span className="text-[#718096] dark:text-slate-400 font-medium">Amount</span>
              <span
                className={`font-mono text-xl font-extrabold ${
                  viewingTx.transaction_type === "income"
                    ? "text-[#13B887]"
                    : "text-rose-500"
                }`}
              >
                {viewingTx.transaction_type === "income" ? "+" : "-"}
                {formatCurrency(viewingTx.amount, currency)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F5F7FC] dark:bg-[#16244C]">
                <p className="text-[#718096] dark:text-slate-400">Type</p>
                <p className="font-bold capitalize mt-0.5 text-[#101B3C] dark:text-white">
                  {viewingTx.transaction_type}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F7FC] dark:bg-[#16244C]">
                <p className="text-[#718096] dark:text-slate-400">Category</p>
                <p className="font-bold mt-0.5 text-[#101B3C] dark:text-white">
                  {viewingTx.category}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F7FC] dark:bg-[#16244C]">
                <p className="text-[#718096] dark:text-slate-400">Date</p>
                <p className="font-bold mt-0.5 text-[#101B3C] dark:text-white">
                  {formatDate(viewingTx.transaction_date)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F5F7FC] dark:bg-[#16244C]">
                <p className="text-[#718096] dark:text-slate-400">Payment Method</p>
                <p className="font-bold mt-0.5 text-[#101B3C] dark:text-white">
                  {viewingTx.payment_method}
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F5F7FC] dark:bg-[#16244C] text-xs">
              <p className="text-[#718096] dark:text-slate-400">Description</p>
              <p className="font-semibold mt-1 text-[#101B3C] dark:text-slate-200">
                {viewingTx.description}
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const target = viewingTx;
                  setViewingTx(null);
                  setEditingTx(target);
                  setModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#4361EE] text-white hover:bg-[#3651D4]"
              >
                Edit Entry
              </button>
            </div>
          </div>
        )}
      </Modal>

      <TransactionFormModal
        isOpen={modalOpen}
        defaultType={modalDefaultType}
        onClose={() => {
          setModalOpen(false);
          setEditingTx(null);
        }}
        initialData={editingTx}
        onSuccess={fetchTransactions}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingTx)}
        onClose={() => setDeletingTx(null)}
        onConfirm={handleDelete}
        loading={deleteLoading}
        title="Delete Transaction"
        message={
          deletingTx
            ? `Delete "${deletingTx.description}" (${formatCurrency(
                deletingTx.amount,
                currency
              )})? This cannot be undone.`
            : ""
        }
      />
    </PageTransition>
  );
}
