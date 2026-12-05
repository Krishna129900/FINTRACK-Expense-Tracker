import calendar
from datetime import date, timedelta
from sqlalchemy import func
from app.extensions import db
from app.models.transaction import Transaction
from app.services.budget_service import get_month_bounds
from app.utils.validators import parse_iso_date


def _shift_month(year: int, month: int, delta_months: int) -> tuple[int, int]:
    total_months = year * 12 + (month - 1) + delta_months
    new_year = total_months // 12
    new_month = (total_months % 12) + 1
    return new_year, new_month


def resolve_date_range(
    range_key: str | None,
    start_date_str: str | None = None,
    end_date_str: str | None = None,
) -> tuple[date | None, date | None, str | None]:
    today = date.today()
    key = (range_key or "").strip().lower()

    if key == "7d":
        return today - timedelta(days=6), today, None
    if key == "30d":
        return today - timedelta(days=29), today, None
    if key == "6m":
        y, m = _shift_month(today.year, today.month, -5)
        return date(y, m, 1), today, None
    if key == "year":
        return date(today.year, 1, 1), today, None
    if key == "custom":
        ok_start, start_val = parse_iso_date(start_date_str or "", "Start date")
        if not ok_start:
            return None, None, str(start_val)
        ok_end, end_val = parse_iso_date(end_date_str or "", "End date")
        if not ok_end:
            return None, None, str(end_val)
        if start_val > end_val:
            return None, None, "Start date must be on or before end date."
        return start_val, end_val, None
    if key in ("", "all"):
        return None, None, None

    return None, None, "Invalid date range filter."


def _sum_transactions(
    user_id: int,
    start_date: date | None = None,
    end_date: date | None = None,
    exclusive_end: bool = False,
) -> tuple[float, float]:
    query = db.session.query(
        Transaction.transaction_type, func.sum(Transaction.amount)
    ).filter(Transaction.user_id == user_id)

    if start_date is not None:
        query = query.filter(Transaction.transaction_date >= start_date)
    if end_date is not None:
        if exclusive_end:
            query = query.filter(Transaction.transaction_date < end_date)
        else:
            query = query.filter(Transaction.transaction_date <= end_date)

    rows = query.group_by(Transaction.transaction_type).all()
    totals = {"income": 0.0, "expense": 0.0}
    for tx_type, total in rows:
        totals[tx_type] = round(float(total or 0), 2)
    return totals["income"], totals["expense"]


def _calc_pct_change(current: float, previous: float) -> float | None:
    if previous == 0:
        if current == 0:
            return 0.0
        return None
    return round(((current - previous) / abs(previous)) * 100, 1)


def get_dashboard_summary(
    user_id: int,
    range_key: str | None = None,
    start_date_str: str | None = None,
    end_date_str: str | None = None,
) -> tuple[dict | None, str | None]:
    start_date, end_date, err = resolve_date_range(
        range_key, start_date_str, end_date_str
    )
    if err:
        return None, err

    today = date.today()
    cur_start, next_start = get_month_bounds(today.month, today.year)
    prev_year, prev_month = _shift_month(today.year, today.month, -1)
    prev_start, prev_end = get_month_bounds(prev_month, prev_year)

    # All-time totals
    total_income, total_expenses = _sum_transactions(user_id)
    total_balance = round(total_income - total_expenses, 2)

    # Current month totals
    cur_income, cur_expenses = _sum_transactions(
        user_id, start_date=cur_start, end_date=next_start, exclusive_end=True
    )
    cur_savings = round(cur_income - cur_expenses, 2)

    # Previous month totals
    prev_income, prev_expenses = _sum_transactions(
        user_id, start_date=prev_start, end_date=prev_end, exclusive_end=True
    )
    prev_savings = round(prev_income - prev_expenses, 2)

    # Balance as of end of previous month (all transactions strictly before cur_start)
    pre_cur_income, pre_cur_expenses = _sum_transactions(
        user_id, end_date=cur_start, exclusive_end=True
    )
    prev_month_balance = round(pre_cur_income - pre_cur_expenses, 2)

    has_prev_tx = (
        Transaction.query.filter(
            Transaction.user_id == user_id,
            Transaction.transaction_date < cur_start,
        ).first()
        is not None
    )

    has_prev_month_activity = (
        Transaction.query.filter(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= prev_start,
            Transaction.transaction_date < prev_end,
        ).first()
        is not None
    )

    tx_count = Transaction.query.filter_by(user_id=user_id).count()

    # Optional filtered range summary (for Analytics KPI cards)
    if start_date is not None and end_date is not None:
        range_income, range_expenses = _sum_transactions(
            user_id, start_date=start_date, end_date=end_date, exclusive_end=False
        )
        range_tx_count = Transaction.query.filter(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        ).count()
    else:
        range_income, range_expenses = total_income, total_expenses
        range_tx_count = tx_count

    savings_rate = (
        round((cur_savings / cur_income) * 100, 1) if cur_income > 0 else 0.0
    )

    return {
        "total_balance": total_balance,
        "total_income": total_income,
        "total_expenses": total_expenses,
        "monthly_savings": cur_savings,
        "savings_rate": savings_rate,
        "transaction_count": tx_count,
        "current_month": {
            "month": today.month,
            "year": today.year,
            "label": f"{calendar.month_abbr[today.month]} {today.year}",
            "income": cur_income,
            "expenses": cur_expenses,
            "savings": cur_savings,
        },
        "previous_month": {
            "month": prev_month,
            "year": prev_year,
            "label": f"{calendar.month_abbr[prev_month]} {prev_year}",
            "has_data": has_prev_month_activity,
            "has_prior_balance": has_prev_tx,
            "income": prev_income,
            "expenses": prev_expenses,
            "savings": prev_savings,
            "ending_balance": prev_month_balance,
        },
        "comparisons": {
            "balance_change_pct": _calc_pct_change(total_balance, prev_month_balance)
            if has_prev_tx
            else None,
            "balance_change_amount": round(total_balance - prev_month_balance, 2)
            if has_prev_tx
            else None,
            "income_change_pct": _calc_pct_change(cur_income, prev_income)
            if has_prev_month_activity
            else None,
            "expense_change_pct": _calc_pct_change(cur_expenses, prev_expenses)
            if has_prev_month_activity
            else None,
            "savings_change_pct": _calc_pct_change(cur_savings, prev_savings)
            if has_prev_month_activity
            else None,
        },
        "filtered": {
            "range": range_key or "all",
            "start_date": start_date.isoformat() if start_date else None,
            "end_date": end_date.isoformat() if end_date else None,
            "income": range_income,
            "expenses": range_expenses,
            "net_savings": round(range_income - range_expenses, 2),
            "transaction_count": range_tx_count,
        },
    }, None


def get_category_analytics(
    user_id: int,
    range_key: str | None = "30d",
    start_date_str: str | None = None,
    end_date_str: str | None = None,
) -> tuple[dict | None, str | None]:
    start_date, end_date, err = resolve_date_range(
        range_key, start_date_str, end_date_str
    )
    if err:
        return None, err

    query = db.session.query(
        Transaction.transaction_type,
        Transaction.category,
        func.sum(Transaction.amount),
        func.count(Transaction.id),
    ).filter(Transaction.user_id == user_id)

    if start_date is not None:
        query = query.filter(Transaction.transaction_date >= start_date)
    if end_date is not None:
        query = query.filter(Transaction.transaction_date <= end_date)

    rows = (
        query.group_by(Transaction.transaction_type, Transaction.category)
        .order_by(func.sum(Transaction.amount).desc())
        .all()
    )

    expense_rows = []
    income_rows = []
    total_expense = 0.0
    total_income = 0.0

    for tx_type, category, total_amt, cnt in rows:
        amt = round(float(total_amt or 0), 2)
        item = {"category": category, "amount": amt, "count": int(cnt)}
        if tx_type == "expense":
            total_expense += amt
            expense_rows.append(item)
        else:
            total_income += amt
            income_rows.append(item)

    for item in expense_rows:
        item["percentage"] = (
            round((item["amount"] / total_expense) * 100, 1)
            if total_expense > 0
            else 0.0
        )
    for item in income_rows:
        item["percentage"] = (
            round((item["amount"] / total_income) * 100, 1)
            if total_income > 0
            else 0.0
        )

    return {
        "range": range_key or "30d",
        "start_date": start_date.isoformat() if start_date else None,
        "end_date": end_date.isoformat() if end_date else None,
        "total_expense": round(total_expense, 2),
        "total_income": round(total_income, 2),
        "expense_categories": expense_rows,
        "income_categories": income_rows,
    }, None


def get_time_series_analytics(
    user_id: int,
    range_key: str | None = "6m",
    start_date_str: str | None = None,
    end_date_str: str | None = None,
) -> tuple[dict | None, str | None]:
    effective_key = range_key or "6m"
    start_date, end_date, err = resolve_date_range(
        effective_key, start_date_str, end_date_str
    )
    if err:
        return None, err

    today = date.today()
    if start_date is None or end_date is None:
        # Fallback for 'all': find min/max transaction date or default last 6 months
        bounds = (
            db.session.query(
                func.min(Transaction.transaction_date),
                func.max(Transaction.transaction_date),
            )
            .filter(Transaction.user_id == user_id)
            .first()
        )
        if bounds and bounds[0] and bounds[1]:
            start_date, end_date = bounds[0], bounds[1]
        else:
            y, m = _shift_month(today.year, today.month, -5)
            start_date, end_date = date(y, m, 1), today

    span_days = (end_date - start_date).days + 1
    granularity = "day" if span_days <= 45 else "month"

    # Prior balance before window start for accurate running balance area chart
    prior_income, prior_expenses = _sum_transactions(
        user_id, end_date=start_date, exclusive_end=True
    )
    running_balance = round(prior_income - prior_expenses, 2)
    running_savings = 0.0

    transactions = (
        Transaction.query.filter(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        )
        .order_by(Transaction.transaction_date.asc())
        .all()
    )

    buckets: dict[str, dict] = {}
    ordered_keys: list[str] = []

    if granularity == "day":
        cursor = start_date
        while cursor <= end_date:
            key = cursor.isoformat()
            ordered_keys.append(key)
            buckets[key] = {
                "key": key,
                "label": cursor.strftime("%d %b"),
                "income": 0.0,
                "expenses": 0.0,
            }
            cursor += timedelta(days=1)

        for tx in transactions:
            key = tx.transaction_date.isoformat()
            if key in buckets:
                amt = float(tx.amount)
                if tx.transaction_type == "income":
                    buckets[key]["income"] += amt
                else:
                    buckets[key]["expenses"] += amt
    else:
        cur_y, cur_m = start_date.year, start_date.month
        end_y, end_m = end_date.year, end_date.month
        while (cur_y, cur_m) <= (end_y, end_m):
            key = f"{cur_y:04d}-{cur_m:02d}"
            ordered_keys.append(key)
            buckets[key] = {
                "key": key,
                "label": f"{calendar.month_abbr[cur_m]} {str(cur_y)[2:]}",
                "full_label": f"{calendar.month_abbr[cur_m]} {cur_y}",
                "income": 0.0,
                "expenses": 0.0,
            }
            cur_y, cur_m = _shift_month(cur_y, cur_m, 1)

        for tx in transactions:
            key = f"{tx.transaction_date.year:04d}-{tx.transaction_date.month:02d}"
            if key in buckets:
                amt = float(tx.amount)
                if tx.transaction_type == "income":
                    buckets[key]["income"] += amt
                else:
                    buckets[key]["expenses"] += amt

    series = []
    for key in ordered_keys:
        bucket = buckets[key]
        inc = round(bucket["income"], 2)
        exp = round(bucket["expenses"], 2)
        net = round(inc - exp, 2)
        running_balance = round(running_balance + net, 2)
        running_savings = round(running_savings + net, 2)
        series.append(
            {
                "key": bucket["key"],
                "label": bucket["label"],
                "full_label": bucket.get("full_label", bucket["label"]),
                "income": inc,
                "expenses": exp,
                "savings": net,
                "cumulative_savings": running_savings,
                "balance": running_balance,
            }
        )

    return {
        "range": effective_key,
        "granularity": granularity,
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "has_transactions": len(transactions) > 0,
        "transaction_count": len(transactions),
        "series": series,
    }, None
