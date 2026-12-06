from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch
import pytest
from PIL import Image
from app import create_app
from app.extensions import db
from config import TestConfig


@pytest.fixture()
def client():
    app = create_app(TestConfig)
    with app.test_client() as test_client:
        with app.app_context():
            db.create_all()
        yield test_client
        with app.app_context():
            db.session.remove()
            db.drop_all()


def _register_and_header(client, email="scanner@example.com", name="Meera Iyer"):
    res = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": "Password123"},
    )
    assert res.status_code == 201
    token = res.get_json()["token"]
    return {"Authorization": f"Bearer {token}"}


def _build_minimal_pdf(text_content: str) -> bytes:
    escaped = text_content.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 50 720 Td ({escaped}) Tj ET".encode("latin-1")
    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode("latin-1") + stream + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    buf = BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = []
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets:
        buf.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    buf.write(
        f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return buf.getvalue()


def test_receipt_status_requires_auth_and_lists_capabilities(client):
    unauth = client.get("/api/transactions/receipt/status")
    assert unauth.status_code == 401

    headers = _register_and_header(client)
    res = client.get("/api/transactions/receipt/status", headers=headers)
    assert res.status_code == 200
    data = res.get_json()
    assert data["status"] == "ready"
    assert "PDF" in data["supported_document_formats"]
    assert "Food" in data["categories"]["expense"]
    assert "Salary" in data["categories"]["income"]


def test_receipt_extraction_gst_no_double_counting_and_example_receipt(client):
    headers = _register_and_header(client)

    # Prompt example restaurant receipt
    res1 = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "source_type": "camera",
            "ocr_text": "ABC Restaurant\nDate: 06 December 2026\nTotal Amount: ₹450\nPayment Method: UPI",
        },
    )
    assert res1.status_code == 200
    r1 = res1.get_json()["receipt"]
    assert r1["merchant"] == "ABC Restaurant"
    assert r1["amount"] == 450.0
    assert r1["transaction_date"] == "2026-12-06"
    assert r1["payment_method"] == "UPI"
    assert r1["transaction_type"] == "expense"
    assert r1["category"] == "Food"
    assert r1["confidence"] == "high"
    assert r1["missing_fields"] == []

    # Subtotal + CGST + SGST + Grand Total must pick final payable total, never double-count
    res2 = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "source_type": "gallery",
            "ocr_text": (
                "FreshMart Supermarket\n"
                "Invoice No: INV-2026-901\n"
                "Date: 05/12/2026\n"
                "Subtotal: Rs. 1,000.00\n"
                "CGST (9%): Rs. 90.00\n"
                "SGST (9%): Rs. 90.00\n"
                "Grand Total: ₹1,180.00\n"
                "Paid via Debit Card ending 4432\n"
                "Card: 4111 2222 3333 4432 CVV: 999"
            ),
        },
    )
    assert res2.status_code == 200
    r2 = res2.get_json()["receipt"]
    assert r2["amount"] == 1180.0
    assert r2["subtotal"] == 1000.0
    assert r2["gst_amount"] == 180.0
    assert r2["invoice_number"] == "INV-2026-901"
    assert r2["transaction_date"] == "2026-12-05"
    assert r2["transaction_type"] == "expense"
    assert r2["category"] == "Shopping"
    assert r2["payment_method"] == "Debit Card"
    # Full card & CVV redacted
    assert "4111 2222 3333" not in r2["raw_text_preview"]
    assert "999" not in r2["raw_text_preview"]


def test_income_expense_classification_ambiguity_and_missing_fields(client):
    headers = _register_and_header(client)

    # Salary payslip -> Income / Salary
    sal = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "ocr_text": "PAYSLIP NOV 2026\nEmployer: Acme Technologies\nDate: 2026-11-30\nNet Salary Credited: ₹65,000\nBank Transfer Ref: NEFT778899"
        },
    ).get_json()["receipt"]
    assert sal["transaction_type"] == "income"
    assert sal["category"] == "Salary"
    assert sal["amount"] == 65000.0
    assert sal["payment_method"] == "Bank Transfer"

    # College fee receipt -> Expense / Education (not confused with scholarship)
    edu = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "ocr_text": "National Engineering College\nCollege Fee Receipt\nDate: 2026-12-01\nTotal Paid: ₹18,500\nNet Banking"
        },
    ).get_json()["receipt"]
    assert edu["transaction_type"] == "expense"
    assert edu["category"] == "Education"

    # Scholarship credit -> Income / Scholarship
    sch = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "ocr_text": "Merit Scholarship Credited\nDate: 2026-12-02\nCredited Amount: ₹12,000\nBank Transfer"
        },
    ).get_json()["receipt"]
    assert sch["transaction_type"] == "income"
    assert sch["category"] == "Scholarship"

    # Ambiguous confirmation -> asks user instead of guessing
    amb = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "ocr_text": "Payment Confirmation\nTransaction Successful\nAmount: ₹750.00\nDate: 2026-12-06\nUTR: 634011229988"
        },
    ).get_json()["receipt"]
    assert amb["type_ambiguous"] is True
    assert amb["transaction_type"] is None

    # Unclear receipt missing amount & date -> never invents amount or date
    unclear = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={"ocr_text": "Thank you for visiting our shop!"},
    ).get_json()["receipt"]
    assert unclear["amount"] is None
    assert unclear["transaction_date"] is None
    assert "amount" in unclear["missing_fields"]
    assert "transaction_date" in unclear["missing_fields"]
    assert unclear["confidence"] == "low"


def test_qr_scan_payment_warning_and_json_invoice_qr(client):
    headers = _register_and_header(client)

    # UPI payment QR must NOT treat QR request as completed payment
    upi_res = client.post(
        "/api/transactions/receipt/scan-qr",
        headers=headers,
        json={
            "qr_payload": "upi://pay?pa=abcrestaurant@okicici&pn=ABC%20Restaurant&am=450.00&tr=UTR889911&tn=Lunch&mc=5812"
        },
    )
    assert upi_res.status_code == 200
    r_upi = upi_res.get_json()["receipt"]
    assert r_upi["is_payment_request"] is True
    assert r_upi["type_ambiguous"] is True
    assert r_upi["transaction_type"] is None
    assert r_upi["merchant"] == "ABC Restaurant"
    assert r_upi["amount"] == 450.0
    assert r_upi["payment_method"] == "UPI"
    assert r_upi["category"] == "Food"
    assert r_upi["transaction_reference"] == "UTR889911"

    # Structured invoice JSON QR
    inv_res = client.post(
        "/api/transactions/receipt/scan-qr",
        headers=headers,
        json={
            "qr_payload": '{"SellerName":"Apollo Pharmacy","TotInvVal":620.50,"TotGst":54.0,"DocNo":"MED-402","DocDt":"2026-12-04","payment_method":"UPI"}'
        },
    )
    assert inv_res.status_code == 200
    r_inv = inv_res.get_json()["receipt"]
    assert r_inv["merchant"] == "Apollo Pharmacy"
    assert r_inv["amount"] == 620.5
    assert r_inv["gst_amount"] == 54.0
    assert r_inv["category"] == "Healthcare"
    assert r_inv["transaction_date"] == "2026-12-04"


def test_upload_image_pdf_and_reject_malicious_files(client):
    headers = _register_and_header(client)

    # Reject fake SVG disguised as PNG
    bad_upload = client.post(
        "/api/transactions/receipt/upload",
        headers=headers,
        data={"file": (BytesIO(b"<svg onload=alert(1)></svg>"), "evil.png")},
        content_type="multipart/form-data",
    )
    assert bad_upload.status_code == 400

    # Valid PNG upload triggers safe Pillow sanitization and requests client OCR if no ocr_text attached
    img_buf = BytesIO()
    Image.new("RGB", (64, 64), color=(240, 240, 240)).save(img_buf, format="PNG")
    img_buf.seek(0)
    ok_upload = client.post(
        "/api/transactions/receipt/upload",
        headers=headers,
        data={"file": (img_buf, "receipt.png")},
        content_type="multipart/form-data",
    )
    assert ok_upload.status_code == 200
    up_data = ok_upload.get_json()
    assert up_data["needs_client_ocr"] is True
    assert up_data["sanitized_image_data_url"].startswith("data:image/png;base64,")

    # Valid PDF upload extracts PDF text directly on backend
    pdf_bytes = _build_minimal_pdf(
        "HPCL Petrol Pump   Total Amount: Rs 1200.00   Date: 2026-12-06   Paid via UPI"
    )
    pdf_res = client.post(
        "/api/transactions/receipt/upload",
        headers=headers,
        data={"file": (BytesIO(pdf_bytes), "fuel.pdf")},
        content_type="multipart/form-data",
    )
    assert pdf_res.status_code == 200
    pdf_receipt = pdf_res.get_json()["receipt"]
    assert pdf_receipt["amount"] == 1200.0
    assert pdf_receipt["category"] == "Transportation"
    assert pdf_receipt["payment_method"] == "UPI"


def test_process_link_ssrf_protection_and_html_extraction(client):
    headers = _register_and_header(client)

    # Non-HTTPS, localhost, private IP, and link-local metadata URLs must all be blocked
    for bad_url in (
        "http://example.com/receipt.png",
        "https://localhost/receipt",
        "https://127.0.0.1/receipt",
        "https://169.254.169.254/latest/meta-data",
        "https://192.168.1.10/invoice.pdf",
        "file:///etc/passwd",
    ):
        res = client.post(
            "/api/transactions/receipt/process-link",
            headers=headers,
            json={"url": bad_url},
        )
        assert res.status_code == 400

    # Mocked safe public HTTPS HTML invoice
    fake_html = b"""
    <html><head><title>Invoice</title><script>alert(1)</script></head>
    <body>
      <h1>Zomato Restaurant Partner</h1>
      <p>Invoice No: ZMT-9901</p>
      <p>Date: 06 December 2026</p>
      <p>Grand Total: INR 520.00</p>
      <p>Paid via UPI</p>
    </body></html>
    """
    fake_resp = SimpleNamespace(
        status_code=200,
        headers={"Content-Type": "text/html; charset=utf-8"},
        iter_content=lambda chunk_size=65536: [fake_html],
        close=lambda: None,
    )
    with patch("app.services.receipt_security.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]), patch(
        "app.services.receipt_security.requests.get", return_value=fake_resp
    ):
        ok = client.post(
            "/api/transactions/receipt/process-link",
            headers=headers,
            json={"url": "https://example.com/invoice/ZMT-9901"},
        )
    assert ok.status_code == 200
    r = ok.get_json()["receipt"]
    assert r["amount"] == 520.0
    assert r["category"] == "Food"
    assert r["transaction_date"] == "2026-12-06"
    assert r["invoice_number"] == "ZMT-9901"


def test_confirm_saves_updates_summary_and_blocks_duplicates_safely(client):
    headers_a = _register_and_header(client, email="usera@example.com")
    headers_b = _register_and_header(client, email="userb@example.com")

    payload = {
        "transaction_type": "expense",
        "amount": 450,
        "category": "Food",
        "description": "ABC Restaurant — Restaurant payment",
        "merchant": "ABC Restaurant",
        "payment_method": "UPI",
        "transaction_date": "2026-12-06",
        "invoice_number": "INV-450",
        "transaction_reference": "UTR450001",
        "gst_amount": 21.43,
        "source_type": "camera",
        "confidence": "high",
    }

    first = client.post(
        "/api/transactions/receipt/confirm", headers=headers_a, json=payload
    )
    assert first.status_code == 201
    assert first.get_json()["transaction"]["amount"] == 450.0
    assert first.get_json()["receipt_metadata"]["invoice_number"] == "INV-450"

    # Dashboard analytics updated immediately
    summary = client.get("/api/analytics/summary", headers=headers_a).get_json()
    assert summary["total_expenses"] == 450.0

    # User B confirming identical data should NOT collide with User A
    user_b_confirm = client.post(
        "/api/transactions/receipt/confirm", headers=headers_b, json=payload
    )
    assert user_b_confirm.status_code == 201

    # Duplicate attempt for User A returns 409 warning unless allow_duplicate=True
    dup = client.post(
        "/api/transactions/receipt/confirm", headers=headers_a, json=payload
    )
    assert dup.status_code == 409
    dup_json = dup.get_json()
    assert dup_json["duplicate_detected"] is True
    assert dup_json["message"] == "This transaction may already exist in your FINTRACK account."
    assert len(dup_json["potential_duplicates"]) >= 1

    # Resubmitting with explicit allow_duplicate=True succeeds
    override = client.post(
        "/api/transactions/receipt/confirm",
        headers=headers_a,
        json={**payload, "allow_duplicate": True},
    )
    assert override.status_code == 201


def test_complex_receipt_math_discount_balance_ocr_glitches_and_categories(client):
    headers = _register_and_header(client, email="complex@example.com")

    # Section 7 exact prompt receipt: Subtotal 500 + CGST 45 + SGST 45 - Discount 50 = Grand Total 540
    res = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "source_type": "camera",
            "ocr_text": (
                "ABC Restaurant\n"
                "Date: 06-12-2026\n"
                "Subtotal: ₹500\n"
                "CGST: ₹45\n"
                "SGST: ₹45\n"
                "Discount: ₹50\n"
                "Grand Total: ?540\n"
                "Balance Due: ₹0.00\n"
                "Paid via UPI"
            ),
        },
    ).get_json()["receipt"]
    assert res["amount"] == 540.0
    assert res["subtotal"] == 500.0
    assert res["gst_amount"] == 90.0
    assert res["discount"] == 50.0
    assert res["math_verified"] is True
    assert res["transaction_type"] == "expense"
    assert res["category"] == "Food"
    assert res["field_confidence"]["amount"] == "high"

    # OCR digit confusion (1,250.5O) + Electricity Bill + Freelance + Clothing + Movie + Hotel + Refund
    samples = [
        (
            "BESCOM Electricity Board\nConsumer No: 9912\nDate: 2026-12-03\nUnits Consumed: 210 kWh\nTotal Payable: Rs, 1,250.5O\nNet Banking",
            "expense",
            "Bills",
            1250.5,
        ),
        (
            "PVR Cinemas Multiplex\nMovie Ticket IMAX\nDate: 2026-12-04\nConvenience Fee: Rs 40\nSubtotal: Rs 600\nGrand Total: Rs 640\nUPI",
            "expense",
            "Entertainment",
            640.0,
        ),
        (
            "Taj Hotel Booking\nCheck-in 2026-12-01\nTotal Paid: INR 4,200.00\nCredit Card",
            "expense",
            "Travel",
            4200.0,
        ),
        (
            "FabIndia Clothing Boutique\nApparel & Footwear\nDate: 2026-12-02\nAmount Paid: ₹2,399\nDebit Card",
            "expense",
            "Shopping",
            2399.0,
        ),
        (
            "Upwork Freelancing Payout\nMilestone Payment Credited\nDate: 2026-12-01\nCredited Amount: ₹15,000\nBank Transfer",
            "income",
            "Freelancing",
            15000.0,
        ),
        (
            "Amazon Order Refund\nRefund Processed to Account\nDate: 2026-12-05\nAmount Refunded: ₹899\nUPI",
            "income",
            "Other Income",
            899.0,
        ),
    ]
    for ocr_text, exp_type, exp_cat, exp_amt in samples:
        out = client.post(
            "/api/transactions/receipt/scan",
            headers=headers,
            json={"ocr_text": ocr_text},
        ).get_json()["receipt"]
        assert out["transaction_type"] == exp_type, ocr_text
        assert out["category"] == exp_cat, ocr_text
        assert out["amount"] == exp_amt, ocr_text


def test_blurry_and_partial_capture_quality_diagnostics(client):
    headers = _register_and_header(client, email="quality@example.com")
    res = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "source_type": "camera",
            "ocr_text": "Shop ...",
            "is_blurry": True,
            "partially_visible": True,
            "blur_score": 11.4,
        },
    )
    assert res.status_code == 200
    r = res.get_json()["receipt"]
    assert r["confidence"] == "low"
    assert r["is_blurry"] is True
    assert r["partially_visible"] is True
    assert "Receipt image is blurry." in r["diagnostics"]
    assert "Receipt is partially visible." in r["diagnostics"]
    assert "Amount could not be identified." in r["diagnostics"]
    assert "Please capture the receipt again." in r["diagnostics"]


def test_zero_amount_rejected_and_full_db_analytics_budget_pipeline(client):
    headers = _register_and_header(client, email="pipeline@example.com")

    # 1. Receipt with negative discount WITHOUT currency sign ("-50.00") + subtotal + GST -> Grand Total 540.00
    scan_res = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "source_type": "camera",
            "ocr_text": (
                "Merchant: ABC Restaurant\n"
                "Date: 06/12/2026\n"
                "Subtotal: ₹500\n"
                "GST: ₹90\n"
                "Discount: -50.00\n"
                "Grand Total: ₹540\n"
                "Paid via UPI"
            ),
        },
    )
    assert scan_res.status_code == 200
    r = scan_res.get_json()["receipt"]
    assert r["amount"] == 540.0
    assert r["amount_formatted"] == "540.00"
    assert r["discount_amount"] == 50.0

    # 2. Receipt containing only ₹0.00 must NEVER populate amount with 0
    zero_scan = client.post(
        "/api/transactions/receipt/scan",
        headers=headers,
        json={
            "source_type": "camera",
            "ocr_text": "Merchant: ABC Store\nGrand Total: ₹0.00\nBalance Due: 0.00",
        },
    )
    assert zero_scan.status_code == 200
    zr = zero_scan.get_json()["receipt"]
    assert zr["amount"] is None
    assert "amount" in zr["missing_fields"]
    assert zr["field_confidence"]["amount"] == "low"

    # 3. Confirming zero or non-numeric formatted strings directly is blocked at backend validation (0 rows created)
    for bad_amt in (0, 0.0, -25, "₹540.00", "1,250.50"):
        bad_confirm = client.post(
            "/api/transactions/receipt/confirm",
            headers=headers,
            json={
                "transaction_type": "expense",
                "amount": bad_amt,
                "category": "Food",
                "description": "Invalid amount check",
                "payment_method": "UPI",
                "transaction_date": "2026-12-06",
            },
        )
        assert bad_confirm.status_code == 400

    # 4. Create a current-month Food budget & confirm numeric decimals (540.00 expense, 1250.50 expense, 2000.00 income)
    from datetime import date

    today = date.today()
    today_iso = today.isoformat()
    b_res = client.post(
        "/api/budgets",
        headers=headers,
        json={"category": "Food", "amount": 5000.00, "month": today.month, "year": today.year},
    )
    assert b_res.status_code == 201

    c1 = client.post(
        "/api/transactions/receipt/confirm",
        headers=headers,
        json={
            "transaction_type": "expense",
            "amount": 540.00,
            "category": "Food",
            "merchant": "ABC Restaurant",
            "description": "ABC Restaurant — Dinner",
            "payment_method": "UPI",
            "transaction_date": today_iso,
            "source_type": "camera",
        },
    )
    c2 = client.post(
        "/api/transactions/receipt/confirm",
        headers=headers,
        json={
            "transaction_type": "expense",
            "amount": 1250.50,
            "category": "Shopping",
            "merchant": "Reliance Mart",
            "description": "Reliance Mart — Groceries",
            "payment_method": "Debit Card",
            "transaction_date": today_iso,
            "source_type": "gallery",
        },
    )
    c3 = client.post(
        "/api/transactions/receipt/confirm",
        headers=headers,
        json={
            "transaction_type": "income",
            "amount": 2000.00,
            "category": "Salary",
            "merchant": "Acme Corp",
            "description": "Acme Corp — Stipend",
            "payment_method": "Bank Transfer",
            "transaction_date": today_iso,
            "source_type": "gallery",
        },
    )
    assert c1.status_code == 201 and c1.get_json()["transaction"]["amount"] == 540.0
    assert c2.status_code == 201 and c2.get_json()["transaction"]["amount"] == 1250.5
    assert c3.status_code == 201 and c3.get_json()["transaction"]["amount"] == 2000.0

    # Verify transactions list, dashboard balance, income/expense totals, category analytics & budget usage
    txs = client.get("/api/transactions", headers=headers).get_json()["transactions"]
    assert len(txs) == 3

    summary = client.get("/api/analytics/summary", headers=headers).get_json()
    assert summary["total_income"] == 2000.0
    assert summary["total_expenses"] == 1790.5
    assert summary["total_balance"] == 209.5

    cats = client.get("/api/analytics/categories?range=30d", headers=headers).get_json()
    exp_map = {row["category"]: row["amount"] for row in cats["expense_categories"]}
    inc_map = {row["category"]: row["amount"] for row in cats["income_categories"]}
    assert exp_map["Food"] == 540.0
    assert exp_map["Shopping"] == 1250.5
    assert inc_map["Salary"] == 2000.0

    budgets = client.get(
        f"/api/budgets?month={today.month}&year={today.year}", headers=headers
    ).get_json()["budgets"]
    food_budget = next(b for b in budgets if b["category"] == "Food")
    assert food_budget["spent"] == 540.0
    assert food_budget["remaining"] == 4460.0
