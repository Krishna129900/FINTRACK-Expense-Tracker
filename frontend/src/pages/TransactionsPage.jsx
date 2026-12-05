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
  const [editingTx, setEditingTx] = useState(null);
  const [viewingTx, setViewingTx] = useState(null);
  const [deletingTx, setDeletingTx] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Keep synced if top-nav search or FIN-G updates URL query params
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

  const inputClass =
    "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0B1220]/80 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40";

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Transaction History
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Search, filter, sort, edit, and export your complete financial ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#111C2F] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 transition-all disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-emerald-500" />
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-emerald-500 text-white shadow-glow-blue transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Transaction
          </button>
        </div>
      </div>

      {/* Filters Card */}
      <GlassCard className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/50">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Showing{" "}
              <strong className="text-slate-900 dark:text-white">
                {pagination.total}
              </strong>{" "}
              matching record{pagination.total === 1 ? "" : "s"}
            </span>
            <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              Income: {formatCurrency(totals.income, currency)}
            </span>
            <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
              Expenses: {formatCurrency(totals.expenses, currency)}
            </span>
            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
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
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0B1220]/80 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="date:desc">Newest Date First</option>
              <option value="date:asc">Oldest Date First</option>
              <option value="amount:desc">Highest Amount</option>
              <option value="amount:asc">Lowest Amount</option>
            </select>

            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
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
            title="No matching transactions"
            description="Try adjusting your search or filter criteria, or add a new transaction."
            actionLabel="Add Transaction"
            onAction={() => {
              setEditingTx(null);
              setModalOpen(true);
            }}
          />
        ) : (
          <>
            {/* Desktop & Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                    <th className="py-3.5 px-4">ID</th>
                    <th className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort("date")}
                        className="inline-flex items-center gap-1 hover:text-blue-500"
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
                        className="inline-flex items-center gap-1 hover:text-blue-500 ml-auto"
                      >
                        Amount
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70 text-sm">
                  {transactions.map((tx) => {
                    const isIncome = tx.transaction_type === "income";
                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                          TXN-{tx.id}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {formatDate(tx.transaction_date)}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white max-w-[240px] truncate">
                          {tx.description}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {tx.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                              isIncome
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                            }`}
                          >
                            {isIncome ? "Income" : "Expense"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {tx.payment_method}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono font-bold whitespace-nowrap ${
                            isIncome
                              ? "text-emerald-600 dark:text-emerald-400"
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
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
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
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-500 hover:bg-blue-500/10"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTx(tx)}
                              aria-label="Delete transaction"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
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
            <div className="md:hidden divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {transactions.map((tx) => {
                const isIncome = tx.transaction_type === "income";
                return (
                  <div key={tx.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isIncome
                              ? "bg-emerald-500/15 text-emerald-500"
                              : "bg-rose-500/15 text-rose-500"
                          }`}
                        >
                          {isIncome ? (
                            <ArrowDownCircle className="w-4 h-4" />
                          ) : (
                            <ArrowUpCircle className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {tx.description}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            TXN-{tx.id} • {formatDate(tx.transaction_date)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono text-sm font-bold shrink-0 ${
                          isIncome
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {isIncome ? "+" : "-"}
                        {formatCurrency(tx.amount, currency)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {tx.category}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {tx.payment_method}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingTx(tx)}
                          aria-label="View details"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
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
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-500"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTx(tx)}
                          aria-label="Delete transaction"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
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
            <div className="px-4 py-3.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Page {pagination.page} of {pagination.total_pages}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!pagination.has_prev}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination.has_next}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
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
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B1220]/80 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Amount</span>
              <span
                className={`font-mono text-xl font-extrabold ${
                  viewingTx.transaction_type === "income"
                    ? "text-emerald-500"
                    : "text-rose-500"
                }`}
              >
                {viewingTx.transaction_type === "income" ? "+" : "-"}
                {formatCurrency(viewingTx.amount, currency)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40">
                <p className="text-slate-400">Type</p>
                <p className="font-semibold capitalize mt-0.5">
                  {viewingTx.transaction_type}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40">
                <p className="text-slate-400">Category</p>
                <p className="font-semibold mt-0.5">{viewingTx.category}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40">
                <p className="text-slate-400">Date</p>
                <p className="font-semibold mt-0.5">
                  {formatDate(viewingTx.transaction_date)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40">
                <p className="text-slate-400">Payment Method</p>
                <p className="font-semibold mt-0.5">
                  {viewingTx.payment_method}
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 text-xs">
              <p className="text-slate-400">Description</p>
              <p className="font-medium mt-1 text-slate-800 dark:text-slate-200">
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
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
              >
                Edit Entry
              </button>
            </div>
          </div>
        )}
      </Modal>

      <TransactionFormModal
        isOpen={modalOpen}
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
