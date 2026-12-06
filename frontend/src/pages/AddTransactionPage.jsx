import { useCallback, useEffect, useState } from "react";
import { ArrowDownCircle, ArrowRight, ArrowUpCircle, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import SmartReceiptScanner from "../components/SmartReceiptScanner";
import TransactionForm from "../components/TransactionForm";
import GlassCard from "../components/ui/GlassCard";
import PageTransition from "../components/ui/PageTransition";
import { useAuth } from "../context/AuthContext";
import { analyticsApi, receiptScannerApi, transactionsApi } from "../services/api";
import { formatCurrency, formatDate } from "../utils/formatters";

export default function AddTransactionPage() {
  const { currency } = useAuth();
  const [recent, setRecent] = useState([]);
  const [summary, setSummary] = useState(null);

  const [detectedReceipt, setDetectedReceipt] = useState(null);
  const [prefillVersion, setPrefillVersion] = useState(0);
  const [resolvedTypeSignal, setResolvedTypeSignal] = useState(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [duplicateOverrideList, setDuplicateOverrideList] = useState([]);

  const loadSnapshot = useCallback(async () => {
    try {
      const [txRes, sumRes] = await Promise.all([
        transactionsApi.list({ page: 1, per_page: 4 }),
        analyticsApi.summary(),
      ]);
      setRecent(txRes.transactions || []);
      setSummary(sumRes);
    } catch {
      // Non-blocking snapshot
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    const handleRefresh = () => loadSnapshot();
    window.addEventListener("fintrack:dashboard-refresh", handleRefresh);
    return () => window.removeEventListener("fintrack:dashboard-refresh", handleRefresh);
  }, [loadSnapshot]);

  const handleReceiptDetected = (receipt) => {
    setDetectedReceipt(receipt);
    setAllowDuplicate(false);
    setDuplicateOverrideList([]);
    setPrefillVersion((v) => v + 1);
  };

  const handleChooseAmbiguousType = (chosenType) => {
    if (!detectedReceipt) return;
    setDetectedReceipt((prev) => ({
      ...prev,
      transaction_type: chosenType,
      type_ambiguous: false,
      review_fields: (prev.review_fields || []).filter(
        (f) => f !== "transaction_type"
      ),
    }));
    // Update only the transaction type without resetting user-edited amount or details
    setResolvedTypeSignal({ type: chosenType, version: Date.now() });
  };

  const handleClearSmart = () => {
    setDetectedReceipt(null);
    setAllowDuplicate(false);
    setDuplicateOverrideList([]);
    setPrefillVersion(0);
    setResolvedTypeSignal(null);
    setResetSignal((s) => s + 1);
  };

  const handleConfirmScannedTransaction = async (formPayload) => {
    try {
      const res = await receiptScannerApi.confirm({
        ...formPayload,
        merchant: formPayload.merchant || detectedReceipt?.merchant || "",
        invoice_number: detectedReceipt?.invoice_number || "",
        transaction_reference: detectedReceipt?.transaction_reference || "",
        transaction_time: detectedReceipt?.transaction_time || "",
        gst_amount: detectedReceipt?.gst_amount ?? null,
        source_type: detectedReceipt?.source_type || "gallery",
        confidence: detectedReceipt?.confidence || "medium",
        allow_duplicate: allowDuplicate,
      });
      window.dispatchEvent(new CustomEvent("fintrack:dashboard-refresh"));
      return res;
    } catch (err) {
      if (err?.status === 409 && err?.data?.potential_duplicates) {
        setDuplicateOverrideList(err.data.potential_duplicates);
      }
      throw err;
    }
  };

  const handleTransactionSuccess = () => {
    loadSnapshot();
    window.dispatchEvent(new CustomEvent("fintrack:dashboard-refresh"));
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Add Transaction
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Record a new income or expense entry in Indian Rupees (₹).
          </p>
        </div>
        <Link
          to="/dashboard/transactions"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-500 hover:text-blue-400"
        >
          View All Transactions
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <GlassCard className="lg:col-span-7 p-6 sm:p-8 space-y-6">
          <SmartReceiptScanner
            currency={currency}
            detectedReceipt={detectedReceipt}
            onReceiptDetected={handleReceiptDetected}
            onChooseAmbiguousType={handleChooseAmbiguousType}
            allowDuplicate={allowDuplicate}
            onToggleAllowDuplicate={setAllowDuplicate}
            duplicateOverrideList={duplicateOverrideList}
            onClearReceipt={handleClearSmart}
          />

          <div className="flex items-center gap-3" aria-hidden="true">
            <div className="flex-1 border-t border-slate-200/80 dark:border-slate-700/60" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {detectedReceipt ? "Review & Edit Before Confirming" : "Or Enter Manually"}
            </span>
            <div className="flex-1 border-t border-slate-200/80 dark:border-slate-700/60" />
          </div>

          <TransactionForm
            onSuccess={handleTransactionSuccess}
            prefillData={detectedReceipt}
            prefillVersion={prefillVersion}
            resetSignal={resetSignal}
            submitLabel="Confirm & Add Transaction"
            onConfirmSubmit={handleConfirmScannedTransaction}
            highlightedFields={detectedReceipt?.review_fields || []}
            missingFields={detectedReceipt?.missing_fields || []}
            fieldConfidence={detectedReceipt?.field_confidence || null}
            resolvedTypeOverride={resolvedTypeSignal}
            onClearSmart={handleClearSmart}
          />
        </GlassCard>

        <div className="lg:col-span-5 space-y-5">
          {summary && (
            <GlassCard className="p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Live Available Balance
              </p>
              <p className="text-3xl font-extrabold font-mono text-slate-900 dark:text-white">
                {formatCurrency(summary.total_balance, currency)}
              </p>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/50 text-xs">
                <div>
                  <span className="text-slate-400">This Month Income</span>
                  <p className="font-mono font-bold text-emerald-500 mt-0.5">
                    {formatCurrency(summary.current_month.income, currency)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">This Month Expenses</span>
                  <p className="font-mono font-bold text-rose-500 mt-0.5">
                    {formatCurrency(summary.current_month.expenses, currency)}
                  </p>
                </div>
              </div>
            </GlassCard>
          )}

          <GlassCard className="p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Recently Added
            </h2>
            {recent.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your latest recorded entries will appear right here.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {recent.map((tx) => {
                  const isInc = tx.transaction_type === "income";
                  return (
                    <div
                      key={tx.id}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isInc ? (
                          <ArrowDownCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <ArrowUpCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {tx.description}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tx.category} • {formatDate(tx.transaction_date)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          isInc ? "text-emerald-500" : "text-rose-500"
                        }`}
                      >
                        {isInc ? "+" : "-"}
                        {formatCurrency(tx.amount, currency)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>

          <GlassCard className="p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Every expense automatically updates your dashboard balance,
              analytics charts, and monthly/category budget alerts in real time.
            </p>
          </GlassCard>
        </div>
      </div>
    </PageTransition>
  );
}
