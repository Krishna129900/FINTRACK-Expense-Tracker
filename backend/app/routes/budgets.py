import calendar
from datetime import date
from flask import Blueprint, g, jsonify, request
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models.budget import Budget
from app.services.auth_service import login_required
from app.services.budget_service import (
    compute_budgets_with_usage,
    evaluate_budget_alerts,
)
from app.services.notification_service import create_notification
from app.utils.constants import OVERALL_BUDGET_CATEGORY, VALID_BUDGET_CATEGORIES
from app.utils.validators import parse_positive_amount

budgets_bp = Blueprint("budgets", __name__, url_prefix="/api/budgets")


def _parse_month_year(month_val, year_val) -> tuple[int | None, int | None, str | None]:
    try:
        month = int(month_val)
        year = int(year_val)
    except (TypeError, ValueError):
        return None, None, "Month and year must be valid integers."

    if month < 1 or month > 12:
        return None, None, "Month must be between 1 and 12."
    if year < 2000 or year > 2100:
        return None, None, "Year must be between 2000 and 2100."
    return month, year, None


@budgets_bp.route("", methods=["GET"])
@login_required
def list_budgets():
    today = date.today()
    month_param = request.args.get("month", today.month)
    year_param = request.args.get("year", today.year)
    month, year, err = _parse_month_year(month_param, year_param)
    if err:
        return jsonify({"error": err}), 400

    result = compute_budgets_with_usage(g.current_user.id, month, year)
    return jsonify(result), 200


@budgets_bp.route("", methods=["POST"])
@login_required
def create_budget():
    data = request.get_json(silent=True) or {}
    today = date.today()

    category = (data.get("category") or OVERALL_BUDGET_CATEGORY).strip()
    if category not in VALID_BUDGET_CATEGORIES:
        return (
            jsonify(
                {
                    "error": f"Invalid budget category. Choose '{OVERALL_BUDGET_CATEGORY}' or an expense category."
                }
            ),
            400,
        )

    ok_amt, amt_or_err = parse_positive_amount(data.get("amount"), "Budget amount")
    if not ok_amt:
        return jsonify({"error": str(amt_or_err)}), 400

    month, year, err = _parse_month_year(
        data.get("month", today.month), data.get("year", today.year)
    )
    if err:
        return jsonify({"error": err}), 400

    user_id = g.current_user.id
    existing = Budget.query.filter_by(
        user_id=user_id, category=category, month=month, year=year
    ).first()
    if existing is not None:
        month_name = calendar.month_name[month]
        return (
            jsonify(
                {
                    "error": f"A budget for {category} in {month_name} {year} already exists. Edit it instead."
                }
            ),
            409,
        )

    budget = Budget(
        user_id=user_id,
        category=category,
        amount=amt_or_err,
        month=month,
        year=year,
    )
    try:
        db.session.add(budget)
        db.session.flush()
        create_notification(
            user_id=user_id,
            title="Budget Created",
            message=f"Set {category} budget to ₹{float(budget.amount):,.2f} for {calendar.month_abbr[month]} {year}.",
            notification_type="success",
            commit=False,
        )
        alerts = evaluate_budget_alerts(
            user_id=user_id,
            category=category,
            tx_date=date(year, month, 1),
            commit=False,
        )
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "Duplicate budget for this category and month."}), 409

    updated_view = compute_budgets_with_usage(user_id, month, year)
    created_item = next(
        (b for b in updated_view["budgets"] if b["id"] == budget.id), budget.to_dict()
    )

    return (
        jsonify(
            {
                "message": "Budget saved successfully.",
                "budget": created_item,
                "alerts": alerts,
            }
        ),
        201,
    )


@budgets_bp.route("/<int:budget_id>", methods=["PUT"])
@login_required
def update_budget(budget_id: int):
    user_id = g.current_user.id
    budget = Budget.query.filter_by(id=budget_id, user_id=user_id).first()
    if budget is None:
        return jsonify({"error": "Budget not found."}), 404

    data = request.get_json(silent=True) or {}
    category = (data.get("category") or budget.category).strip()
    if category not in VALID_BUDGET_CATEGORIES:
        return jsonify({"error": "Invalid budget category."}), 400

    ok_amt, amt_or_err = parse_positive_amount(data.get("amount"), "Budget amount")
    if not ok_amt:
        return jsonify({"error": str(amt_or_err)}), 400

    month, year, err = _parse_month_year(
        data.get("month", budget.month), data.get("year", budget.year)
    )
    if err:
        return jsonify({"error": err}), 400

    conflict = Budget.query.filter(
        Budget.user_id == user_id,
        Budget.category == category,
        Budget.month == month,
        Budget.year == year,
        Budget.id != budget.id,
    ).first()
    if conflict is not None:
        return (
            jsonify(
                {
                    "error": f"Another budget for {category} in {calendar.month_name[month]} {year} already exists."
                }
            ),
            409,
        )

    budget.category = category
    budget.amount = amt_or_err
    budget.month = month
    budget.year = year
    db.session.flush()

    create_notification(
        user_id=user_id,
        title="Budget Updated",
        message=f"Updated {category} budget to ₹{float(budget.amount):,.2f} for {calendar.month_abbr[month]} {year}.",
        notification_type="info",
        commit=False,
    )

    alerts = evaluate_budget_alerts(
        user_id=user_id,
        category=category,
        tx_date=date(year, month, 1),
        commit=False,
    )
    db.session.commit()

    updated_view = compute_budgets_with_usage(user_id, month, year)
    updated_item = next(
        (b for b in updated_view["budgets"] if b["id"] == budget.id), budget.to_dict()
    )

    return (
        jsonify(
            {
                "message": "Budget updated successfully.",
                "budget": updated_item,
                "alerts": alerts,
            }
        ),
        200,
    )


@budgets_bp.route("/<int:budget_id>", methods=["DELETE"])
@login_required
def delete_budget(budget_id: int):
    user_id = g.current_user.id
    budget = Budget.query.filter_by(id=budget_id, user_id=user_id).first()
    if budget is None:
        return jsonify({"error": "Budget not found."}), 404

    category = budget.category
    month = budget.month
    year = budget.year
    db.session.delete(budget)
    create_notification(
        user_id=user_id,
        title="Budget Deleted",
        message=f"Removed {category} budget for {calendar.month_abbr[month]} {year}.",
        notification_type="info",
        commit=False,
    )
    db.session.commit()

    return jsonify({"message": "Budget deleted successfully."}), 200
