import calendar
from datetime import date
from sqlalchemy import func
from app.extensions import db
from app.models.budget import Budget
from app.models.notification import Notification
from app.models.transaction import Transaction
from app.services.notification_service import create_notification
from app.utils.constants import OVERALL_BUDGET_CATEGORY


def get_month_bounds(month: int, year: int) -> tuple[date, date]:
    start = date(year, month, 1)
    if month == 12:
        end = date(year + 1, 1, 1)
    else:
        end = date(year, month + 1, 1)
    return start, end


def get_monthly_expense_totals(user_id: int, month: int, year: int) -> dict[str, float]:
    start_date, end_date = get_month_bounds(month, year)
    rows = (
        db.session.query(Transaction.category, func.sum(Transaction.amount))
        .filter(
            Transaction.user_id == user_id,
            Transaction.transaction_type == "expense",
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date < end_date,
        )
        .group_by(Transaction.category)
        .all()
    )
    return {category: round(float(total or 0), 2) for category, total in rows}


def _determine_budget_status(usage_pct: float) -> str:
    if usage_pct >= 100:
        return "exceeded"
    if usage_pct >= 90:
        return "critical"
    if usage_pct >= 75:
        return "warning"
    return "healthy"


def compute_budgets_with_usage(user_id: int, month: int, year: int) -> dict:
    budgets = (
        Budget.query.filter_by(user_id=user_id, month=month, year=year)
        .order_by(
            db.case((Budget.category == OVERALL_BUDGET_CATEGORY, 0), else_=1),
            Budget.category.asc(),
        )
        .all()
    )
    category_totals = get_monthly_expense_totals(user_id, month, year)
    all_month_expenses = round(sum(category_totals.values()), 2)

    enriched_budgets = []
    overall_budget_obj = None
    category_budgets_sum = 0.0
    category_spent_sum = 0.0

    for budget in budgets:
        limit_amount = round(float(budget.amount), 2)
        if budget.category == OVERALL_BUDGET_CATEGORY:
            spent = all_month_expenses
            overall_budget_obj = budget
        else:
            spent = round(category_totals.get(budget.category, 0.0), 2)
            category_budgets_sum += limit_amount
            category_spent_sum += spent

        remaining = round(limit_amount - spent, 2)
        usage_pct = round((spent / limit_amount) * 100, 1) if limit_amount > 0 else 0.0
        status = _determine_budget_status(usage_pct)

        item = budget.to_dict()
        item.update(
            {
                "spent": spent,
                "remaining": remaining,
                "usage_percentage": usage_pct,
                "status": status,
                "is_overall": budget.category == OVERALL_BUDGET_CATEGORY,
            }
        )
        enriched_budgets.append(item)

    if overall_budget_obj is not None:
        total_budget = round(float(overall_budget_obj.amount), 2)
        total_spent = all_month_expenses
    else:
        total_budget = round(category_budgets_sum, 2)
        total_spent = round(category_spent_sum, 2)

    remaining_budget = round(total_budget - total_spent, 2)
    overall_usage_pct = (
        round((total_spent / total_budget) * 100, 1) if total_budget > 0 else 0.0
    )

    return {
        "month": month,
        "year": year,
        "budgets": enriched_budgets,
        "summary": {
            "total_budget": total_budget,
            "total_spent": total_spent,
            "total_month_expenses": all_month_expenses,
            "remaining_budget": remaining_budget,
            "usage_percentage": overall_usage_pct,
            "status": _determine_budget_status(overall_usage_pct)
            if total_budget > 0
            else "healthy",
        },
    }


def evaluate_budget_alerts(
    user_id: int, category: str, tx_date: date, commit: bool = False
) -> list[dict]:
    """Check if affected budgets crossed 75%, 90%, or 100% thresholds and record notifications."""
    month = tx_date.month
    year = tx_date.year
    month_label = f"{calendar.month_abbr[month]} {year}"

    affected_budgets = Budget.query.filter(
        Budget.user_id == user_id,
        Budget.month == month,
        Budget.year == year,
        Budget.category.in_([category, OVERALL_BUDGET_CATEGORY]),
    ).all()

    if not affected_budgets:
        return []

    category_totals = get_monthly_expense_totals(user_id, month, year)
    all_month_expenses = round(sum(category_totals.values()), 2)

    triggered_alerts = []

    for budget in affected_budgets:
        limit_amount = round(float(budget.amount), 2)
        if limit_amount <= 0:
            continue

        spent = (
            all_month_expenses
            if budget.category == OVERALL_BUDGET_CATEGORY
            else round(category_totals.get(budget.category, 0.0), 2)
        )
        usage_pct = round((spent / limit_amount) * 100, 1)

        if usage_pct >= 100:
            tier_label = "Budget Exceeded"
            notif_type = "danger"
            title = f"{tier_label}: {budget.category} ({month_label})"
            message = (
                f"Your {budget.category} budget for {month_label} has exceeded 100% "
                f"({usage_pct:.1f}% used: ₹{spent:,.2f} of ₹{limit_amount:,.2f})."
            )
        elif usage_pct >= 90:
            tier_label = "90% Budget Alert"
            notif_type = "warning"
            title = f"{tier_label}: {budget.category} ({month_label})"
            message = (
                f"Your {budget.category} budget for {month_label} has crossed 90% "
                f"({usage_pct:.1f}% used: ₹{spent:,.2f} of ₹{limit_amount:,.2f})."
            )
        elif usage_pct >= 75:
            tier_label = "75% Budget Warning"
            notif_type = "warning"
            title = f"{tier_label}: {budget.category} ({month_label})"
            message = (
                f"Your {budget.category} budget for {month_label} has reached "
                f"{usage_pct:.1f}% (₹{spent:,.2f} of ₹{limit_amount:,.2f})."
            )
        else:
            continue

        threshold_anchor = budget.updated_at or budget.created_at
        existing = (
            Notification.query.filter(
                Notification.user_id == user_id,
                Notification.title == title,
                Notification.created_at >= threshold_anchor,
            )
            .order_by(Notification.created_at.desc())
            .first()
        )
        if existing is None or (usage_pct >= 100 and existing.message != message):
            create_notification(
                user_id=user_id,
                title=title,
                message=message,
                notification_type=notif_type,
                commit=False,
            )
            triggered_alerts.append(
                {
                    "category": budget.category,
                    "usage_percentage": usage_pct,
                    "type": notif_type,
                    "title": title,
                    "message": message,
                }
            )

    if commit and triggered_alerts:
        db.session.commit()

    return triggered_alerts
