import math
from flask import Blueprint, g, jsonify, request
from sqlalchemy import func
from app.extensions import db
from app.models.transaction import Transaction
from app.services.auth_service import login_required
from app.services.budget_service import evaluate_budget_alerts
from app.services.notification_service import create_notification
from app.services.report_service import build_filtered_transactions_query
from app.utils.constants import (
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
    TRANSACTION_TYPES,
)
from app.utils.validators import parse_iso_date, parse_positive_amount

transactions_bp = Blueprint("transactions", __name__, url_prefix="/api/transactions")


def _validate_transaction_payload(data: dict) -> tuple[dict | None, str | None]:
    tx_type = (data.get("transaction_type") or "").strip().lower()
    if tx_type not in TRANSACTION_TYPES:
        return None, "Transaction type must be either 'income' or 'expense'."

    ok_amt, amt_or_err = parse_positive_amount(data.get("amount"), "Amount")
    if not ok_amt:
        return None, str(amt_or_err)

    category = (data.get("category") or "").strip()
    valid_categories = INCOME_CATEGORIES if tx_type == "income" else EXPENSE_CATEGORIES
    if category not in valid_categories:
        return (
            None,
            f"Invalid category '{category}' for {tx_type}. Choose from: {', '.join(valid_categories)}.",
        )

    description = (data.get("description") or "").strip()
    if not description:
        return None, "Description is required."
    if len(description) > 255:
        return None, "Description must be 255 characters or fewer."

    payment_method = (data.get("payment_method") or "").strip()
    if payment_method not in PAYMENT_METHODS:
        return (
            None,
            f"Payment method must be one of: {', '.join(PAYMENT_METHODS)}.",
        )

    ok_date, date_or_err = parse_iso_date(
        data.get("transaction_date") or "", "Transaction date"
    )
    if not ok_date:
        return None, str(date_or_err)

    return {
        "transaction_type": tx_type,
        "amount": amt_or_err,
        "category": category,
        "description": description,
        "payment_method": payment_method,
        "transaction_date": date_or_err,
    }, None


@transactions_bp.route("", methods=["GET"])
@login_required
def list_transactions():
    user_id = g.current_user.id
    search = request.args.get("search")
    category = request.args.get("category")
    tx_type = request.args.get("type")
    start_date_str = request.args.get("start_date")
    end_date_str = request.args.get("end_date")
    sort_by = (request.args.get("sort_by") or "date").strip().lower()
    sort_order = (request.args.get("sort_order") or "desc").strip().lower()

    try:
        page = max(1, int(request.args.get("page", 1)))
        per_page = min(100, max(1, int(request.args.get("per_page", 10))))
    except ValueError:
        return jsonify({"error": "Invalid pagination parameters."}), 400

    start_date = None
    end_date = None
    if start_date_str:
        ok, res = parse_iso_date(start_date_str, "Start date")
        if not ok:
            return jsonify({"error": str(res)}), 400
        start_date = res
    if end_date_str:
        ok, res = parse_iso_date(end_date_str, "End date")
        if not ok:
            return jsonify({"error": str(res)}), 400
        end_date = res
    if start_date and end_date and start_date > end_date:
        return jsonify({"error": "Start date must be on or before end date."}), 400

    base_query = build_filtered_transactions_query(
        user_id=user_id,
        search=search,
        category=category,
        transaction_type=tx_type,
        start_date=start_date,
        end_date=end_date,
    )

    # Filtered summary totals
    totals_rows = (
        base_query.with_entities(
            Transaction.transaction_type, func.sum(Transaction.amount)
        )
        .group_by(Transaction.transaction_type)
        .all()
    )
    filtered_income = 0.0
    filtered_expenses = 0.0
    for t_type, total in totals_rows:
        if t_type == "income":
            filtered_income = round(float(total or 0), 2)
        else:
            filtered_expenses = round(float(total or 0), 2)

    sort_column = Transaction.amount if sort_by == "amount" else Transaction.transaction_date
    if sort_order == "asc":
        ordered_query = base_query.order_by(sort_column.asc(), Transaction.id.asc())
    else:
        ordered_query = base_query.order_by(sort_column.desc(), Transaction.id.desc())

    total_count = ordered_query.count()
    total_pages = max(1, math.ceil(total_count / per_page)) if total_count else 1
    if page > total_pages:
        page = total_pages

    items = (
        ordered_query.offset((page - 1) * per_page).limit(per_page).all()
    )

    return (
        jsonify(
            {
                "transactions": [tx.to_dict() for tx in items],
                "pagination": {
                    "page": page,
                    "per_page": per_page,
                    "total": total_count,
                    "total_pages": total_pages,
                    "has_next": page < total_pages,
                    "has_prev": page > 1,
                },
                "totals": {
                    "income": filtered_income,
                    "expenses": filtered_expenses,
                    "net": round(filtered_income - filtered_expenses, 2),
                },
            }
        ),
        200,
    )


@transactions_bp.route("", methods=["POST"])
@login_required
def create_transaction():
    data = request.get_json(silent=True) or {}
    parsed, err = _validate_transaction_payload(data)
    if err:
        return jsonify({"error": err}), 400

    user_id = g.current_user.id
    tx = Transaction(user_id=user_id, **parsed)
    db.session.add(tx)
    db.session.flush()

    amt_val = float(tx.amount)
    kind_label = "Income" if tx.transaction_type == "income" else "Expense"
    create_notification(
        user_id=user_id,
        title=f"{kind_label} Added",
        message=f"Recorded {tx.transaction_type} of ₹{amt_val:,.2f} under {tx.category} ({tx.description}).",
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
                "message": "Transaction added successfully.",
                "transaction": tx.to_dict(),
                "alerts": alerts,
            }
        ),
        201,
    )


@transactions_bp.route("/<int:tx_id>", methods=["PUT"])
@login_required
def update_transaction(tx_id: int):
    user_id = g.current_user.id
    tx = Transaction.query.filter_by(id=tx_id, user_id=user_id).first()
    if tx is None:
        return jsonify({"error": "Transaction not found."}), 404

    data = request.get_json(silent=True) or {}
    parsed, err = _validate_transaction_payload(data)
    if err:
        return jsonify({"error": err}), 400

    tx.transaction_type = parsed["transaction_type"]
    tx.amount = parsed["amount"]
    tx.category = parsed["category"]
    tx.description = parsed["description"]
    tx.payment_method = parsed["payment_method"]
    tx.transaction_date = parsed["transaction_date"]

    db.session.flush()

    amt_val = float(tx.amount)
    create_notification(
        user_id=user_id,
        title="Transaction Updated",
        message=f"Updated {tx.transaction_type} of ₹{amt_val:,.2f} under {tx.category} ({tx.description}).",
        notification_type="info",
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
                "message": "Transaction updated successfully.",
                "transaction": tx.to_dict(),
                "alerts": alerts,
            }
        ),
        200,
    )


@transactions_bp.route("/<int:tx_id>", methods=["DELETE"])
@login_required
def delete_transaction(tx_id: int):
    user_id = g.current_user.id
    tx = Transaction.query.filter_by(id=tx_id, user_id=user_id).first()
    if tx is None:
        return jsonify({"error": "Transaction not found."}), 404

    amt_val = float(tx.amount)
    category = tx.category
    description = tx.description
    tx_type = tx.transaction_type

    db.session.delete(tx)
    create_notification(
        user_id=user_id,
        title="Transaction Deleted",
        message=f"Deleted {tx_type} of ₹{amt_val:,.2f} under {category} ({description}).",
        notification_type="info",
        commit=False,
    )
    db.session.commit()

    return jsonify({"message": "Transaction deleted successfully."}), 200
