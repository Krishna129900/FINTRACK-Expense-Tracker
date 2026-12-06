import { useEffect, useRef, useState } from "react";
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
  prefillData = null,
  prefillVersion = 0,
  resetSignal = 0,
  submitLabel = null,
  onConfirmSubmit = null,
  highlightedFields = [],
  missingFields = [],
  fieldConfidence = null,
  resolvedTypeOverride = null,
  onClearSmart = null,
}) {
  const isEditing = Boolean(initialData?.id);
  const isSmartPrefilled = Boolean(!isEditing && prefillVersion > 0 && prefillData);
  const submitLockRef = useRef(false);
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
  const [merchant, setMerchant] = useState(initialData?.merchant || "");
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
  const lastAppliedPrefillVersionRef = useRef(0);

  const availableCategories =
    txType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  useEffect(() => {
    if (!prefillVersion || !prefillData) return;
    if (lastAppliedPrefillVersionRef.current === prefillVersion) return;
    lastAppliedPrefillVersionRef.current = prefillVersion;
    setErrors({});
    setServerError("");

    const nextType =
      prefillData.transaction_type === "income" ||
      prefillData.transaction_type === "expense"
        ? prefillData.transaction_type
        : "";
    setTxType(nextType);
    const rawAmt = prefillData.amount;
    const numericAmt =
      rawAmt !== null && rawAmt !== undefined && rawAmt !== ""
        ? Number(String(rawAmt).replace(/[₹,\s]/g, ""))
        : NaN;
    setAmount(
      Number.isFinite(numericAmt) && numericAmt > 0 ? numericAmt.toFixed(2) : ""
    );

    const allowedCats =
      nextType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (prefillData.category && allowedCats.includes(prefillData.category)) {
      setCategory(prefillData.category);
    } else if (nextType) {
      setCategory(allowedCats[0]);
    } else {
      setCategory("");
    }

    setMerchant(prefillData.merchant || "");
    setDescription(prefillData.description || "");
    setTransactionDate(prefillData.transaction_date || "");
    setPaymentMethod(
      prefillData.payment_method && PAYMENT_METHODS.includes(prefillData.payment_method)
        ? prefillData.payment_method
        : ""
    );
  }, [prefillVersion, prefillData]);

  useEffect(() => {
    if (!resolvedTypeOverride?.version) return;
    const overrideType = resolvedTypeOverride.type;
    if (overrideType === "income" || overrideType === "expense") {
      setTxType(overrideType);
      setErrors((prev) => ({ ...prev, transaction_type: undefined }));
    }
  }, [resolvedTypeOverride]);

  useEffect(() => {
    if (!resetSignal || isEditing) return;
    lastAppliedPrefillVersionRef.current = 0;
    setErrors({});
    setServerError("");
    setTxType(defaultType);
    setAmount("");
    setCategory(
      defaultType === "income" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]
    );
    setMerchant("");
    setDescription("");
    setTransactionDate(getTodayISO());
    setPaymentMethod(PAYMENT_METHODS[0]);
  }, [resetSignal, isEditing, defaultType]);

  useEffect(() => {
    if (!txType) return;
    if (!availableCategories.includes(category)) {
      setCategory(availableCategories[0]);
    }
  }, [txType, availableCategories, category]);

  const validate = () => {
    const next = {};
    if (txType !== "income" && txType !== "expense") {
      next.transaction_type = "Please confirm whether this is an Expense or Income.";
    }
    const cleanAmtStr = String(amount ?? "").replace(/[₹,\s]/g, "");
    const num = Number(cleanAmtStr);
    if (!cleanAmtStr || Number.isNaN(num) || !Number.isFinite(num) || num <= 0) {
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
    if (submitLockRef.current || submitting) return;
    setServerError("");
    if (!validate()) return;

    submitLockRef.current = true;
    setSubmitting(true);
    const cleanAmount = Number(
      Number(String(amount).replace(/[₹,\s]/g, "")).toFixed(2)
    );
    const payload = {
      transaction_type: txType,
      amount: cleanAmount,
      category,
      description: description.trim(),
      transaction_date: transactionDate,
      payment_method: paymentMethod,
      ...(isSmartPrefilled ? { merchant: merchant.trim() } : {}),
    };

    try {
      const res = isEditing
        ? await transactionsApi.update(initialData.id, payload)
        : onConfirmSubmit && isSmartPrefilled
          ? await onConfirmSubmit(payload)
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
        setTxType(defaultType);
        setAmount("");
        setMerchant("");
        setDescription("");
        setTransactionDate(getTodayISO());
        setPaymentMethod(PAYMENT_METHODS[0]);
        onClearSmart?.();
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
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const isNeedsReview = (field) => {
    const fc = fieldConfidence?.[field];
    return (
      highlightedFields.includes(field) ||
      missingFields.includes(field) ||
      fc === "low" ||
      fc === "missing"
    );
  };

  const renderConfidenceTag = (field, fallbackNote) => {
    if (!isSmartPrefilled) return null;
    if (isNeedsReview(field)) {
      return (
        <span className="text-amber-500 font-medium normal-case">
          {fallbackNote}
        </span>
      );
    }
    const fc = fieldConfidence?.[field];
    if (fc === "high") {
      return (
        <span className="text-emerald-500 font-medium normal-case">
          (Verified)
        </span>
      );
    }
    return null;
  };

  const getInputClass = (field) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-slate-900 dark:text-white text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all ${
      isNeedsReview(field)
        ? "border-amber-500/70 bg-amber-500/5 dark:bg-amber-500/10"
        : "border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0B1220]/80"
    }`;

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
          Transaction Type{" "}
          {renderConfidenceTag("transaction_type", "(Confirm Income or Expense)")}
        </label>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTxType("expense")}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-sm font-semibold transition-all ${
              txType === "expense"
                ? "border-rose-500/60 bg-rose-500/15 text-rose-600 dark:text-rose-400 shadow-sm"
                : isSmartPrefilled && isNeedsReview("transaction_type")
                  ? "border-amber-500/60 bg-amber-500/5 text-slate-700 dark:text-slate-300 hover:bg-rose-500/10"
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
                : isSmartPrefilled && isNeedsReview("transaction_type")
                  ? "border-amber-500/60 bg-amber-500/5 text-slate-700 dark:text-slate-300 hover:bg-emerald-500/10"
                  : "border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60"
            }`}
          >
            <ArrowDownCircle className="w-4 h-4" />
            Income
          </button>
        </div>
        {errors.transaction_type && (
          <p className="text-xs text-red-500 mt-1">{errors.transaction_type}</p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="tx-amount"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Amount (₹){" "}
            {renderConfidenceTag("amount", "(Review / Enter amount)")}
          </label>
          <input
            id="tx-amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="e.g., 1250"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={getInputClass("amount")}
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
            Category{" "}
            {renderConfidenceTag("category", "(Review)")}
          </label>
          <select
            id="tx-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={getInputClass("category")}
          >
            {!category && (
              <option value="" disabled>
                Select category...
              </option>
            )}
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

      {isSmartPrefilled && (
        <div>
          <label
            htmlFor="tx-merchant"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
          >
            Merchant / Shop{" "}
            {renderConfidenceTag("merchant", "(Optional — verify)")}
          </label>
          <input
            id="tx-merchant"
            type="text"
            maxLength={150}
            placeholder="e.g., ABC Restaurant"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            className={getInputClass("merchant")}
          />
        </div>
      )}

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
          className={getInputClass("description")}
        />
        {errors.description && (
          <p className="text-xs text-red-500 mt-1">{errors.description}</p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="tx-date"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Transaction Date{" "}
              {renderConfidenceTag("transaction_date", "(Missing / verify)")}
            </label>
            {isSmartPrefilled && !transactionDate && (
              <button
                type="button"
                onClick={() => setTransactionDate(getTodayISO())}
                className="text-[11px] font-semibold text-blue-500 hover:text-blue-400"
              >
                Use Today
              </button>
            )}
          </div>
          <input
            id="tx-date"
            type="date"
            value={transactionDate}
            onChange={(e) => setTransactionDate(e.target.value)}
            className={getInputClass("transaction_date")}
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
            Payment Method{" "}
            {renderConfidenceTag("payment_method", "(Review)")}
          </label>
          <select
            id="tx-payment"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className={getInputClass("payment_method")}
          >
            {!paymentMethod && (
              <option value="" disabled>
                Select payment method...
              </option>
            )}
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
          {isEditing
            ? "Save Changes"
            : isSmartPrefilled && submitLabel
              ? submitLabel
              : "Add Transaction"}
        </motion.button>
      </div>
    </form>
  );
}
