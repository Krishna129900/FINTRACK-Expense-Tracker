import re
from datetime import date, timedelta
from decimal import Decimal
from sqlalchemy import desc
from app.models.receipt import ReceiptMetadata
from app.models.transaction import Transaction

_STOPWORDS = {
    "the",
    "and",
    "pvt",
    "ltd",
    "private",
    "limited",
    "llp",
    "inc",
    "store",
    "shop",
    "payment",
    "receipt",
    "invoice",
    "bill",
    "paid",
    "for",
    "via",
    "upi",
    "ref",
}


def _normalize_tokens(text: str | None) -> set[str]:
    if not text:
        return set()
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {w for w in words if len(w) >= 2 and w not in _STOPWORDS}


def find_potential_duplicates(
    user_id: int,
    amount: float | Decimal | None = None,
    transaction_date: date | None = None,
    merchant: str | None = None,
    description: str | None = None,
    invoice_number: str | None = None,
    transaction_reference: str | None = None,
) -> list[dict]:
    """
    Compare extracted receipt data against the authenticated user's existing transactions
    and receipt metadata to surface potential duplicates before saving.
    """
    inv_norm = (invoice_number or "").strip().lower()
    ref_norm = (transaction_reference or "").strip().lower()
    merchant_tokens = _normalize_tokens(merchant) or _normalize_tokens(description)

    amt_val: float | None = None
    if amount is not None:
        try:
            amt_val = round(float(amount), 2)
        except (TypeError, ValueError):
            amt_val = None

    recent_rows = (
        Transaction.query.filter_by(user_id=user_id)
        .order_by(desc(Transaction.transaction_date), desc(Transaction.id))
        .limit(150)
        .all()
    )
    meta_by_tx = {
        m.transaction_id: m
        for m in ReceiptMetadata.query.filter_by(user_id=user_id)
        .order_by(desc(ReceiptMetadata.id))
        .limit(150)
        .all()
    }

    matches: list[dict] = []
    for tx in recent_rows:
        meta = meta_by_tx.get(tx.id)
        reasons: list[str] = []
        score = 0

        if inv_norm and meta and (meta.invoice_number or "").strip().lower() == inv_norm:
            score += 6
            reasons.append(f"Matching invoice number ({meta.invoice_number})")

        if ref_norm:
            meta_ref = ((meta.transaction_reference or "") if meta else "").strip().lower()
            desc_lower = (tx.description or "").lower()
            if meta_ref == ref_norm or ref_norm in desc_lower:
                score += 6
                reasons.append(f"Matching reference ({transaction_reference})")

        same_amount = False
        if amt_val is not None:
            tx_amt = round(float(tx.amount), 2)
            if abs(tx_amt - amt_val) < 0.01:
                same_amount = True
                score += 3
                reasons.append(f"Same amount (₹{tx_amt:,.2f})")

        same_date = False
        near_date = False
        if transaction_date is not None and tx.transaction_date is not None:
            delta_days = abs((tx.transaction_date - transaction_date).days)
            if delta_days == 0:
                same_date = True
                score += 3
                reasons.append(f"Same date ({tx.transaction_date.isoformat()})")
            elif delta_days == 1:
                near_date = True
                score += 1
                reasons.append(f"Close date ({tx.transaction_date.isoformat()})")

        tx_tokens = _normalize_tokens(tx.description)
        if meta and meta.merchant:
            tx_tokens |= _normalize_tokens(meta.merchant)
        overlap = merchant_tokens & tx_tokens
        merchant_match = bool(overlap)
        if merchant_match:
            score += 2
            reasons.append("Similar merchant/description")

        # Trigger duplicate warning on strong identifier OR (same amount AND (same date OR (near date and merchant)))
        is_duplicate_candidate = (
            score >= 6
            and (
                (inv_norm and any("invoice number" in r.lower() for r in reasons))
                or (ref_norm and any("reference" in r.lower() for r in reasons))
                or (same_amount and same_date)
                or (same_amount and near_date and merchant_match)
                or (same_amount and merchant_match)
            )
        )
        # Also catch exact same amount + exact same date without needing merchant match (score == 6)
        if is_duplicate_candidate:
            item = tx.to_dict()
            if meta:
                item["merchant"] = meta.merchant
                item["invoice_number"] = meta.invoice_number
                item["transaction_reference"] = meta.transaction_reference
            item["match_reasons"] = reasons
            item["match_score"] = score
            matches.append(item)

    matches.sort(key=lambda m: (m["match_score"], m["id"]), reverse=True)
    return matches[:5]
