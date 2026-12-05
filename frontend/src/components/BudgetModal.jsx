import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { budgetsApi } from "../services/api";
import { BUDGET_CATEGORIES, OVERALL_BUDGET_CATEGORY } from "../utils/categories";
import { MONTH_NAMES } from "../utils/formatters";
import Modal from "./ui/Modal";

export default function BudgetModal({
  isOpen,
  onClose,
  initialData = null,
  defaultMonth,
  defaultYear,
  onSuccess,
}) {
  const now = new Date();
  const isEditing = Boolean(initialData?.id);
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();

  const [category, setCategory] = useState(OVERALL_BUDGET_CATEGORY);
  const [amount, setAmount] = useState("");
  const [month, setMonth] = useState(defaultMonth || now.getMonth() + 1);
  const [year, setYear] = useState(defaultYear || now.getFullYear());
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError("");
    if (initialData) {
      setCategory(initialData.category);
      setAmount(String(initialData.amount));
      setMonth(initialData.month);
      setYear(initialData.year);
    } else {
      setCategory(OVERALL_BUDGET_CATEGORY);
      setAmount("");
      setMonth(defaultMonth || now.getMonth() + 1);
      setYear(defaultYear || now.getFullYear());
    }
  }, [isOpen, initialData, defaultMonth, defaultYear]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const num = Number(amount);
    if (!amount || Number.isNaN(num) || num <= 0) {
      setError("Please enter a valid budget amount greater than zero.");
      return;
    }

    setSubmitting(true);
    const payload = {
      category,
      amount: num,
      month: Number(month),
      year: Number(year),
    };

    try {
      const res = isEditing
        ? await budgetsApi.update(initialData.id, payload)
        : await budgetsApi.create(payload);

      showToast({
        title: isEditing ? "Budget Updated" : "Budget Created",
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
      onSuccess?.(res);
      onClose();
    } catch (err) {
      setError(err.message || "Unable to save budget.");
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0B1220]/80 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500";

  const yearOptions = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Budget" : "Set Monthly or Category Budget"}
      subtitle="Control spending limits and receive alerts at 75%, 90%, and 100%."
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-500 dark:text-red-400 text-sm">
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="budget-category"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Budget Scope / Category
          </label>
          <select
            id="budget-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            {BUDGET_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === OVERALL_BUDGET_CATEGORY
                  ? "Overall Monthly Budget (All Expenses)"
                  : cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="budget-amount"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Budget Limit (₹)
          </label>
          <input
            id="budget-amount"
            type="number"
            min="1"
            step="0.01"
            placeholder="e.g., 15000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="budget-month"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Month
            </label>
            <select
              id="budget-month"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className={inputClass}
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx + 1}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="budget-year"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Year
            </label>
            <select
              id="budget-year"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className={inputClass}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-emerald-500 text-white shadow-glow-blue disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {isEditing ? "Update Budget" : "Save Budget"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
