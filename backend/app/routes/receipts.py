from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from flask import Blueprint, current_app, g, jsonify, request
from app.extensions import db
from app.models.receipt import ReceiptMetadata
from app.models.transaction import Transaction
from app.routes.transactions import _validate_transaction_payload
from app.services.auth_service import login_required
from app.services.budget_service import evaluate_budget_alerts
from app.services.notification_service import create_notification
from app.services.receipt_duplicates import find_potential_duplicates
from app.services.receipt_parser import (
    extract_pdf_content,
    parse_json_or_text_response,
    parse_qr_payload,
    parse_receipt_document,
)
from app.services.receipt_security import (
    MAX_RECEIPT_FILE_BYTES,
    ReceiptSecurityError,
    estimate_image_blur_score,
    fetch_safe_receipt_url,
    redact_payment_secrets,
    sanitize_uploaded_image_bytes,
    to_data_url,
)
from app.utils.constants import (
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
)

receipts_bp = Blueprint("receipts", __name__, url_prefix="/api/transactions/receipt")


def _parse_optional_iso_date(raw_date: str | None):
    if not raw_date or not isinstance(raw_date, str):
        return None
    try:
        return datetime.strptime(raw_date.strip(), "%Y-%m-%d").date()
    except ValueError:
        return None


def _attach_duplicates(user_id: int, parsed: dict) -> dict:
    tx_date = _parse_optional_iso_date(parsed.get("transaction_date"))
    matches = find_potential_duplicates(
        user_id=user_id,
        amount=parsed.get("amount"),
        transaction_date=tx_date,
        merchant=parsed.get("merchant"),
        description=parsed.get("description"),
        invoice_number=parsed.get("invoice_number"),
        transaction_reference=parsed.get("transaction_reference"),
    )
    parsed["potential_duplicates"] = matches
    parsed["has_potential_duplicate"] = bool(matches)
    parsed["duplicate_message"] = (
        "This transaction may already exist in your FINTRACK account."
        if matches
        else None
    )
    return parsed


def _merge_qr_and_ocr(ocr_parsed: dict, qr_parsed: dict) -> dict:
    merged = dict(ocr_parsed)
    for key in ("merchant", "amount", "payment_method", "transaction_reference", "invoice_number", "gst_amount"):
        if merged.get(key) is None and qr_parsed.get(key) is not None:
            merged[key] = qr_parsed[key]
    if qr_parsed.get("qr_kind") == "upi_payment_request":
        if qr_parsed.get("merchant"):
            merged["merchant"] = qr_parsed["merchant"]
        if qr_parsed.get("transaction_reference"):
            merged["transaction_reference"] = qr_parsed["transaction_reference"]
        if qr_parsed.get("payment_method"):
            merged["payment_method"] = qr_parsed["payment_method"]
    if qr_parsed.get("category") and merged.get("category") in (None, "Other"):
        merged["category"] = qr_parsed["category"]
    if qr_parsed.get("is_payment_request"):
        merged["warnings"] = list(dict.fromkeys(merged.get("warnings", []) + qr_parsed.get("warnings", [])))
    return merged


def _apply_capture_quality_diagnostics(
    parsed: dict,
    is_blurry: bool = False,
    partially_visible: bool = False,
    blur_score: float | None = None,
) -> dict:
    diagnostics = list(parsed.get("diagnostics") or [])
    if is_blurry or (blur_score is not None and blur_score < 22.0):
        diagnostics.insert(0, "Receipt image is blurry.")
        if "Please capture the receipt again." not in diagnostics:
            diagnostics.append("Please capture the receipt again.")
        parsed["is_blurry"] = True
        parsed["confidence"] = "low"
    if partially_visible:
        if "Receipt is partially visible." not in diagnostics:
            diagnostics.insert(0, "Receipt is partially visible.")
        parsed["partially_visible"] = True
        if parsed.get("confidence") == "high":
            parsed["confidence"] = "medium"
    if blur_score is not None:
        parsed["blur_score"] = blur_score
    parsed["diagnostics"] = list(dict.fromkeys(diagnostics))
    return parsed


def _parse_bool_flag(raw) -> bool:
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, str):
        return raw.strip().lower() in ("true", "1", "yes")
    return False


def _handle_receipt_submission(default_source: str, require_file: bool = False):
    user_id = g.current_user.id
    is_multipart = bool(request.files) or (request.content_type or "").lower().startswith("multipart/form-data")

    if is_multipart:
        file_obj = request.files.get("file")
        ocr_text = (request.form.get("ocr_text") or "").strip()
        qr_payload = (request.form.get("qr_payload") or "").strip()
        source_type = (request.form.get("source_type") or default_source).strip().lower()
        client_blurry = _parse_bool_flag(request.form.get("is_blurry"))
        client_partial = _parse_bool_flag(request.form.get("partially_visible"))
        raw_blur = request.form.get("blur_score")
    else:
        payload = request.get_json(silent=True) or {}
        file_obj = None
        ocr_text = (payload.get("ocr_text") or "").strip()
        qr_payload = (payload.get("qr_payload") or "").strip()
        source_type = (payload.get("source_type") or default_source).strip().lower()
        client_blurry = _parse_bool_flag(payload.get("is_blurry"))
        client_partial = _parse_bool_flag(payload.get("partially_visible"))
        raw_blur = payload.get("blur_score")

    try:
        blur_score = float(raw_blur) if raw_blur not in (None, "") else None
    except (TypeError, ValueError):
        blur_score = None

    if source_type not in {"camera", "gallery", "link", "qr"}:
        source_type = default_source

    if require_file and (file_obj is None or not file_obj.filename):
        return jsonify({"error": "Please select a receipt image or PDF file to upload."}), 400

    # If a file is uploaded, always validate headers, size, and format safely in memory
    if file_obj is not None and file_obj.filename:
        raw_bytes = file_obj.read()
        filename = file_obj.filename.strip()
        is_pdf = filename.lower().endswith(".pdf") or (file_obj.mimetype or "").lower() == "application/pdf"

        if is_pdf:
            pdf_res = extract_pdf_content(raw_bytes)
            if pdf_res["needs_client_ocr"] and not ocr_text:
                return (
                    jsonify(
                        {
                            "status": "needs_client_ocr",
                            "needs_client_ocr": True,
                            "source_type": source_type,
                            "sanitized_image_data_url": pdf_res["sanitized_image_data_url"],
                            "message": "Scanned PDF detected. Running OCR on page image...",
                        }
                    ),
                    200,
                )
            text_to_parse = ocr_text or pdf_res["text"]
            parsed = parse_receipt_document(text_to_parse, source_type=source_type)
        else:
            clean_bytes, mime, decoded_with_pillow = sanitize_uploaded_image_bytes(
                raw_bytes, filename
            )
            if blur_score is None and decoded_with_pillow:
                blur_score = estimate_image_blur_score(raw_bytes)
            if not ocr_text and not qr_payload:
                return (
                    jsonify(
                        {
                            "status": "needs_client_ocr",
                            "needs_client_ocr": True,
                            "source_type": source_type,
                            "decoded_with_pillow": decoded_with_pillow,
                            "blur_score": blur_score,
                            "sanitized_image_data_url": (
                                to_data_url(clean_bytes, mime) if decoded_with_pillow else None
                            ),
                            "message": (
                                "Image validated safely. Complete client-side OCR/QR extraction or upload converted image."
                            ),
                        }
                    ),
                    200,
                )

            if qr_payload and len(ocr_text) < 15:
                parsed = parse_qr_payload(qr_payload)
                parsed["source_type"] = source_type
            elif qr_payload and ocr_text:
                ocr_parsed = parse_receipt_document(ocr_text, source_type=source_type)
                qr_parsed = parse_qr_payload(qr_payload)
                parsed = _merge_qr_and_ocr(ocr_parsed, qr_parsed)
            else:
                parsed = parse_receipt_document(ocr_text, source_type=source_type)
    else:
        if not ocr_text and not qr_payload:
            return jsonify({"error": "No receipt text, file, or QR payload was provided."}), 400
        if qr_payload and len(ocr_text) < 15:
            parsed = parse_qr_payload(qr_payload)
            if source_type:
                parsed["source_type"] = source_type
        elif qr_payload and ocr_text:
            ocr_parsed = parse_receipt_document(ocr_text, source_type=source_type)
            qr_parsed = parse_qr_payload(qr_payload)
            parsed = _merge_qr_and_ocr(ocr_parsed, qr_parsed)
        else:
            parsed = parse_receipt_document(ocr_text, source_type=source_type)

    parsed = _apply_capture_quality_diagnostics(
        parsed,
        is_blurry=client_blurry,
        partially_visible=client_partial,
        blur_score=blur_score,
    )
    parsed = _attach_duplicates(user_id, parsed)
    return (
        jsonify(
            {
                "status": "analyzed",
                "needs_client_ocr": False,
                "receipt": parsed,
            }
        ),
        200,
    )


@receipts_bp.errorhandler(ReceiptSecurityError)
def _handle_receipt_security_error(err: ReceiptSecurityError):
    return jsonify({"error": err.message}), err.status_code


@receipts_bp.route("/status", methods=["GET"])
@login_required
def receipt_scanner_status():
    ai_configured = bool(
        current_app.config.get("OPENROUTER_API_KEY")
        and current_app.config.get("OPENROUTER_MODEL")
    )
    return (
        jsonify(
            {
                "status": "ready",
                "max_file_size_bytes": MAX_RECEIPT_FILE_BYTES,
                "supported_image_formats": ["JPG", "JPEG", "PNG", "WEBP", "HEIC"],
                "supported_document_formats": ["PDF"],
                "supported_qr_formats": [
                    "UPI Payment QR",
                    "HTTPS Receipt Link",
                    "Invoice JSON / GST QR",
                    "Plain Receipt Text QR",
                ],
                "ai_refinement_configured": ai_configured,
                "categories": {
                    "income": INCOME_CATEGORIES,
                    "expense": EXPENSE_CATEGORIES,
                },
                "payment_methods": PAYMENT_METHODS,
            }
        ),
        200,
    )


@receipts_bp.route("/scan", methods=["POST"])
@login_required
def scan_receipt():
    return _handle_receipt_submission(default_source="camera", require_file=False)


@receipts_bp.route("/upload", methods=["POST"])
@login_required
def upload_receipt():
    return _handle_receipt_submission(default_source="gallery", require_file=True)


@receipts_bp.route("/process-link", methods=["POST"])
@login_required
def process_receipt_link():
    user_id = g.current_user.id
    data = request.get_json(silent=True) or {}
    raw_url = (data.get("url") or "").strip()
    ocr_text = (data.get("ocr_text") or "").strip()
    qr_payload = (data.get("qr_payload") or "").strip()

    raw_bytes, content_type, final_url = fetch_safe_receipt_url(raw_url)

    if content_type == "application/pdf":
        pdf_res = extract_pdf_content(raw_bytes)
        if pdf_res["needs_client_ocr"] and not ocr_text:
            return (
                jsonify(
                    {
                        "status": "needs_client_ocr",
                        "needs_client_ocr": True,
                        "source_type": "link",
                        "source_url": final_url,
                        "sanitized_image_data_url": pdf_res["sanitized_image_data_url"],
                        "message": "Fetched scanned PDF receipt. Extracting text via OCR...",
                    }
                ),
                200,
            )
        parsed = parse_receipt_document(ocr_text or pdf_res["text"], source_type="link")
    elif content_type.startswith("image/"):
        clean_bytes, mime, decoded = sanitize_uploaded_image_bytes(raw_bytes, final_url)
        if not ocr_text and not qr_payload:
            return (
                jsonify(
                    {
                        "status": "needs_client_ocr",
                        "needs_client_ocr": True,
                        "source_type": "link",
                        "source_url": final_url,
                        "decoded_with_pillow": decoded,
                        "sanitized_image_data_url": (
                            to_data_url(clean_bytes, mime) if decoded else None
                        ),
                        "message": "Fetched receipt image safely. Extracting details via OCR...",
                    }
                ),
                200,
            )
        if qr_payload and len(ocr_text) < 15:
            parsed = parse_qr_payload(qr_payload)
            parsed["source_type"] = "link"
        else:
            parsed = parse_receipt_document(ocr_text, source_type="link")
    else:
        parsed = parse_json_or_text_response(raw_bytes, content_type, source_type="link")

    parsed["source_url"] = final_url
    parsed = _attach_duplicates(user_id, parsed)

    return (
        jsonify(
            {
                "status": "analyzed",
                "needs_client_ocr": False,
                "receipt": parsed,
            }
        ),
        200,
    )


@receipts_bp.route("/scan-qr", methods=["POST"])
@login_required
def scan_qr_code():
    user_id = g.current_user.id
    data = request.get_json(silent=True) or {}
    qr_payload = (data.get("qr_payload") or "").strip()
    auto_fetch_url = bool(data.get("auto_fetch_url", False))

    if not qr_payload:
        return jsonify({"error": "No QR payload detected. Hold the QR code steady inside the frame."}), 400

    parsed = parse_qr_payload(qr_payload)

    # Optionally follow safe HTTPS receipt URLs found inside a QR code
    if (
        auto_fetch_url
        and parsed.get("qr_kind") == "url"
        and parsed.get("is_https_url")
        and parsed.get("detected_url")
    ):
        raw_bytes, content_type, final_url = fetch_safe_receipt_url(parsed["detected_url"])
        if content_type == "application/pdf":
            pdf_res = extract_pdf_content(raw_bytes)
            if pdf_res["needs_client_ocr"]:
                return (
                    jsonify(
                        {
                            "status": "needs_client_ocr",
                            "needs_client_ocr": True,
                            "source_type": "qr",
                            "source_url": final_url,
                            "sanitized_image_data_url": pdf_res["sanitized_image_data_url"],
                        }
                    ),
                    200,
                )
            parsed = parse_receipt_document(pdf_res["text"], source_type="qr")
        elif content_type.startswith("image/"):
            clean_bytes, mime, decoded = sanitize_uploaded_image_bytes(raw_bytes, final_url)
            return (
                jsonify(
                    {
                        "status": "needs_client_ocr",
                        "needs_client_ocr": True,
                        "source_type": "qr",
                        "source_url": final_url,
                        "decoded_with_pillow": decoded,
                        "sanitized_image_data_url": (
                            to_data_url(clean_bytes, mime) if decoded else None
                        ),
                    }
                ),
                200,
            )
        else:
            parsed = parse_json_or_text_response(raw_bytes, content_type, source_type="qr")
        parsed["source_url"] = final_url

    parsed = _attach_duplicates(user_id, parsed)
    return (
        jsonify(
            {
                "status": "analyzed",
                "needs_client_ocr": False,
                "receipt": parsed,
            }
        ),
        200,
    )


@receipts_bp.route("/confirm", methods=["POST"])
@login_required
def confirm_scanned_transaction():
    user_id = g.current_user.id
    data = request.get_json(silent=True) or {}

    parsed, err = _validate_transaction_payload(data)
    if err:
        return jsonify({"error": err}), 400

    merchant = redact_payment_secrets((data.get("merchant") or "").strip())[:150] or None
    invoice_number = (data.get("invoice_number") or "").strip()[:100] or None
    tx_reference = (data.get("transaction_reference") or "").strip()[:120] or None
    tx_time = (data.get("transaction_time") or "").strip()[:24] or None
    source_type = (data.get("source_type") or "gallery").strip().lower()
    if source_type not in {"camera", "gallery", "link", "qr", "manual"}:
        source_type = "gallery"
    confidence = (data.get("confidence") or "medium").strip().lower()
    if confidence not in {"high", "medium", "low"}:
        confidence = "medium"

    gst_dec = None
    raw_gst = data.get("gst_amount")
    if raw_gst not in (None, ""):
        try:
            gst_dec = Decimal(str(raw_gst)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if gst_dec < 0:
                gst_dec = None
        except (InvalidOperation, ValueError):
            gst_dec = None

    allow_duplicate = bool(data.get("allow_duplicate", False))
    duplicates = find_potential_duplicates(
        user_id=user_id,
        amount=parsed["amount"],
        transaction_date=parsed["transaction_date"],
        merchant=merchant,
        description=parsed["description"],
        invoice_number=invoice_number,
        transaction_reference=tx_reference,
    )
    if duplicates and not allow_duplicate:
        return (
            jsonify(
                {
                    "error": "This transaction may already exist in your FINTRACK account.",
                    "message": "This transaction may already exist in your FINTRACK account.",
                    "duplicate_detected": True,
                    "potential_duplicates": duplicates,
                }
            ),
            409,
        )

    tx = Transaction(user_id=user_id, **parsed)
    db.session.add(tx)
    db.session.flush()

    meta = ReceiptMetadata(
        user_id=user_id,
        transaction_id=tx.id,
        source_type=source_type,
        merchant=merchant,
        invoice_number=invoice_number,
        transaction_reference=tx_reference,
        transaction_time=tx_time,
        gst_amount=gst_dec,
        confidence=confidence,
    )
    db.session.add(meta)

    amt_val = float(tx.amount)
    kind_label = "Income" if tx.transaction_type == "income" else "Expense"
    create_notification(
        user_id=user_id,
        title=f"{kind_label} Added via Receipt Scanner",
        message=f"Confirmed {tx.transaction_type} of ₹{amt_val:,.2f} under {tx.category} ({tx.description}).",
        notification_type="success",
        commit=False,
    )

    alerts = []
    if tx.transaction_type == "expense":
        alerts = evaluate_budget_alerts(
            user_id=user_id,
            category=tx.category,
            tx_date=tx.transaction_date,
            commit=False,
        )

    db.session.commit()

    return (
        jsonify(
            {
                "message": "Transaction confirmed and added successfully.",
                "transaction": tx.to_dict(),
                "receipt_metadata": meta.to_dict(),
                "alerts": alerts,
            }
        ),
        201,
    )
