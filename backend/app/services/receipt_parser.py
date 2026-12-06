import json
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from io import BytesIO
from urllib.parse import parse_qs, unquote, urlparse
import requests
from flask import current_app
from pypdf import PdfReader
from app.services.receipt_security import (
    ReceiptSecurityError,
    extract_html_text,
    redact_payment_secrets,
    sanitize_uploaded_image_bytes,
    to_data_url,
    validate_pdf_bytes,
)
from app.utils.constants import (
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
)

# Avoid double-counting taxes/subtotals when picking primary payable amount
_GRAND_TOTAL_LABELS = (
    "grand total",
    "total payable",
    "net payable",
    "net salary",
    "net pay",
    "final total",
    "bill total",
    "invoice total",
    "order total",
    "amount payable",
    "amount paid",
    "paid amount",
    "credited amount",
    "amount credited",
    "amount debited",
    "total amount",
    "net amount",
    "कुल राशि",
    "देय राशि",
    "कुल योग",
)
_SUBTOTAL_LABELS = ("sub total", "subtotal", "taxable amount", "taxable value", "item total", "total before tax")
_TAX_LABELS = ("cgst", "sgst", "igst", "utgst", "gst", "vat", "service tax", "tax")
_TIP_LABELS = (
    "service charge",
    "delivery charge",
    "delivery fee",
    "packing charge",
    "packaging",
    "handling fee",
    "platform fee",
    "convenience fee",
    "tip",
    "gratuity",
    "surcharge",
)
_DISCOUNT_LABELS = ("discount", "promo", "coupon", "savings", "rebate", "less:", "total saved", "छूट")
_BALANCE_NOISE_LABELS = (
    "balance due",
    "remaining balance",
    "cash tendered",
    "amount tendered",
    "change due",
    "change returned",
    "round off",
    "rounding",
)

_AMOUNT_RE = re.compile(
    r"(?:₹|INR|Rs\.?|USD|\$|EUR|€|GBP|£)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\b"
)

_MONTH_NAMES = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}

_EXPENSE_CATEGORY_KEYWORDS = {
    "Food": (
        "restaurant",
        "cafe",
        "coffee",
        "bakery",
        "bistro",
        "kitchen",
        "dhaba",
        "biryani",
        "pizza",
        "burger",
        "swiggy",
        "zomato",
        "eatery",
        "dine",
        "takeaway",
        "fssai",
        "sweet",
        "canteen",
        "breakfast",
        "lunch",
        "dinner",
        "beverages",
        "food",
        "रेस्टोरेंट",
        "भोजन",
    ),
    "Shopping": (
        "grocery",
        "groceries",
        "supermarket",
        "superstore",
        "hypermarket",
        "dmart",
        "bigbasket",
        "blinkit",
        "zepto",
        "instamart",
        "reliance fresh",
        "mart",
        "kirana",
        "retail",
        "apparel",
        "fashion",
        "clothing",
        "garment",
        "boutique",
        "menswear",
        "womenswear",
        "footwear",
        "shoes",
        "amazon",
        "flipkart",
        "myntra",
        "ajio",
        "store",
        "mall",
        "shopping",
        "electronics",
        "किराना",
    ),
    "Transportation": (
        "petrol",
        "diesel",
        "fuel",
        "hpcl",
        "bpcl",
        "iocl",
        "indian oil",
        "bharat petroleum",
        "pump",
        "uber",
        "ola",
        "rapido",
        "cab",
        "auto",
        "metro",
        "toll",
        "fastag",
        "parking",
        "ev charging",
        "पेट्रोल",
        "ईंधन",
    ),
    "Education": (
        "college fee",
        "tuition fee",
        "school fee",
        "exam fee",
        "semester fee",
        "admission fee",
        "university",
        "institute",
        "academy",
        "coaching",
        "course",
        "udemy",
        "coursera",
        "textbook",
        "stationery",
        "library",
        "tuition",
    ),
    "Healthcare": (
        "pharmacy",
        "medical",
        "hospital",
        "clinic",
        "diagnostic",
        "pathology",
        "lab",
        "apollo",
        "medplus",
        "1mg",
        "pharmeasy",
        "doctor",
        "consultation",
        "medicine",
        "tablet",
        "dental",
        "optical",
        "health",
    ),
    "Entertainment": (
        "movie",
        "cinema",
        "pvr",
        "inox",
        "bookmyshow",
        "netflix",
        "spotify",
        "prime video",
        "hotstar",
        "concert",
        "gaming",
        "ticket",
        "theatre",
        "multiplex",
    ),
    "Rent": (
        "house rent",
        "monthly rent",
        "rent receipt",
        "pg rent",
        "hostel rent",
        "lease",
        "landlord",
        "tenancy",
    ),
    "Bills": (
        "electricity",
        "power bill",
        "kwh",
        "units consumed",
        "meter no",
        "consumer no",
        "discom",
        "water bill",
        "gas bill",
        "piped gas",
        "broadband",
        "wifi",
        "internet bill",
        "mobile recharge",
        "postpaid",
        "prepaid",
        "jio",
        "airtel",
        "vodafone",
        "vi ",
        "bsnl",
        "dth",
        "bescom",
        "mseb",
        "tata power",
        "utility bill",
        "बिजली",
    ),
    "Travel": (
        "flight",
        "airlines",
        "indigo",
        "air india",
        "vistara",
        "akasa",
        "irctc",
        "railway",
        "train ticket",
        "bus ticket",
        "redbus",
        "hotel",
        "resort",
        "oyo",
        "makemytrip",
        "goibibo",
        "cleartrip",
        "boarding pass",
        "booking.com",
    ),
}

_INCOME_CATEGORY_KEYWORDS = {
    "Salary": (
        "salary slip",
        "payslip",
        "pay slip",
        "monthly salary",
        "net salary",
        "net pay",
        "salary credited",
        "payroll",
        "stipend credited",
        "monthly stipend",
        "employee id",
        "basic pay",
        "employer",
        "वेतन",
    ),
    "Freelancing": (
        "freelance",
        "freelancing",
        "consulting fee",
        "consultant payout",
        "retainer payout",
        "milestone payment",
        "upwork",
        "fiverr",
        "toptal",
        "contractor payout",
        "client payout",
    ),
    "Scholarship": (
        "scholarship",
        "fellowship",
        "merit grant",
        "education grant",
        "scholarship credited",
        "scholarship award",
        "छात्रवृत्ति",
    ),
    "Business": (
        "merchant settlement",
        "settlement credited",
        "razorpay settlement",
        "stripe payout",
        "business payout",
        "sales payout",
        "payout credited",
        "vendor settlement",
        "commission credited",
    ),
    "Other Income": (
        "refund credited",
        "refund processed",
        "refund issued",
        "amount refunded",
        "cashback credited",
        "cashback received",
        "interest credited",
        "dividend credited",
        "payment received",
        "credited to your",
        "received from",
        "रिफंड",
    ),
}

_MCC_TO_CATEGORY = {
    "5812": "Food",
    "5814": "Food",
    "5811": "Food",
    "5411": "Shopping",
    "5499": "Shopping",
    "5311": "Shopping",
    "5541": "Transportation",
    "5542": "Transportation",
    "4121": "Transportation",
    "5912": "Healthcare",
    "8011": "Healthcare",
    "8062": "Healthcare",
    "8211": "Education",
    "8220": "Education",
    "8299": "Education",
    "7832": "Entertainment",
    "7922": "Entertainment",
    "4511": "Travel",
    "7011": "Travel",
    "4112": "Travel",
    "4900": "Bills",
    "4814": "Bills",
}

_HEADER_NOISE = {
    "tax invoice",
    "invoice",
    "receipt",
    "payment receipt",
    "cash memo",
    "bill",
    "welcome",
    "original for recipient",
    "customer copy",
    "thank you",
    "payslip",
    "salary slip",
    "transaction confirmation",
}


def extract_pdf_content(pdf_bytes: bytes) -> dict:
    """Safely extract text (or embedded image if scanned PDF) from a PDF receipt."""
    validate_pdf_bytes(pdf_bytes)
    try:
        reader = PdfReader(BytesIO(pdf_bytes), strict=False)
    except Exception as exc:
        raise ReceiptSecurityError("Could not read PDF receipt. Verify the file is not corrupted.") from exc

    if reader.is_encrypted:
        raise ReceiptSecurityError(
            "Password-protected PDFs are not supported. Please unlock or upload a receipt screenshot."
        )

    texts: list[str] = []
    max_pages = min(len(reader.pages), 5)
    for idx in range(max_pages):
        page_text = reader.pages[idx].extract_text() or ""
        if page_text.strip():
            texts.append(page_text.strip())

    combined = redact_payment_secrets("\n".join(texts))[:80000].strip()
    if len(combined) >= 20:
        return {"text": combined, "needs_client_ocr": False, "sanitized_image_data_url": None}

    # Scanned/image-only PDF: extract first valid raster image safely
    for idx in range(min(len(reader.pages), 2)):
        page = reader.pages[idx]
        try:
            images = list(page.images)
        except Exception:
            images = []
        for img_obj in images[:2]:
            try:
                clean_bytes, mime, decoded = sanitize_uploaded_image_bytes(
                    img_obj.data, img_obj.name or "pdf-page.png"
                )
                if decoded:
                    return {
                        "text": combined,
                        "needs_client_ocr": True,
                        "sanitized_image_data_url": to_data_url(clean_bytes, mime),
                    }
            except ReceiptSecurityError:
                continue

    if combined:
        return {"text": combined, "needs_client_ocr": False, "sanitized_image_data_url": None}

    raise ReceiptSecurityError(
        "No readable text or image was found in this PDF. Try uploading a clear screenshot or photo."
    )


def _to_decimal_amount(raw: str | float | int | None) -> float | None:
    if raw is None or isinstance(raw, bool):
        return None
    cleaned = re.sub(r"[^0-9.]", "", str(raw).replace(",", ""))
    if not cleaned or cleaned.count(".") > 1:
        return None
    try:
        dec = Decimal(cleaned).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if Decimal("0.50") <= dec <= Decimal("100000000"):
            return float(dec)
    except InvalidOperation:
        return None
    return None


_DATE_SUBSTR_RE = re.compile(
    r"\b(?:20[0-3][0-9][-/](?:0?[1-9]|1[0-2])[-/](?:0?[1-9]|[12][0-9]|3[01])|"
    r"(?:0?[1-9]|[12][0-9]|3[01])[/\-.](?:0?[1-9]|1[0-2])[/\-.](?:20)?[0-9]{2}|"
    r"(?:0?[1-9]|[12][0-9]|3[01])(?:st|nd|rd|th)?[\s,\-/]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s,\-/]+20[0-3][0-9]|"
    r"(?:0?[1-9]|1[0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?(?:\s*(?:am|pm))?)\b",
    re.IGNORECASE,
)


_OCR_SPACE_THOUSANDS_RE = re.compile(
    r"(?i)((?:₹|inr|rs\.?|total|amount|payable|paid|subtotal|grand)\s*[:\-]?\s*)([1-9][0-9]{0,2})\s+([0-9]{3}(?:\.[0-9]{2})?)\b"
)


def _normalize_ocr_text(raw_text: str) -> str:
    """Clean common thermal/camera OCR misreads on currency symbols and digits."""
    if not raw_text:
        return ""
    text = raw_text.replace("\u20b9", "₹").replace("R$", "Rs ").replace("Rs,", "Rs ")
    # Fix OCR '?' / 'F' directly preceding monetary digits after labels (e.g., "Grand Total: ?540")
    text = re.sub(
        r"(?i)((?:total|amount|payable|paid|subtotal|cgst|sgst|gst|discount|balance)\s*[:\-]?\s*)[?F]\s*([0-9])",
        r"\1₹\2",
        text,
    )
    # Fix uppercase O confused for 0 inside numeric tokens (e.g., "45O.00" -> "450.00", ".5O" -> ".50")
    text = re.sub(r"(?<=[0-9.])O(?=[0-9.\b])", "0", text)
    text = re.sub(r"(?<=\b)O(?=\.[0-9]{2}\b)", "0", text)
    text = _OCR_SPACE_THOUSANDS_RE.sub(r"\1\2,\3", text)
    return text


def _extract_amounts_and_taxes(text: str) -> dict:
    """
    Extract final payable total, subtotal, GST/tax, discount, and charges
    with arithmetic consistency validation so intermediate lines never override Grand Total.
    """
    normalized = _normalize_ocr_text(text)
    lines = [line.strip() for line in normalized.splitlines() if line.strip()]
    primary_candidates: list[tuple[int, float]] = []
    subtotal_val: float | None = None
    gst_parts: list[float] = []
    explicit_gst_total: float | None = None
    discount_val: float | None = None
    charges_total: float = 0.0
    balance_fallback: float | None = None
    numeric_pool: set[float] = set()

    for line in lines:
        low = line.lower()
        is_discount_line = any(lbl in low for lbl in _DISCOUNT_LABELS)
        # Mask date/time tokens so numbers like 2026-12-06 don't pose as amounts
        scrubbed_line = _DATE_SUBSTR_RE.sub(" ", line)
        found_nums: list[float] = []
        has_currency = bool(re.search(r"(?:₹|rs\.?|inr)", scrubbed_line, re.IGNORECASE))

        for m in _AMOUNT_RE.finditer(scrubbed_line):
            raw_num = m.group(1)
            # Ignore percentages like 18% or hyphenated invoice/order ID suffixes
            end_idx = m.end()
            start_idx = m.start()
            after_char = scrubbed_line[end_idx : end_idx + 1]
            before_char = scrubbed_line[start_idx - 1 : start_idx] if start_idx > 0 else ""
            if after_char == "%" or after_char in ("-", "/"):
                continue
            if before_char == "/" or (before_char == "-" and not is_discount_line):
                continue
            digits_only = raw_num.replace(",", "").split(".")[0]
            if len(digits_only) >= 8 and not has_currency and "." not in raw_num:
                continue
            val = _to_decimal_amount(raw_num)
            if val is not None and val > 0:
                found_nums.append(val)
                numeric_pool.add(val)

        if not found_nums:
            continue

        line_val = found_nums[-1]

        if any(lbl in low for lbl in _SUBTOTAL_LABELS) and not any(
            gt in low for gt in _GRAND_TOTAL_LABELS
        ):
            if subtotal_val is None:
                subtotal_val = line_val
            continue

        if is_discount_line:
            if discount_val is None:
                discount_val = line_val
            continue

        if any(re.search(rf"\b{re.escape(lbl)}\b", low) for lbl in ("cgst", "sgst", "igst", "utgst")):
            if "cgst" in low and "sgst" in low and len(found_nums) >= 2:
                gst_parts.extend(found_nums[-2:])
            else:
                gst_parts.append(line_val)
            continue

        if re.search(r"\b(total\s*gst|gst|service\s*tax|tax)\b", low) and "invoice" not in low and "gstin" not in low:
            if explicit_gst_total is None and "total amount" not in low and "grand total" not in low and "net payable" not in low:
                explicit_gst_total = line_val
                continue

        if any(lbl in low for lbl in _TIP_LABELS):
            charges_total = round(charges_total + line_val, 2)
            continue

        if any(lbl in low for lbl in _BALANCE_NOISE_LABELS):
            if "balance due" in low and line_val >= 1.0 and balance_fallback is None:
                balance_fallback = line_val
            continue

        if any(lbl in low for lbl in _GRAND_TOTAL_LABELS):
            # Prefer amount directly following the grand-total label if multiple numbers exist on a single line
            labeled_amt = None
            for lbl in _GRAND_TOTAL_LABELS:
                lbl_match = re.search(
                    rf"{re.escape(lbl)}\s*[:\-]?\s*(?:₹|INR|Rs\.?|USD|\$)?\s*([0-9,]{{1,12}}(?:\.[0-9]{{1,2}})?)",
                    scrubbed_line,
                    re.IGNORECASE,
                )
                if lbl_match:
                    labeled_amt = _to_decimal_amount(lbl_match.group(1))
                    if labeled_amt is not None:
                        break
            picked_val = labeled_amt if labeled_amt is not None else line_val
            priority = (
                110
                if any(
                    k in low
                    for k in (
                        "grand total",
                        "total payable",
                        "net payable",
                        "net salary",
                        "net pay",
                        "amount paid",
                        "paid amount",
                        "कुल राशि",
                        "देय राशि",
                    )
                )
                else 90
            )
            if has_currency:
                priority += 5
            primary_candidates.append((priority, picked_val))
            continue

        # Standalone "Total: ₹450" or "Amount: ₹450"
        if re.search(r"(?:\btotal\b|\bamount\b|\bpayable\b|\bnet\b|\bfare\b|\bfee\b|\bpaid\b|\bcredited\b|\breceived\b|कुल|राशि)", low) and not any(
            bad in low for bad in ("qty", "item", "savings", "mrp", "before tax", "balance")
        ):
            priority = 70 + (10 if has_currency else 0)
            primary_candidates.append((priority, line_val))
            continue

        if has_currency:
            primary_candidates.append((30, line_val))

    gst_amount = None
    if gst_parts:
        gst_amount = round(sum(gst_parts), 2)
    elif explicit_gst_total is not None:
        gst_amount = round(explicit_gst_total, 2)

    # Arithmetic cross-validation: Subtotal + GST + Service Charges - Discount == Payable Total
    math_verified = False
    if subtotal_val is not None:
        expected_total = round(
            subtotal_val + (gst_amount or 0.0) + charges_total - (discount_val or 0.0),
            2,
        )
        if expected_total > 0:
            boosted: list[tuple[int, float]] = []
            matched_existing = False
            for prio, cand in primary_candidates:
                if abs(cand - expected_total) <= 2.0 and prio >= 65:
                    boosted.append((prio + 60, cand))
                    matched_existing = True
                    math_verified = True
                else:
                    boosted.append((prio, cand))
            if not matched_existing:
                for pool_val in numeric_pool:
                    if abs(pool_val - expected_total) <= 1.5:
                        boosted.append((135, pool_val))
                        math_verified = True
                        break
            primary_candidates = boosted

    if not primary_candidates and balance_fallback is not None:
        primary_candidates.append((50, balance_fallback))

    final_amount = None
    positive_candidates = [(p, v) for p, v in primary_candidates if v is not None and v > 0]
    if positive_candidates:
        positive_candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
        final_amount = round(positive_candidates[0][1], 2)
        if final_amount <= 0:
            final_amount = None

    return {
        "amount": final_amount,
        "subtotal": subtotal_val,
        "gst_amount": gst_amount,
        "discount": discount_val,
        "tip": round(charges_total, 2) if charges_total > 0 else None,
        "math_verified": math_verified,
        "numeric_pool": sorted(numeric_pool),
    }


def _extract_date_and_time(text: str) -> tuple[str | None, str | None]:
    iso_date: str | None = None
    tx_time: str | None = None

    # 1. YYYY-MM-DD or YYYY/MM/DD
    m = re.search(r"\b(20[0-3][0-9])[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12][0-9]|3[01])\b", text)
    if m:
        try:
            iso_date = date(int(m.group(1)), int(m.group(2)), int(m.group(3))).isoformat()
        except ValueError:
            iso_date = None

    # 2. 06 December 2026 / 06 Dec 2026 / 06-Dec-2026
    if not iso_date:
        m = re.search(
            r"\b(0?[1-9]|[12][0-9]|3[01])(?:st|nd|rd|th)?[\s,\-/]+([A-Za-z]{3,9})[\s,\-/]+(20[0-3][0-9])\b",
            text,
            re.IGNORECASE,
        )
        if m:
            month_num = _MONTH_NAMES.get(m.group(2).lower())
            if month_num:
                try:
                    iso_date = date(int(m.group(3)), month_num, int(m.group(1))).isoformat()
                except ValueError:
                    iso_date = None

    # 3. Dec 06, 2026 / December 06 2026
    if not iso_date:
        m = re.search(
            r"\b([A-Za-z]{3,9})[\s,\-]+(0?[1-9]|[12][0-9]|3[01])(?:st|nd|rd|th)?[\s,]+(20[0-3][0-9])\b",
            text,
            re.IGNORECASE,
        )
        if m:
            month_num = _MONTH_NAMES.get(m.group(1).lower())
            if month_num:
                try:
                    iso_date = date(int(m.group(3)), month_num, int(m.group(2))).isoformat()
                except ValueError:
                    iso_date = None

    # 4. DD/MM/YYYY or DD-MM-YYYY or DD.MM.YY
    if not iso_date:
        m = re.search(r"\b(0?[1-9]|[12][0-9]|3[01])[/\-.](0?[1-9]|1[0-2])[/\-.]((?:20)?[0-9]{2})\b", text)
        if m:
            day = int(m.group(1))
            month = int(m.group(2))
            year_raw = m.group(3)
            year = int(year_raw) if len(year_raw) == 4 else 2000 + int(year_raw)
            try:
                iso_date = date(year, month, day).isoformat()
            except ValueError:
                try:
                    iso_date = date(year, day, month).isoformat()
                except ValueError:
                    iso_date = None

    # Time extraction (HH:MM AM/PM or 24h HH:MM)
    tm = re.search(r"\b((?:0?[1-9]|1[0-2]):[0-5][0-9](?::[0-5][0-9])?\s*(?:AM|PM))\b", text, re.IGNORECASE)
    if tm:
        tx_time = re.sub(r"\s+", " ", tm.group(1).upper()).strip()
    else:
        tm24 = re.search(r"(?:time|at)\s*[:\-]?\s*\b([01]?[0-9]|2[0-3]):([0-5][0-9])\b", text, re.IGNORECASE)
        if tm24:
            tx_time = f"{int(tm24.group(1)):02d}:{tm24.group(2)}"

    return iso_date, tx_time


def _extract_identifiers_and_merchant(text: str) -> dict:
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in text.splitlines() if ln.strip()]

    invoice_number = None
    inv_match = re.search(
        r"(?i)\b(?:tax\s*invoice\s*no|invoice\s*no|inv\s*no|inv\s*#|bill\s*no|receipt\s*no|order\s*id|order\s*no)\b\s*[:#\-]?\s*([A-Za-z0-9\-/]{3,40})",
        text,
    )
    if inv_match:
        invoice_number = inv_match.group(1).strip()

    tx_ref = None
    ref_match = re.search(
        r"(?i)\b(?:utr(?:\s*no)?|rrn|upi\s*ref(?:\s*no)?|txn\s*id|transaction\s*(?:id|ref(?:erence)?)|ref(?:erence)?\s*(?:no|id)|imps\s*ref|neft\s*ref)\b\s*[:#\-]?\s*([A-Za-z0-9\-]{6,60})",
        text,
    )
    if ref_match:
        tx_ref = ref_match.group(1).strip()

    merchant = None
    explicit_merchant = re.search(
        r"(?im)^\s*(?:merchant|vendor|shop|store|restaurant|employer|company|billed\s*by|issued\s*by|paid\s*to|received\s*from)\s*[:\-]\s*([^\n]{2,100})$",
        text,
    )
    if explicit_merchant:
        merchant = explicit_merchant.group(1).strip(" .:-")
    else:
        raw_segments: list[str] = []
        for line in lines[:7]:
            raw_segments.extend(seg.strip() for seg in re.split(r"\s{2,}", line) if seg.strip())
        for line in raw_segments[:10]:
            low = line.lower().strip(" .:-#*=")
            if len(low) < 3 or len(line) > 85:
                continue
            if low in _HEADER_NOISE:
                continue
            if re.search(r"(?:gstin|phone|tel|mob|www\.|http|@|^\d+[/\-]\d+|date\s*:|invoice\s*no|total\s*amount)", low):
                continue
            if sum(ch.isalpha() for ch in line) < 3:
                continue
            merchant = line.strip(" .:-#*=")
            break

    return {
        "merchant": merchant[:150] if merchant else None,
        "invoice_number": invoice_number[:100] if invoice_number else None,
        "transaction_reference": tx_ref[:120] if tx_ref else None,
    }


def _detect_payment_method(text: str) -> str | None:
    low = text.lower()
    if any(k in low for k in ("upi", "gpay", "google pay", "phonepe", "paytm", "bhim", "@ok", "@ybl", "@ibl", "vpa")):
        return "UPI"
    if any(k in low for k in ("credit card", "visa credit", "mastercard credit", "amex", "cc ending")):
        return "Credit Card"
    if any(k in low for k in ("debit card", "rupay debit", "atm card", "dc ending", "pos purchase")):
        return "Debit Card"
    if "card" in low and any(k in low for k in ("visa", "mastercard", "rupay", "ending", "swipe")):
        return "Debit Card"
    if any(k in low for k in ("net banking", "netbanking", "internet banking")):
        return "Net Banking"
    if any(k in low for k in ("neft", "rtgs", "imps", "bank transfer", "wire transfer", "direct deposit", "account transfer")):
        return "Bank Transfer"
    if any(k in low for k in ("wallet", "amazon pay", "mobikwik", "freecharge")):
        return "Wallet"
    if any(k in low for k in ("cash", "cash tendered", "paid in cash")):
        return "Cash"
    return None


def _classify_transaction_and_category(text: str, merchant: str | None = None) -> dict:
    combined = f"{merchant or ''}\n{text}".lower()

    # Check income category scores first (with explicit credit/payout context)
    income_scores: dict[str, int] = {cat: 0 for cat in INCOME_CATEGORIES}
    for cat, words in _INCOME_CATEGORY_KEYWORDS.items():
        for w in words:
            if w in combined:
                income_scores[cat] += 2

    # Disambiguate fee receipts ("college fee", "tuition fee paid") vs Scholarship credit
    is_fee_paid = any(k in combined for k in ("college fee", "tuition fee", "school fee", "exam fee", "fee receipt", "semester fee"))
    if is_fee_paid and "scholarship" not in combined and "grant credited" not in combined:
        income_scores["Scholarship"] = 0

    best_income_cat = max(income_scores, key=lambda c: income_scores[c])
    best_income_score = income_scores[best_income_cat]

    # Check expense category scores
    expense_scores: dict[str, int] = {cat: 0 for cat in EXPENSE_CATEGORIES}
    for cat, words in _EXPENSE_CATEGORY_KEYWORDS.items():
        for w in words:
            if w in combined:
                expense_scores[cat] += 2

    best_expense_cat = max(expense_scores, key=lambda c: expense_scores[c])
    best_expense_score = expense_scores[best_expense_cat]

    # Payment polarity cues
    strong_income_cues = sum(
        1
        for k in (
            "credited to your",
            "salary credited",
            "amount refunded",
            "refund credited",
            "refund processed",
            "money received",
            "payment received",
            "received from",
            "stipend credited",
            "net salary",
            "payslip",
            "pay slip",
            "payout credited",
            "scholarship credited",
            "cashback credited",
        )
        if k in combined
    )
    strong_expense_cues = sum(
        1
        for k in (
            "debited",
            "paid to",
            "tax invoice",
            "gstin",
            "cgst",
            "sgst",
            "subtotal",
            "grand total",
            "bill to",
            "cash memo",
            "table no",
            "order total",
            "fee paid",
            "receipt of payment made",
        )
        if k in combined
    )

    generic_confirmation = any(
        k in combined for k in ("payment confirmation", "transaction successful", "payment successful", "transfer successful")
    )

    if best_income_score >= 2 and best_income_score > best_expense_score and strong_expense_cues <= 1:
        return {
            "transaction_type": "income",
            "category": best_income_cat,
            "type_ambiguous": False,
            "ambiguity_reason": None,
        }

    if strong_income_cues >= 1 and strong_expense_cues == 0 and best_expense_score == 0:
        inferred_cat = best_income_cat if best_income_score > 0 else "Other Income"
        return {
            "transaction_type": "income",
            "category": inferred_cat,
            "type_ambiguous": False,
            "ambiguity_reason": None,
        }

    if best_expense_score >= 2 and strong_income_cues == 0:
        return {
            "transaction_type": "expense",
            "category": best_expense_cat,
            "type_ambiguous": False,
            "ambiguity_reason": None,
        }

    if strong_expense_cues >= 1 and strong_income_cues == 0:
        return {
            "transaction_type": "expense",
            "category": best_expense_cat if best_expense_score > 0 else "Other",
            "type_ambiguous": False,
            "ambiguity_reason": None,
        }

    # Conflicting signals or ambiguous confirmation -> ask user explicitly!
    if generic_confirmation or (strong_income_cues > 0 and strong_expense_cues > 0) or (
        best_income_score == 0 and best_expense_score == 0
    ):
        suggested_cat = (
            best_expense_cat
            if best_expense_score > 0
            else (best_income_cat if best_income_score > 0 else None)
        )
        return {
            "transaction_type": None,
            "category": suggested_cat,
            "type_ambiguous": True,
            "ambiguity_reason": "Receipt direction is ambiguous. Please confirm whether this transaction is an Expense or Income.",
        }

    return {
        "transaction_type": "expense",
        "category": best_expense_cat if best_expense_score > 0 else "Other",
        "type_ambiguous": False,
        "ambiguity_reason": None,
    }


def _build_description(merchant: str | None, category: str | None, tx_type: str | None, text: str) -> str:
    low = text.lower()
    if merchant and category == "Food":
        return f"{merchant} — Restaurant / food payment"[:255]
    if merchant and category == "Salary":
        return f"{merchant} — Salary receipt"[:255]
    if merchant and category == "Education":
        return f"{merchant} — Education fee receipt"[:255]
    if merchant and category == "Transportation":
        return f"{merchant} — Fuel / travel expense"[:255]
    if merchant and category == "Healthcare":
        return f"{merchant} — Medical / pharmacy bill"[:255]
    if merchant and category == "Other Income" and "refund" in low:
        return f"{merchant} — Refund received"[:255]
    if merchant and tx_type == "income":
        return f"{merchant} — {category or 'Income'} received"[:255]
    if merchant and category:
        return f"{merchant} — {category} payment"[:255]
    if merchant:
        return f"{merchant} receipt"[:255]
    return ""


def _enhance_with_openrouter(redacted_text: str, deterministic: dict, numeric_pool: list[float]) -> dict:
    """
    Optionally refine classification, merchant, category, and clean description using
    backend OpenRouter text LLM, while validating every returned field strictly.
    """
    api_key = current_app.config.get("OPENROUTER_API_KEY", "").strip()
    model = current_app.config.get("OPENROUTER_MODEL", "").strip()
    if current_app.config.get("TESTING") or not api_key or not model:
        return deterministic
    if len(redacted_text.strip()) < 15:
        return deterministic

    base_url = current_app.config.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").rstrip("/")
    endpoint = f"{base_url}/chat/completions"

    prompt = (
        "You extract structured financial fields ONLY from the OCR receipt text below. "
        "NEVER invent amounts, dates, or merchants that do not appear in the text. "
        "Return strict JSON with keys: merchant (string|null), transaction_type ('income'|'expense'|null if unclear), "
        "category (string|null), payment_method (string|null), amount (number|null — use FINAL payable total, not subtotal/tax), "
        "transaction_date ('YYYY-MM-DD'|null), description (short clean summary <= 120 chars), type_ambiguous (boolean).\n"
        f"Valid Expense Categories: {', '.join(EXPENSE_CATEGORIES)}\n"
        f"Valid Income Categories: {', '.join(INCOME_CATEGORIES)}\n"
        f"Valid Payment Methods: {', '.join(PAYMENT_METHODS)}\n\n"
        f"OCR TEXT:\n{redacted_text[:3500]}"
    )

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": current_app.config.get("OPENROUTER_SITE_URL", "http://localhost:5173"),
        "X-Title": current_app.config.get("OPENROUTER_APP_NAME", "FINTRACK - Smart Receipt Scanner"),
    }
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "Respond ONLY with valid JSON. No markdown fences or prose."},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.1,
        "max_tokens": 500,
    }

    try:
        resp = requests.post(endpoint, headers=headers, json=payload, timeout=10)
        if resp.status_code != 200:
            return deterministic
        content = ((resp.json().get("choices") or [{}])[0].get("message") or {}).get("content", "").strip()
        content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.IGNORECASE | re.DOTALL).strip()
        parsed = json.loads(content)
        if not isinstance(parsed, dict):
            return deterministic
    except Exception:
        return deterministic

    merged = dict(deterministic)

    # Guardrail 1: Only fill missing merchant
    ai_merchant = parsed.get("merchant")
    if isinstance(ai_merchant, str) and ai_merchant.strip() and not merged.get("merchant"):
        merged["merchant"] = ai_merchant.strip()[:150]

    # Guardrail 2: AI amount only accepted if deterministic amount is missing AND the exact amount appears in numeric_pool
    ai_amt = _to_decimal_amount(parsed.get("amount"))
    if ai_amt is not None and merged.get("amount") is None:
        if any(abs(ai_amt - cand) < 0.01 for cand in numeric_pool):
            merged["amount"] = ai_amt

    # Guardrail 3: AI date only if missing AND valid ISO YYYY-MM-DD
    ai_date = parsed.get("transaction_date")
    if isinstance(ai_date, str) and not merged.get("transaction_date"):
        try:
            merged["transaction_date"] = datetime.strptime(ai_date.strip(), "%Y-%m-%d").date().isoformat()
        except ValueError:
            pass

    # Guardrail 4: AI type/category/payment_method strictly validated against allowed constants
    ai_type = parsed.get("transaction_type")
    if ai_type in ("income", "expense") and merged.get("transaction_type") is None and not parsed.get("type_ambiguous"):
        merged["transaction_type"] = ai_type
        merged["type_ambiguous"] = False
        merged["ambiguity_reason"] = None

    active_type = merged.get("transaction_type")
    ai_cat = parsed.get("category")
    if isinstance(ai_cat, str):
        if active_type == "income" and ai_cat in INCOME_CATEGORIES:
            merged["category"] = ai_cat
        elif active_type == "expense" and ai_cat in EXPENSE_CATEGORIES and merged.get("category") in (None, "Other"):
            merged["category"] = ai_cat

    ai_pm = parsed.get("payment_method")
    if isinstance(ai_pm, str) and ai_pm in PAYMENT_METHODS and not merged.get("payment_method"):
        merged["payment_method"] = ai_pm

    ai_desc = parsed.get("description")
    if isinstance(ai_desc, str) and len(ai_desc.strip()) >= 4:
        merged["description"] = redact_payment_secrets(ai_desc.strip())[:255]

    return merged


def _finalize_confidence(result: dict, raw_text: str) -> dict:
    missing: list[str] = []
    review: list[str] = []
    diagnostics: list[str] = []

    raw_amt = result.get("amount")
    clean_amt: float | None = None
    formatted_amt: str | None = None
    if raw_amt is not None and not isinstance(raw_amt, bool):
        try:
            amt_dec = Decimal(str(raw_amt)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if amt_dec > 0:
                clean_amt = float(amt_dec)
                formatted_amt = f"{amt_dec:.2f}"
        except (InvalidOperation, ValueError):
            clean_amt = None
    result["amount"] = clean_amt
    result["amount_formatted"] = formatted_amt

    if clean_amt is None:
        missing.append("amount")
        diagnostics.append("Amount could not be identified.")
    if not result.get("transaction_date"):
        missing.append("transaction_date")
    if result.get("type_ambiguous") or not result.get("transaction_type"):
        review.append("transaction_type")
    if not result.get("category"):
        review.append("category")
        diagnostics.append("Transaction category needs confirmation.")
    elif result.get("category") in ("Other", "Other Income") and not result.get("is_payment_request"):
        review.append("category")
        diagnostics.append("Transaction category needs confirmation.")
    if not result.get("payment_method"):
        review.append("payment_method")
    if not result.get("merchant"):
        review.append("merchant")
        diagnostics.append("Merchant name is unclear.")

    if result.get("is_payment_request"):
        review = sorted(set(review + ["transaction_type"]))

    weak_ocr = len(raw_text.strip()) < 18
    if weak_ocr:
        diagnostics.append("Please capture the receipt again.")

    if missing or result.get("type_ambiguous") or weak_ocr:
        confidence = "low" if (len(missing) >= 1 or weak_ocr) else "medium"
    elif review:
        confidence = "medium"
    else:
        confidence = "high"

    field_confidence = {
        "amount": "low"
        if result.get("amount") is None
        else ("high" if result.get("math_verified") or confidence == "high" else "medium"),
        "merchant": "high" if result.get("merchant") and len(result.get("merchant", "")) >= 3 else "low",
        "transaction_date": "high" if result.get("transaction_date") else "low",
        "transaction_type": "low" if result.get("type_ambiguous") or not result.get("transaction_type") else "high",
        "category": "low"
        if not result.get("category")
        else ("medium" if "category" in review else "high"),
        "payment_method": "high" if result.get("payment_method") else "low",
    }

    result["confidence"] = confidence
    result["field_confidence"] = field_confidence
    result["missing_fields"] = missing
    result["review_fields"] = sorted(set(review))
    result["diagnostics"] = list(dict.fromkeys(diagnostics))
    return result


def parse_receipt_document(raw_text: str, source_type: str = "gallery", enable_ai: bool = True) -> dict:
    """Parse OCR/PDF/HTML receipt text into structured, validated FINTRACK fields."""
    safe_text = redact_payment_secrets(_normalize_ocr_text(raw_text or ""))
    amounts_info = _extract_amounts_and_taxes(safe_text)
    iso_date, tx_time = _extract_date_and_time(safe_text)
    ids = _extract_identifiers_and_merchant(safe_text)
    payment_method = _detect_payment_method(safe_text)
    classification = _classify_transaction_and_category(safe_text, ids.get("merchant"))

    description = _build_description(
        ids.get("merchant"),
        classification.get("category"),
        classification.get("transaction_type"),
        safe_text,
    )

    result = {
        "source_type": source_type,
        "merchant": ids.get("merchant"),
        "amount": amounts_info.get("amount"),
        "subtotal": amounts_info.get("subtotal"),
        "gst_amount": amounts_info.get("gst_amount"),
        "discount": amounts_info.get("discount"),
        "discount_amount": amounts_info.get("discount"),
        "tip": amounts_info.get("tip"),
        "math_verified": amounts_info.get("math_verified", False),
        "transaction_date": iso_date,
        "transaction_time": tx_time,
        "transaction_type": classification.get("transaction_type"),
        "category": classification.get("category"),
        "payment_method": payment_method,
        "invoice_number": ids.get("invoice_number"),
        "transaction_reference": ids.get("transaction_reference"),
        "description": description,
        "type_ambiguous": classification.get("type_ambiguous", False),
        "ambiguity_reason": classification.get("ambiguity_reason"),
        "is_payment_request": False,
        "warnings": [],
        "raw_text_preview": safe_text[:1500],
    }

    if enable_ai:
        result = _enhance_with_openrouter(
            safe_text, result, amounts_info.get("numeric_pool", [])
        )

    return _finalize_confidence(result, safe_text)


def parse_qr_payload(qr_payload: str) -> dict:
    """
    Decode and structure supported QR formats (UPI payment URIs, JSON invoice QRs,
    HTTPS receipt URLs, or key-value receipt payloads).

    CRITICAL: Never treats a payment QR request as completed payment proof.
    """
    raw = redact_payment_secrets((qr_payload or "").strip())
    if not raw:
        raise ReceiptSecurityError("QR code is empty or unreadable.")

    low = raw.lower()

    # 1. UPI Payment Request QR (`upi://pay?...`)
    if low.startswith("upi://"):
        parsed = urlparse(raw)
        qs = parse_qs(parsed.query)
        merchant = unquote((qs.get("pn") or [""])[0]).strip() or None
        vpa = unquote((qs.get("pa") or [""])[0]).strip() or None
        raw_am = (qs.get("am") or [""])[0].strip()
        amount = _to_decimal_amount(raw_am)
        tx_ref = unquote((qs.get("tr") or qs.get("tid") or [""])[0]).strip() or None
        note = unquote((qs.get("tn") or [""])[0]).strip() or None
        mcc = (qs.get("mc") or [""])[0].strip()

        cat_hint = _MCC_TO_CATEGORY.get(mcc)
        if not cat_hint and (merchant or note):
            cls_res = _classify_transaction_and_category(f"{merchant or ''} {note or ''}", merchant)
            cat_hint = cls_res.get("category") or "Other"

        desc_parts = [p for p in [merchant or vpa, note or "UPI QR payment"] if p]
        description = " — ".join(desc_parts)[:255] if desc_parts else ""

        result = {
            "source_type": "qr",
            "qr_kind": "upi_payment_request",
            "merchant": merchant or vpa,
            "payee_vpa": vpa,
            "amount": amount,
            "subtotal": None,
            "gst_amount": None,
            "tip": None,
            "transaction_date": None,
            "transaction_time": None,
            "transaction_type": None,
            "category": cat_hint,
            "payment_method": "UPI",
            "invoice_number": None,
            "transaction_reference": tx_ref,
            "description": description,
            "type_ambiguous": True,
            "ambiguity_reason": (
                "A payment QR code only encodes a payment request — it is not proof of a completed payment. "
                "Confirm Expense/Income and fill any missing amount or date before saving."
            ),
            "is_payment_request": True,
            "warnings": [
                "Payment QR detected: scanning this QR does not initiate payment or confirm completion. Confirm only if completed."
            ],
            "raw_text_preview": raw[:800],
        }
        return _finalize_confidence(result, raw)

    # 2. HTTPS Receipt / Invoice Link inside QR
    if low.startswith("https://") or low.startswith("http://"):
        return {
            "source_type": "qr",
            "qr_kind": "url",
            "detected_url": raw,
            "is_https_url": low.startswith("https://"),
            "merchant": None,
            "amount": None,
            "subtotal": None,
            "gst_amount": None,
            "tip": None,
            "transaction_date": None,
            "transaction_time": None,
            "transaction_type": None,
            "category": None,
            "payment_method": None,
            "invoice_number": None,
            "transaction_reference": None,
            "description": "",
            "type_ambiguous": True,
            "ambiguity_reason": "This QR code contains a web link instead of direct receipt fields.",
            "is_payment_request": False,
            "warnings": (
                []
                if low.startswith("https://")
                else ["Non-HTTPS link detected in QR code. Only HTTPS receipt links can be fetched automatically."]
            ),
            "confidence": "low",
            "missing_fields": ["amount", "transaction_date"],
            "review_fields": ["transaction_type", "category", "payment_method", "merchant"],
            "raw_text_preview": raw[:800],
        }

    # 3. Structured JSON receipt / GST e-invoice QR payload
    if raw.startswith("{") and raw.endswith("}"):
        try:
            obj = json.loads(raw)
        except ValueError:
            obj = None
        if isinstance(obj, dict):
            # Handle signed GST e-invoice JWT wrapper (`data` stringified JSON) if present
            if isinstance(obj.get("data"), str):
                try:
                    inner = json.loads(obj["data"])
                    if isinstance(inner, dict):
                        obj = inner
                except ValueError:
                    pass

            merchant = (
                obj.get("merchant")
                or obj.get("SellerName")
                or obj.get("LegalName")
                or obj.get("vendor")
                or obj.get("payee")
            )
            amt = _to_decimal_amount(
                obj.get("amount") or obj.get("TotInvVal") or obj.get("total")
            )
            gst = _to_decimal_amount(obj.get("gst_amount") or obj.get("TotGst"))
            inv = obj.get("invoice_number") or obj.get("DocNo") or obj.get("Irn")
            ref = obj.get("transaction_reference") or obj.get("Irn") or obj.get("ref")
            raw_date = obj.get("transaction_date") or obj.get("DocDt") or obj.get("date")
            iso_date, _ = _extract_date_and_time(str(raw_date or ""))
            cls_res = _classify_transaction_and_category(
                f"{merchant or ''} {obj.get('description', '')} {obj.get('category', '')}",
                str(merchant) if merchant else None,
            )
            result = {
                "source_type": "qr",
                "qr_kind": "invoice_json",
                "merchant": str(merchant)[:150] if merchant else None,
                "amount": amt,
                "subtotal": None,
                "gst_amount": gst,
                "tip": None,
                "transaction_date": iso_date,
                "transaction_time": None,
                "transaction_type": cls_res.get("transaction_type"),
                "category": (
                    obj.get("category")
                    if obj.get("category") in (EXPENSE_CATEGORIES + INCOME_CATEGORIES)
                    else cls_res.get("category")
                ),
                "payment_method": (
                    obj.get("payment_method")
                    if obj.get("payment_method") in PAYMENT_METHODS
                    else None
                ),
                "invoice_number": str(inv)[:100] if inv else None,
                "transaction_reference": str(ref)[:120] if ref else None,
                "description": (
                    str(obj.get("description") or _build_description(merchant, cls_res.get("category"), cls_res.get("transaction_type"), raw))[:255]
                ),
                "type_ambiguous": cls_res.get("type_ambiguous", False),
                "ambiguity_reason": cls_res.get("ambiguity_reason"),
                "is_payment_request": False,
                "warnings": [],
                "raw_text_preview": raw[:800],
            }
            return _finalize_confidence(result, raw)

    # 4. Plain-text receipt encoded inside QR
    return parse_receipt_document(raw, source_type="qr", enable_ai=True)


def parse_json_or_text_response(raw_bytes: bytes, content_type: str, source_type: str) -> dict:
    if content_type == "application/json":
        try:
            text_payload = raw_bytes.decode("utf-8", errors="ignore")
            return parse_qr_payload(text_payload)
        except ReceiptSecurityError:
            pass
    if content_type == "text/html":
        visible_text = extract_html_text(raw_bytes)
        return parse_receipt_document(visible_text, source_type=source_type, enable_ai=True)
    text_body = raw_bytes.decode("utf-8", errors="ignore")
    return parse_receipt_document(text_body, source_type=source_type, enable_ai=True)
