import calendar
import csv
import io
from datetime import date, timedelta
from sqlalchemy import String, cast, or_
from app.models.transaction import Transaction
from app.utils.validators import parse_iso_date, sanitize_csv_cell


def resolve_report_period(
    period: str | None,
    start_date_str: str | None = None,
    end_date_str: str | None = None,
) -> tuple[date | None, date | None, str, str | None]:
    today = date.today()
    key = (period or "monthly").strip().lower()

    if key == "daily":
        return today, today, "daily", None
    if key == "weekly":
        return today - timedelta(days=6), today, "weekly", None
    if key == "monthly":
        return date(today.year, today.month, 1), today, "monthly", None
    if key == "yearly":
        return date(today.year, 1, 1), today, "yearly", None
    if key == "all":
        return None, None, "all", None
    if key == "custom":
        start_val = None
        end_val = None
        if start_date_str:
            ok, res = parse_iso_date(start_date_str, "Start date")
            if not ok:
                return None, None, "custom", str(res)
            start_val = res
        if end_date_str:
            ok, res = parse_iso_date(end_date_str, "End date")
            if not ok:
                return None, None, "custom", str(res)
            end_val = res
        if start_val and end_val and start_val > end_val:
            return None, None, "custom", "Start date must be on or before end date."
        return start_val, end_val, "custom", None

    return None, None, key, "Invalid report period."


def build_filtered_transactions_query(
    user_id: int,
    search: str | None = None,
    category: str | None = None,
    transaction_type: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
):
    query = Transaction.query.filter(Transaction.user_id == user_id)

    if search and search.strip():
        term = search.strip()
        like_term = f"%{term}%"
        conditions = [
            Transaction.description.ilike(like_term),
            Transaction.category.ilike(like_term),
            Transaction.payment_method.ilike(like_term),
            cast(Transaction.id, String).ilike(like_term),
        ]
        query = query.filter(or_(*conditions))

    if category and category.strip() and category.strip().lower() != "all":
        query = query.filter(Transaction.category == category.strip())

    if (
        transaction_type
        and transaction_type.strip()
        and transaction_type.strip().lower() != "all"
    ):
        query = query.filter(
            Transaction.transaction_type == transaction_type.strip().lower()
        )

    if start_date is not None:
        query = query.filter(Transaction.transaction_date >= start_date)

    if end_date is not None:
        query = query.filter(Transaction.transaction_date <= end_date)

    return query


def generate_report_summary(
    user_id: int,
    period: str | None = "monthly",
    start_date_str: str | None = None,
    end_date_str: str | None = None,
    category: str | None = None,
    transaction_type: str | None = None,
    search: str | None = None,
) -> tuple[dict | None, str | None]:
    # If explicit custom dates are supplied without period='custom', treat cleanly
    if (start_date_str or end_date_str) and (not period or period == "custom"):
        effective_period = "custom"
    else:
        effective_period = period or "monthly"

    start_date, end_date, resolved_period, err = resolve_report_period(
        effective_period, start_date_str, end_date_str
    )
    if err:
        return None, err

    # If user picked a preset period AND also narrowed start/end, honor explicit dates
    if start_date_str and resolved_period != "custom":
        ok, res = parse_iso_date(start_date_str, "Start date")
        if not ok:
            return None, str(res)
        start_date = res
    if end_date_str and resolved_period != "custom":
        ok, res = parse_iso_date(end_date_str, "End date")
        if not ok:
            return None, str(res)
        end_date = res
    if start_date and end_date and start_date > end_date:
        return None, "Start date must be on or before end date."

    transactions = (
        build_filtered_transactions_query(
            user_id=user_id,
            search=search,
            category=category,
            transaction_type=transaction_type,
            start_date=start_date,
            end_date=end_date,
        )
        .order_by(Transaction.transaction_date.desc(), Transaction.id.desc())
        .all()
    )

    total_income = 0.0
    total_expenses = 0.0
    expense_by_category: dict[str, dict] = {}
    timeline_map: dict[str, dict] = {}

    for tx in transactions:
        amt = float(tx.amount)
        if tx.transaction_type == "income":
            total_income += amt
        else:
            total_expenses += amt
            if tx.category not in expense_by_category:
                expense_by_category[tx.category] = {
                    "category": tx.category,
                    "amount": 0.0,
                    "count": 0,
                }
            expense_by_category[tx.category]["amount"] += amt
            expense_by_category[tx.category]["count"] += 1

        if resolved_period == "yearly":
            t_key = f"{tx.transaction_date.year:04d}-{tx.transaction_date.month:02d}"
            t_label = f"{calendar.month_abbr[tx.transaction_date.month]} {tx.transaction_date.year}"
        else:
            t_key = tx.transaction_date.isoformat()
            t_label = tx.transaction_date.strftime("%d %b %Y")

        if t_key not in timeline_map:
            timeline_map[t_key] = {
                "key": t_key,
                "label": t_label,
                "income": 0.0,
                "expenses": 0.0,
                "count": 0,
            }
        if tx.transaction_type == "income":
            timeline_map[t_key]["income"] += amt
        else:
            timeline_map[t_key]["expenses"] += amt
        timeline_map[t_key]["count"] += 1

    total_income = round(total_income, 2)
    total_expenses = round(total_expenses, 2)
    net_savings = round(total_income - total_expenses, 2)

    category_report = sorted(
        expense_by_category.values(), key=lambda x: x["amount"], reverse=True
    )
    for item in category_report:
        item["amount"] = round(item["amount"], 2)
        item["percentage"] = (
            round((item["amount"] / total_expenses) * 100, 1)
            if total_expenses > 0
            else 0.0
        )

    most_expensive = (
        {
            "category": category_report[0]["category"],
            "amount": category_report[0]["amount"],
            "percentage": category_report[0]["percentage"],
        }
        if category_report
        else None
    )

    timeline = []
    for k in sorted(timeline_map.keys()):
        entry = timeline_map[k]
        inc = round(entry["income"], 2)
        exp = round(entry["expenses"], 2)
        timeline.append(
            {
                "key": entry["key"],
                "label": entry["label"],
                "income": inc,
                "expenses": exp,
                "net": round(inc - exp, 2),
                "count": entry["count"],
            }
        )

    return {
        "period": resolved_period,
        "start_date": start_date.isoformat() if start_date else None,
        "end_date": end_date.isoformat() if end_date else None,
        "total_income": total_income,
        "total_expenses": total_expenses,
        "net_savings": net_savings,
        "transaction_count": len(transactions),
        "most_expensive_category": most_expensive,
        "category_breakdown": category_report,
        "timeline": timeline,
        "transactions": [tx.to_dict() for tx in transactions[:50]],
    }, None


def build_transactions_csv(
    user_id: int,
    period: str | None = None,
    start_date_str: str | None = None,
    end_date_str: str | None = None,
    category: str | None = None,
    transaction_type: str | None = None,
    search: str | None = None,
) -> tuple[str | None, int, str | None]:
    start_date = None
    end_date = None

    if period and period != "all":
        start_date, end_date, _, err = resolve_report_period(
            period, start_date_str, end_date_str
        )
        if err:
            return None, 0, err
    else:
        if start_date_str:
            ok, res = parse_iso_date(start_date_str, "Start date")
            if not ok:
                return None, 0, str(res)
            start_date = res
        if end_date_str:
            ok, res = parse_iso_date(end_date_str, "End date")
            if not ok:
                return None, 0, str(res)
            end_date = res
        if start_date and end_date and start_date > end_date:
            return None, 0, "Start date must be on or before end date."

    transactions = (
        build_filtered_transactions_query(
            user_id=user_id,
            search=search,
            category=category,
            transaction_type=transaction_type,
            start_date=start_date,
            end_date=end_date,
        )
        .order_by(Transaction.transaction_date.desc(), Transaction.id.desc())
        .all()
    )

    output = io.StringIO()
    # Add UTF-8 BOM so Excel renders Rupee symbol / UTF-8 text cleanly
    output.write("\ufeff")
    writer = csv.writer(output)
    writer.writerow(
        [
            "Transaction ID",
            "Date",
            "Type",
            "Category",
            "Description",
            "Payment Method",
            "Amount (INR)",
        ]
    )

    for tx in transactions:
        writer.writerow(
            [
                f"TXN-{tx.id}",
                tx.transaction_date.isoformat(),
                sanitize_csv_cell(tx.transaction_type.capitalize()),
                sanitize_csv_cell(tx.category),
                sanitize_csv_cell(tx.description),
                sanitize_csv_cell(tx.payment_method),
                f"{float(tx.amount):.2f}",
            ]
        )

    return output.getvalue(), len(transactions), None
