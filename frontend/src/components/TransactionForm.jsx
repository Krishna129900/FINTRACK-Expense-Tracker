import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowDownCircle, ArrowUpCircle, Loader2 } from "lucide-react";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { transactionsApi } from "../services/api";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
} from "../utils/categories";
import { getTodayISO } from "../utils/formatters";

export default function TransactionForm({
  initialData = null,
  defaultType = "expense",
  onSuccess,
  onCancel,
}) {
  const isEditing = Boolean(initialData?.id);
  const shouldReduceMotion = useReducedMotion();
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();

  const [txType, setTxType] = useState(
    initialData?.transaction_type || defaultType
  );
  const [amount, setAmount] = useState(
    initialData?.amount !== undefined ? String(initialData.amount) : ""
  );
  const [category, setCategory] = useState(
    initialData?.category ||
      (defaultType === "income" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0])
  );
  const [description, setDescription] = useState(initialData?.description || "");
  const [transactionDate, setTransactionDate] = useState(
    initialData?.transaction_date || getTodayISO()
  );
  const [paymentMethod, setPaymentMethod] = useState(
    initialData?.payment_method || PAYMENT_METHODS[0]
  );

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const availableCategories =
    txType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  useEffect(() => {
    if (!availableCategories.includes(category)) {
      setCategory(availableCategories[0]);
    }
  }, [txType, availableCategories, category]);

  const validate = () => {
    const next = {};
    const num = Number(amount);
    if (!amount || Number.isNaN(num) || num <= 0) {
      next.amount = "Enter a valid amount greater than zero.";
    } else if (num > 1000000000) {
      next.amount = "Amount exceeds maximum limit.";
    }
    if (!category) next.category = "Select a category.";
    if (!description.trim()) {
      next.description = "Description is required.";
    } else if (description.trim().length > 255) {
      next.description = "Description must be 255 characters or fewer.";
    }
    if (!transactionDate) next.transaction_date = "Transaction date is required.";
    if (!paymentMethod) next.payment_method = "Select a payment method.";

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError("");
    if (!validate()) return;

    setSubmitting(true);
    const payload = {
      transaction_type: txType,
      amount: Number(amount),
      category,
      description: description.trim(),
      transaction_date: transactionDate,
      payment_method: paymentMethod,
    };

    try {
      const res = isEditing
        ? await transactionsApi.update(initialData.id, payload)
        : await transactionsApi.create(payload);

      showToast({
        title: isEditing ? "Transaction Updated" : "Transaction Added",
        message: res.message,
        type: "success",
      });

      if (Array.isArray(res.alerts)) {
        res.alerts.forEach((alert) => {
          showToast({
            title: alert.title,
            message: alert.message,
            type: alert.type === "danger" ? "error" : "warning",
            duration: 6000,
          });
        });
      }

      refreshNotifications();

      if (!isEditing) {
        setAmount("");
        setDescription("");
        setTransactionDate(getTodayISO());
      }

      onSuccess?.(res);
    } catch (err) {
      setServerError(err.message || "Could not save transaction.");
      showToast({
        title: "Failed to Save Transaction",
        message: err.message,
        type: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0B1220]/80 text-slate-900 dark:text-white text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all";

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {serverError && (
        <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-500 dark:text-red-400 text-sm">
          {serverError}
        </div>
      )}

      {/* Transaction Type Switcher */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
          Transaction Type
        </label>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTxType("expense")}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-sm font-semibold transition-all ${
              txType === "expense"
                ? "border-rose-500/60 bg-rose-500/15 text-rose-600 dark:text-rose-400 shadow-sm"
                : "border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60"
            }`}
          >
            <ArrowUpCircle className="w-4 h-4" />
            Expense
          </button>
          <button
            type="button"
            onClick={() => setTxType("income")}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-sm font-semibold transition-all ${
              txType === "income"
                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shadow-sm"
                : "border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60"
            }`}
          >
            <ArrowDownCircle className="w-4 h-4" />
            Income
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="tx-amount"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Amount (₹)
          </label>
          <input
            id="tx-amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="e.g., 1250"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
          {errors.amount && (
            <p className="text-xs text-red-500 mt-1">{errors.amount}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="tx-category"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Category
          </label>
          <select
            id="tx-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          {errors.category && (
            <p className="text-xs text-red-500 mt-1">{errors.category}</p>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor="tx-description"
          className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
        >
          Description
        </label>
        <input
          id="tx-description"
          type="text"
          maxLength={255}
          placeholder={
            txType === "income"
              ? "e.g., Monthly internship stipend"
              : "e.g., Groceries & lunch at campus cafe"
          }
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
        />
        {errors.description && (
          <p className="text-xs text-red-500 mt-1">{errors.description}</p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="tx-date"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Transaction Date
          </label>
          <input
            id="tx-date"
            type="date"
            value={transactionDate}
            onChange={(e) => setTransactionDate(e.target.value)}
            className={inputClass}
          />
          {errors.transaction_date && (
            <p className="text-xs text-red-500 mt-1">{errors.transaction_date}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="tx-payment"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Payment Method
          </label>
          <select
            id="tx-payment"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className={inputClass}
          >
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>
          {errors.payment_method && (
            <p className="text-xs text-red-500 mt-1">{errors.payment_method}</p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
          >
            Cancel
          </button>
        )}
        <motion.button
          type="submit"
          disabled={submitting}
          whileHover={shouldReduceMotion ? undefined : { scale: 1.01 }}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-emerald-500 text-white shadow-glow-blue transition-all disabled:opacity-60"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {isEditing ? "Save Changes" : "Add Transaction"}
        </motion.button>
      </div>
    </form>
  );
}
