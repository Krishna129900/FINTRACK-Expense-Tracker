import calendar
import json
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from sqlalchemy import func
from app.extensions import db
from app.models.budget import Budget
from app.models.chat import PendingAction
from app.models.transaction import Transaction
from app.models.user import User
from app.services.analytics_service import (
    _shift_month,
    get_dashboard_summary,
)
from app.services.budget_service import (
    compute_budgets_with_usage,
    evaluate_budget_alerts,
)
from app.services.notification_service import create_notification
from app.services.report_service import build_filtered_transactions_query
from app.utils.constants import (
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    OVERALL_BUDGET_CATEGORY,
    PAYMENT_METHODS,
    TRANSACTION_TYPES,
    VALID_BUDGET_CATEGORIES,
)
from app.utils.validators import parse_iso_date, parse_positive_amount

READ_TOOLS = {
    "get_transactions",
    "get_financial_summary",
    "get_category_analytics",
}

UI_TOOLS = {
    "update_dashboard_filter",
    "refresh_dashboard",
}

MUTATION_TOOLS = {
    "add_transaction",
    "update_transaction",
    "delete_transaction",
    "set_budget",
    "update_budget",
    "delete_budget",
}

ALLOWED_TOOLS = READ_TOOLS | UI_TOOLS | MUTATION_TOOLS

EXPENSE_ALIASES = {
    "food": "Food",
    "khana": "Food",
    "dining": "Food",
    "lunch": "Food",
    "dinner": "Food",
    "breakfast": "Food",
    "snacks": "Food",
    "groceries": "Food",
    "grocery": "Food",
    "coffee": "Food",
    "tea": "Food",
    "chai": "Food",
    "restaurant": "Food",
    "shopping": "Shopping",
    "clothes": "Shopping",
    "amazon": "Shopping",
    "flipkart": "Shopping",
    "transportation": "Transportation",
    "transport": "Transportation",
    "cab": "Transportation",
    "uber": "Transportation",
    "ola": "Transportation",
    "auto": "Transportation",
    "bus": "Transportation",
    "metro": "Transportation",
    "train": "Transportation",
    "petrol": "Transportation",
    "fuel": "Transportation",
    "education": "Education",
    "books": "Education",
    "fees": "Education",
    "tuition": "Education",
    "course": "Education",
    "entertainment": "Entertainment",
    "movie": "Entertainment",
    "movies": "Entertainment",
    "netflix": "Entertainment",
    "games": "Entertainment",
    "healthcare": "Healthcare",
    "health": "Healthcare",
    "medical": "Healthcare",
    "medicine": "Healthcare",
    "doctor": "Healthcare",
    "hospital": "Healthcare",
    "rent": "Rent",
    "kiraya": "Rent",
    "bills": "Bills",
    "bill": "Bills",
    "electricity": "Bills",
    "internet": "Bills",
    "wifi": "Bills",
    "recharge": "Bills",
    "utilities": "Bills",
    "travel": "Travel",
    "trip": "Travel",
    "flight": "Travel",
    "hotel": "Travel",
    "other": "Other",
    "misc": "Other",
    "miscellaneous": "Other",
}

INCOME_ALIASES = {
    "salary": "Salary",
    "paycheck": "Salary",
    "stipend": "Salary",
    "wages": "Salary",
    "freelancing": "Freelancing",
    "freelance": "Freelancing",
    "consulting": "Freelancing",
    "scholarship": "Scholarship",
    "grant": "Scholarship",
    "fellowship": "Scholarship",
    "business": "Business",
    "profit": "Business",
    "sales": "Business",
    "other income": "Other Income",
    "other": "Other Income",
    "bonus": "Other Income",
    "gift": "Other Income",
}

PAYMENT_ALIASES = {
    "upi": "UPI",
    "gpay": "UPI",
    "phonepe": "UPI",
    "paytm": "UPI",
    "debit card": "Debit Card",
    "debit": "Debit Card",
    "credit card": "Credit Card",
    "credit": "Credit Card",
    "net banking": "Net Banking",
    "netbanking": "Net Banking",
    "cash": "Cash",
    "wallet": "Wallet",
    "bank transfer": "Bank Transfer",
    "neft": "Bank Transfer",
    "imps": "Bank Transfer",
    "rtgs": "Bank Transfer",
}

TOOL_DEFINITIONS = [
    {
        "type": "function",
        "function": {
            "name": "add_transaction",
            "description": (
                "Prepare adding a new income or expense transaction for confirmation. "
                "Requires transaction_type ('income' or 'expense'), positive amount, and valid category. "
                "Never call this if amount or category is unclear — ask the user first."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "transaction_type": {
                        "type": "string",
                        "enum": ["income", "expense"],
                    },
                    "amount": {"type": "number"},
                    "category": {
                        "type": "string",
                        "description": (
                            "Expense categories: Food, Shopping, Transportation, Education, "
                            "Entertainment, Healthcare, Rent, Bills, Travel, Other. "
                            "Income categories: Salary, Freelancing, Scholarship, Business, Other Income."
                        ),
                    },
                    "description": {"type": "string"},
                    "transaction_date": {
                        "type": "string",
                        "description": "Date in YYYY-MM-DD format. Default today if omitted.",
                    },
                    "payment_method": {
                        "type": "string",
                        "enum": PAYMENT_METHODS,
                    },
                },
                "required": ["transaction_type", "amount", "category"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_transaction",
            "description": (
                "Prepare updating an existing transaction by its exact numeric transaction_id. "
                "Call get_transactions first to identify the exact transaction_id. If multiple match, ask the user which one."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "transaction_id": {"type": "integer"},
                    "transaction_type": {"type": "string", "enum": ["income", "expense"]},
                    "amount": {"type": "number"},
                    "category": {"type": "string"},
                    "description": {"type": "string"},
                    "transaction_date": {"type": "string"},
                    "payment_method": {"type": "string", "enum": PAYMENT_METHODS},
                },
                "required": ["transaction_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_transaction",
            "description": (
                "Prepare deleting a specific transaction by its exact numeric transaction_id. "
                "Call get_transactions first to verify the exact record. Never guess when multiple match."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "transaction_id": {"type": "integer"},
                },
                "required": ["transaction_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_transactions",
            "description": "Search and list the authenticated user's real transactions from the database.",
            "parameters": {
                "type": "object",
                "properties": {
                    "search": {"type": "string"},
                    "category": {"type": "string"},
                    "transaction_type": {"type": "string", "enum": ["income", "expense"]},
                    "start_date": {"type": "string", "description": "YYYY-MM-DD"},
                    "end_date": {"type": "string", "description": "YYYY-MM-DD"},
                    "min_amount": {"type": "number"},
                    "max_amount": {"type": "number"},
                    "limit": {"type": "integer"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_budget",
            "description": (
                "Always call this tool when the user asks to set, create, or change a monthly budget "
                "('Overall Monthly') or a category-wise budget (e.g., Food, Shopping). Prepares a confirmation preview."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "description": "'Overall Monthly' for monthly total budget, or an expense category (Food, Shopping, etc.).",
                    },
                    "amount": {"type": "number"},
                    "month": {"type": "integer"},
                    "year": {"type": "integer"},
                },
                "required": ["category", "amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_budget",
            "description": "Prepare updating an existing monthly or category budget for confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "budget_id": {"type": "integer"},
                    "category": {"type": "string"},
                    "amount": {"type": "number"},
                    "month": {"type": "integer"},
                    "year": {"type": "integer"},
                },
                "required": ["amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_budget",
            "description": "Prepare deleting an existing monthly or category budget for confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "budget_id": {"type": "integer"},
                    "category": {"type": "string"},
                    "month": {"type": "integer"},
                    "year": {"type": "integer"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_financial_summary",
            "description": "Fetch live financial summary (income, expenses, balance, savings, budgets) for a given period.",
            "parameters": {
                "type": "object",
                "properties": {
                    "period": {
                        "type": "string",
                        "enum": ["daily", "weekly", "monthly", "3m", "6m", "yearly", "all", "custom"],
                    },
                    "start_date": {"type": "string"},
                    "end_date": {"type": "string"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_category_analytics",
            "description": "Fetch category-wise spending distribution and optionally compare specific categories.",
            "parameters": {
                "type": "object",
                "properties": {
                    "range_key": {
                        "type": "string",
                        "enum": ["7d", "30d", "3m", "6m", "year", "all", "custom"],
                    },
                    "start_date": {"type": "string"},
                    "end_date": {"type": "string"},
                    "categories": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_dashboard_filter",
            "description": (
                "Update the active FINTRACK dashboard view and filters (transactions, analytics, reports, budgets, overview). "
                "Use this when the user asks to show/display filtered transactions, date ranges, or reports on the dashboard."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "target_view": {
                        "type": "string",
                        "enum": ["overview", "transactions", "analytics", "reports", "budgets"],
                    },
                    "range_key": {
                        "type": "string",
                        "enum": ["7d", "30d", "6m", "year", "custom"],
                    },
                    "period": {
                        "type": "string",
                        "enum": ["daily", "weekly", "monthly", "yearly", "all", "custom"],
                    },
                    "start_date": {"type": "string"},
                    "end_date": {"type": "string"},
                    "category": {"type": "string"},
                    "transaction_type": {"type": "string", "enum": ["all", "income", "expense"]},
                    "search": {"type": "string"},
                },
                "required": ["target_view"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "refresh_dashboard",
            "description": "Refresh the live FINTRACK dashboard data and charts from the database.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
]


def _format_inr(amount: float) -> str:
    val = float(amount)
    if val.is_integer():
        return f"₹{int(val):,}"
    return f"₹{val:,.2f}"


def _format_human_date(d: date) -> str:
    return d.strftime("%d %B %Y").lstrip("0")


def _parse_tx_id(raw_id) -> int | None:
    if isinstance(raw_id, int) and raw_id > 0:
        return raw_id
    if isinstance(raw_id, str):
        m = re.search(r"(\d+)", raw_id.strip())
        if m:
            val = int(m.group(1))
            return val if val > 0 else None
    return None


def normalize_category(raw_cat: str | None, tx_type: str) -> str | None:
    if not isinstance(raw_cat, str) or not raw_cat.strip():
        return None
    cleaned = raw_cat.strip()
    valid_list = INCOME_CATEGORIES if tx_type == "income" else EXPENSE_CATEGORIES
    for c in valid_list:
        if c.lower() == cleaned.lower():
            return c
    alias_map = INCOME_ALIASES if tx_type == "income" else EXPENSE_ALIASES
    return alias_map.get(cleaned.lower())


def normalize_budget_category(raw_cat: str | None) -> str | None:
    if not isinstance(raw_cat, str) or not raw_cat.strip():
        return None
    cleaned = raw_cat.strip().lower()
    if cleaned in ("overall", "overall monthly", "monthly", "monthly budget", "total", "all"):
        return OVERALL_BUDGET_CATEGORY
    for c in VALID_BUDGET_CATEGORIES:
        if c.lower() == cleaned:
            return c
    return EXPENSE_ALIASES.get(cleaned)


def normalize_payment_method(raw_pm: str | None) -> str:
    if not isinstance(raw_pm, str) or not raw_pm.strip():
        return "UPI"
    cleaned = raw_pm.strip()
    for pm in PAYMENT_METHODS:
        if pm.lower() == cleaned.lower():
            return pm
    return PAYMENT_ALIASES.get(cleaned.lower(), "UPI")


def _resolve_period_dates(
    period: str | None, start_date_str: str | None = None, end_date_str: str | None = None
) -> tuple[date | None, date | None, str, str | None]:
    today = date.today()
    key = (period or "monthly").strip().lower()

    if key == "daily":
        return today, today, "daily", None
    if key in ("weekly", "7d"):
        return today - timedelta(days=6), today, "weekly", None
    if key == "30d":
        return today - timedelta(days=29), today, "30d", None
    if key == "monthly":
        return date(today.year, today.month, 1), today, "monthly", None
    if key == "3m":
        y, m = _shift_month(today.year, today.month, -2)
        return date(y, m, 1), today, "3m", None
    if key == "6m":
        y, m = _shift_month(today.year, today.month, -5)
        return date(y, m, 1), today, "6m", None
    if key in ("yearly", "year"):
        return date(today.year, 1, 1), today, "yearly", None
    if key == "all":
        return None, None, "all", None
    if key == "custom":
        s_val, e_val = None, None
        if start_date_str:
            ok, res = parse_iso_date(start_date_str, "Start date")
            if not ok:
                return None, None, "custom", str(res)
            s_val = res
        if end_date_str:
            ok, res = parse_iso_date(end_date_str, "End date")
            if not ok:
                return None, None, "custom", str(res)
            e_val = res
        if s_val and e_val and s_val > e_val:
            return None, None, "custom", "Start date must be on or before end date."
        return s_val, e_val, "custom", None

    return None, None, key, "Invalid period."


# =====================================================================
# TIER 1: READ-ONLY DATABASE TOOLS
# =====================================================================

def exec_get_transactions(user: User, args: dict) -> dict:
    search = args.get("search")
    tx_type = (args.get("transaction_type") or "").strip().lower() or None
    if tx_type and tx_type not in TRANSACTION_TYPES:
        tx_type = None

    raw_cat = args.get("category")
    category = None
    if isinstance(raw_cat, str) and raw_cat.strip() and raw_cat.strip().lower() != "all":
        if tx_type:
            category = normalize_category(raw_cat, tx_type) or raw_cat.strip()
        else:
            category = (
                normalize_category(raw_cat, "expense")
                or normalize_category(raw_cat, "income")
                or raw_cat.strip()
            )

    start_date, end_date = None, None
    if args.get("start_date"):
        ok, res = parse_iso_date(str(args["start_date"]), "Start date")
        if ok:
            start_date = res
    if args.get("end_date"):
        ok, res = parse_iso_date(str(args["end_date"]), "End date")
        if ok:
            end_date = res

    query = build_filtered_transactions_query(
        user_id=user.id,
        search=search,
        category=category,
        transaction_type=tx_type,
        start_date=start_date,
        end_date=end_date,
    )

    if args.get("min_amount") is not None:
        try:
            query = query.filter(Transaction.amount >= Decimal(str(args["min_amount"])))
        except Exception:
            pass
    if args.get("max_amount") is not None:
        try:
            query = query.filter(Transaction.amount <= Decimal(str(args["max_amount"])))
        except Exception:
            pass

    try:
        limit = min(25, max(1, int(args.get("limit", 10))))
    except (TypeError, ValueError):
        limit = 10

    total_matching = query.count()
    rows = (
        query.order_by(Transaction.transaction_date.desc(), Transaction.id.desc())
        .limit(limit)
        .all()
    )

    return {
        "total_matching": total_matching,
        "returned_count": len(rows),
        "transactions": [tx.to_dict() for tx in rows],
    }


def exec_get_financial_summary(user: User, args: dict) -> dict:
    period = args.get("period", "monthly")
    s_date, e_date, resolved_period, err = _resolve_period_dates(
        period, args.get("start_date"), args.get("end_date")
    )
    if err:
        return {"error": err}

    dashboard_sum, _ = get_dashboard_summary(user.id)
    today = date.today()
    budgets_view = compute_budgets_with_usage(user.id, today.month, today.year)

    tx_query = build_filtered_transactions_query(
        user_id=user.id, start_date=s_date, end_date=e_date
    )
    txs = tx_query.all()

    p_income = round(sum(float(t.amount) for t in txs if t.transaction_type == "income"), 2)
    p_expenses = round(sum(float(t.amount) for t in txs if t.transaction_type == "expense"), 2)
    cat_totals: dict[str, float] = {}
    for t in txs:
        if t.transaction_type == "expense":
            cat_totals[t.category] = round(cat_totals.get(t.category, 0.0) + float(t.amount), 2)

    sorted_cats = sorted(cat_totals.items(), key=lambda x: x[1], reverse=True)
    highest_cat = (
        {"category": sorted_cats[0][0], "amount": sorted_cats[0][1]}
        if sorted_cats
        else None
    )

    return {
        "period": resolved_period,
        "start_date": s_date.isoformat() if s_date else "all-time",
        "end_date": e_date.isoformat() if e_date else today.isoformat(),
        "period_income": p_income,
        "period_expenses": p_expenses,
        "period_net_savings": round(p_income - p_expenses, 2),
        "period_transaction_count": len(txs),
        "highest_expense_category_in_period": highest_cat,
        "all_time_balance": dashboard_sum["total_balance"] if dashboard_sum else 0.0,
        "all_time_income": dashboard_sum["total_income"] if dashboard_sum else 0.0,
        "all_time_expenses": dashboard_sum["total_expenses"] if dashboard_sum else 0.0,
        "current_month_budgets_summary": budgets_view["summary"],
        "current_month_budgets": budgets_view["budgets"],
    }


def exec_get_category_analytics(user: User, args: dict) -> dict:
    range_key = args.get("range_key", "30d")
    s_date, e_date, resolved, err = _resolve_period_dates(
        range_key, args.get("start_date"), args.get("end_date")
    )
    if err:
        return {"error": err}

    query = db.session.query(
        Transaction.transaction_type,
        Transaction.category,
        func.sum(Transaction.amount),
        func.count(Transaction.id),
    ).filter(Transaction.user_id == user.id)

    if s_date is not None:
        query = query.filter(Transaction.transaction_date >= s_date)
    if e_date is not None:
        query = query.filter(Transaction.transaction_date <= e_date)

    rows = (
        query.group_by(Transaction.transaction_type, Transaction.category)
        .order_by(func.sum(Transaction.amount).desc())
        .all()
    )

    expenses = []
    total_exp = 0.0
    for tx_type, cat, total_amt, cnt in rows:
        if tx_type == "expense":
            amt = round(float(total_amt or 0), 2)
            total_exp += amt
            expenses.append({"category": cat, "amount": amt, "count": int(cnt)})

    for item in expenses:
        item["percentage"] = round((item["amount"] / total_exp) * 100, 1) if total_exp > 0 else 0.0

    requested_cats = args.get("categories") or []
    comparison = {}
    if isinstance(requested_cats, list) and requested_cats:
        exp_map = {e["category"].lower(): e for e in expenses}
        for rc in requested_cats:
            norm = normalize_category(str(rc), "expense") or str(rc).strip()
            comparison[norm] = exp_map.get(norm.lower(), {"category": norm, "amount": 0.0, "count": 0, "percentage": 0.0})

    return {
        "range": resolved,
        "start_date": s_date.isoformat() if s_date else "all-time",
        "end_date": e_date.isoformat() if e_date else date.today().isoformat(),
        "total_expense": round(total_exp, 2),
        "expense_categories": expenses,
        "top_3_expense_categories": expenses[:3],
        "requested_comparison": comparison or None,
    }


# =====================================================================
# TIER 2: UI DASHBOARD CONTROL ACTIONS (No confirmation required)
# =====================================================================

def build_ui_action(tool_name: str, args: dict) -> tuple[dict | None, str | None]:
    if tool_name == "refresh_dashboard":
        return {"type": "refresh_dashboard"}, None

    if tool_name == "update_dashboard_filter":
        target_view = (args.get("target_view") or "overview").strip().lower()
        if target_view not in ("overview", "transactions", "analytics", "reports", "budgets"):
            return None, "Invalid target dashboard view."

        payload = {"target_view": target_view}
        if args.get("range_key") in ("7d", "30d", "6m", "year", "custom"):
            payload["range_key"] = args["range_key"]
        if args.get("period") in ("daily", "weekly", "monthly", "yearly", "all", "custom"):
            payload["period"] = args["period"]
        if args.get("start_date"):
            ok, d = parse_iso_date(str(args["start_date"]), "Start date")
            if ok:
                payload["start_date"] = d.isoformat()
        if args.get("end_date"):
            ok, d = parse_iso_date(str(args["end_date"]), "End date")
            if ok:
                payload["end_date"] = d.isoformat()
        if args.get("transaction_type") in ("all", "income", "expense"):
            payload["transaction_type"] = args["transaction_type"]
        if args.get("category"):
            raw_c = str(args["category"]).strip()
            if raw_c.lower() == "all":
                payload["category"] = "all"
            else:
                payload["category"] = (
                    normalize_category(raw_c, "expense")
                    or normalize_category(raw_c, "income")
                    or raw_c
                )
        if args.get("search"):
            payload["search"] = str(args["search"]).strip()[:100]

        return {"type": "update_dashboard_filter", "payload": payload}, None

    return None, "Unknown UI action."


# =====================================================================
# TIER 3: MUTATION TOOLS -> PREPARE PENDING CONFIRMATION
# =====================================================================

def prepare_mutation_action(
    user: User, session_id: str, tool_name: str, args: dict
) -> tuple[PendingAction | None, str | None]:
    today = date.today()

    if tool_name == "add_transaction":
        tx_type = (args.get("transaction_type") or "").strip().lower()
        if tx_type not in TRANSACTION_TYPES:
            return None, "Transaction type must be 'income' or 'expense'."

        ok_amt, amt_val = parse_positive_amount(args.get("amount"), "Amount")
        if not ok_amt:
            return None, str(amt_val)

        category = normalize_category(args.get("category"), tx_type)
        if not category:
            valid = ", ".join(INCOME_CATEGORIES if tx_type == "income" else EXPENSE_CATEGORIES)
            return None, f"Please specify a valid {tx_type} category ({valid})."

        raw_date = args.get("transaction_date")
        if raw_date:
            ok_date, date_val = parse_iso_date(str(raw_date), "Transaction date")
            if not ok_date:
                return None, str(date_val)
        else:
            date_val = today

        desc = (args.get("description") or "").strip()
        if not desc:
            desc = f"{category} {tx_type}"
        desc = desc[:255]

        payment_method = normalize_payment_method(args.get("payment_method"))

        clean_args = {
            "transaction_type": tx_type,
            "amount": float(amt_val),
            "category": category,
            "description": desc,
            "transaction_date": date_val.isoformat(),
            "payment_method": payment_method,
        }
        preview = {
            "title": "Confirm Transaction",
            "confirm_label": "Confirm & Add",
            "variant": "primary",
            "fields": [
                {"label": "Transaction Type", "value": tx_type.capitalize()},
                {"label": "Amount", "value": _format_inr(float(amt_val))},
                {"label": "Category", "value": category},
                {"label": "Date", "value": _format_human_date(date_val)},
                {"label": "Description", "value": desc},
                {"label": "Payment Method", "value": payment_method},
            ],
        }

    elif tool_name == "update_transaction":
        tx_id = _parse_tx_id(args.get("transaction_id"))
        if not tx_id:
            return None, "Please identify the exact transaction ID to update."

        tx = Transaction.query.filter_by(id=tx_id, user_id=user.id).first()
        if tx is None:
            return None, f"Transaction TXN-{tx_id} was not found in your account."

        new_type = (args.get("transaction_type") or tx.transaction_type).strip().lower()
        if new_type not in TRANSACTION_TYPES:
            return None, "Transaction type must be 'income' or 'expense'."

        if args.get("amount") is not None:
            ok_amt, amt_val = parse_positive_amount(args.get("amount"), "Amount")
            if not ok_amt:
                return None, str(amt_val)
            new_amount = float(amt_val)
        else:
            new_amount = float(tx.amount)

        if args.get("category") is not None:
            new_cat = normalize_category(args.get("category"), new_type)
            if not new_cat:
                valid = ", ".join(INCOME_CATEGORIES if new_type == "income" else EXPENSE_CATEGORIES)
                return None, f"Invalid category for {new_type}. Choose from: {valid}."
        else:
            new_cat = tx.category
            valid_list = INCOME_CATEGORIES if new_type == "income" else EXPENSE_CATEGORIES
            if new_cat not in valid_list:
                return None, f"Existing category '{new_cat}' does not match type '{new_type}'. Please specify a valid category."

        if args.get("transaction_date") is not None:
            ok_date, new_date = parse_iso_date(str(args.get("transaction_date")), "Transaction date")
            if not ok_date:
                return None, str(new_date)
        else:
            new_date = tx.transaction_date

        new_desc = (
            args.get("description").strip()[:255]
            if isinstance(args.get("description"), str) and args.get("description").strip()
            else tx.description
        )
        new_pm = (
            normalize_payment_method(args.get("payment_method"))
            if args.get("payment_method")
            else tx.payment_method
        )

        changes = []
        if new_type != tx.transaction_type:
            changes.append({"label": "Type", "value": f"{tx.transaction_type.capitalize()} → {new_type.capitalize()}"})
        if round(new_amount, 2) != round(float(tx.amount), 2):
            changes.append({"label": "Amount", "value": f"{_format_inr(float(tx.amount))} → {_format_inr(new_amount)}"})
        if new_cat != tx.category:
            changes.append({"label": "Category", "value": f"{tx.category} → {new_cat}"})
        if new_desc != tx.description:
            changes.append({"label": "Description", "value": f"{tx.description} → {new_desc}"})
        if new_date != tx.transaction_date:
            changes.append({"label": "Date", "value": f"{_format_human_date(tx.transaction_date)} → {_format_human_date(new_date)}"})
        if new_pm != tx.payment_method:
            changes.append({"label": "Payment Method", "value": f"{tx.payment_method} → {new_pm}"})

        if not changes:
            return None, "No changes detected compared to the existing transaction."

        clean_args = {
            "transaction_id": tx.id,
            "transaction_type": new_type,
            "amount": new_amount,
            "category": new_cat,
            "description": new_desc,
            "transaction_date": new_date.isoformat(),
            "payment_method": new_pm,
        }
        preview = {
            "title": f"Confirm Update (TXN-{tx.id})",
            "confirm_label": "Confirm Update",
            "variant": "primary",
            "fields": [
                {"label": "Record", "value": f"TXN-{tx.id} ({tx.description})"},
                *changes,
            ],
        }

    elif tool_name == "delete_transaction":
        tx_id = _parse_tx_id(args.get("transaction_id"))
        if not tx_id:
            return None, "Please identify the exact transaction ID to delete."

        tx = Transaction.query.filter_by(id=tx_id, user_id=user.id).first()
        if tx is None:
            return None, f"Transaction TXN-{tx_id} was not found in your account."

        clean_args = {"transaction_id": tx.id}
        preview = {
            "title": f"Confirm Deletion (TXN-{tx.id})",
            "confirm_label": "Confirm Delete",
            "variant": "danger",
            "fields": [
                {"label": "Transaction ID", "value": f"TXN-{tx.id}"},
                {"label": "Type", "value": tx.transaction_type.capitalize()},
                {"label": "Amount", "value": _format_inr(float(tx.amount))},
                {"label": "Category", "value": tx.category},
                {"label": "Date", "value": _format_human_date(tx.transaction_date)},
                {"label": "Description", "value": tx.description},
            ],
        }

    elif tool_name in ("set_budget", "update_budget"):
        month = args.get("month") or today.month
        year = args.get("year") or today.year
        try:
            month = int(month)
            year = int(year)
        except (TypeError, ValueError):
            return None, "Month and year must be valid numbers."
        if month < 1 or month > 12 or year < 2000 or year > 2100:
            return None, "Month must be 1-12 and year between 2000 and 2100."

        ok_amt, amt_val = parse_positive_amount(args.get("amount"), "Budget amount")
        if not ok_amt:
            return None, str(amt_val)

        budget_id = _parse_tx_id(args.get("budget_id"))
        existing = None
        if budget_id:
            existing = Budget.query.filter_by(id=budget_id, user_id=user.id).first()
            if existing is None:
                return None, "That budget was not found in your account."
            category = existing.category
            month = existing.month
            year = existing.year
        else:
            category = normalize_budget_category(args.get("category"))
            if not category:
                return None, "Please specify 'Overall Monthly' or a valid expense category (e.g., Food, Shopping)."
            existing = Budget.query.filter_by(
                user_id=user.id, category=category, month=month, year=year
            ).first()

        month_label = f"{calendar.month_name[month]} {year}"
        if existing is not None:
            tool_name = "update_budget"
            clean_args = {
                "budget_id": existing.id,
                "category": category,
                "amount": float(amt_val),
                "month": month,
                "year": year,
            }
            preview = {
                "title": "Confirm Budget Update",
                "confirm_label": "Confirm Update",
                "variant": "primary",
                "fields": [
                    {"label": "Budget Scope", "value": category},
                    {"label": "Period", "value": month_label},
                    {
                        "label": "Limit Change",
                        "value": f"{_format_inr(float(existing.amount))} → {_format_inr(float(amt_val))}",
                    },
                ],
            }
        else:
            if tool_name == "update_budget" and not args.get("category"):
                return None, "Could not find an existing budget to update."
            tool_name = "set_budget"
            clean_args = {
                "category": category,
                "amount": float(amt_val),
                "month": month,
                "year": year,
            }
            preview = {
                "title": "Confirm New Budget",
                "confirm_label": "Confirm Budget",
                "variant": "primary",
                "fields": [
                    {"label": "Budget Scope", "value": category},
                    {"label": "Period", "value": month_label},
                    {"label": "Budget Limit", "value": _format_inr(float(amt_val))},
                ],
            }

    elif tool_name == "delete_budget":
        budget_id = _parse_tx_id(args.get("budget_id"))
        month = int(args.get("month") or today.month)
        year = int(args.get("year") or today.year)

        if budget_id:
            existing = Budget.query.filter_by(id=budget_id, user_id=user.id).first()
        else:
            category = normalize_budget_category(args.get("category"))
            if not category:
                return None, "Please specify which budget category you want to delete."
            existing = Budget.query.filter_by(
                user_id=user.id, category=category, month=month, year=year
            ).first()

        if existing is None:
            return None, "No matching budget was found for deletion."

        month_label = f"{calendar.month_name[existing.month]} {existing.year}"
        clean_args = {"budget_id": existing.id}
        preview = {
            "title": "Confirm Budget Deletion",
            "confirm_label": "Confirm Delete",
            "variant": "danger",
            "fields": [
                {"label": "Budget Scope", "value": existing.category},
                {"label": "Period", "value": month_label},
                {"label": "Budget Limit", "value": _format_inr(float(existing.amount))},
            ],
        }
    else:
        return None, "Action is not permitted."

    pending = PendingAction(
        user_id=user.id,
        session_id=session_id,
        action_name=tool_name,
        arguments_json=json.dumps(clean_args),
        preview_json=json.dumps(preview),
        status="pending",
    )
    return pending, None


def execute_confirmed_action(pending: PendingAction, user: User) -> tuple[dict | None, str | None]:
    """Execute a previously validated PendingAction after explicit user confirmation."""
    if pending.user_id != user.id:
        return None, "Unauthorized action."
    if pending.status != "pending":
        return None, f"This action has already been {pending.status}."

    args = pending.get_arguments()
    action = pending.action_name
    alerts = []

    if action == "add_transaction":
        tx_type = (args.get("transaction_type") or "").lower()
        ok_amt, amt_val = parse_positive_amount(args.get("amount"), "Amount")
        category = normalize_category(args.get("category"), tx_type)
        ok_date, tx_date = parse_iso_date(args.get("transaction_date", ""), "Date")
        if tx_type not in TRANSACTION_TYPES or not ok_amt or not category or not ok_date:
            return None, "Stored transaction parameters failed validation."

        desc = (args.get("description") or f"{category} {tx_type}").strip()[:255]
        pm = normalize_payment_method(args.get("payment_method"))

        tx = Transaction(
            user_id=user.id,
            transaction_type=tx_type,
            amount=amt_val,
            category=category,
            description=desc,
            payment_method=pm,
            transaction_date=tx_date,
        )
        db.session.add(tx)
        db.session.flush()

        create_notification(
            user_id=user.id,
            title=f"{tx_type.capitalize()} Added via FIN-G",
            message=f"Recorded {tx_type} of {_format_inr(float(amt_val))} under {category} ({desc}).",
            notification_type="success",
            commit=False,
        )
        if tx_type == "expense":
            alerts = evaluate_budget_alerts(user.id, category, tx_date, commit=False)

        reply = (
            f"Done! Your **{_format_inr(float(amt_val))}** **{category}** {tx_type} "
            f"for **{_format_human_date(tx_date)}** has been added (`TXN-{tx.id}`). "
            "Your dashboard and balances have been updated."
        )

    elif action == "update_transaction":
        tx = Transaction.query.filter_by(
            id=args.get("transaction_id"), user_id=user.id
        ).first()
        if tx is None:
            return None, "Transaction no longer exists."

        tx_type = args.get("transaction_type", tx.transaction_type)
        ok_amt, amt_val = parse_positive_amount(args.get("amount"), "Amount")
        category = normalize_category(args.get("category"), tx_type)
        ok_date, tx_date = parse_iso_date(args.get("transaction_date", ""), "Date")
        if tx_type not in TRANSACTION_TYPES or not ok_amt or not category or not ok_date:
            return None, "Updated transaction parameters failed validation."

        tx.transaction_type = tx_type
        tx.amount = amt_val
        tx.category = category
        tx.description = (args.get("description") or tx.description).strip()[:255]
        tx.payment_method = normalize_payment_method(args.get("payment_method"))
        tx.transaction_date = tx_date
        db.session.flush()

        create_notification(
            user_id=user.id,
            title="Transaction Updated via FIN-G",
            message=f"Updated TXN-{tx.id} to {_format_inr(float(amt_val))} under {category}.",
            notification_type="info",
            commit=False,
        )
        if tx_type == "expense":
            alerts = evaluate_budget_alerts(user.id, category, tx_date, commit=False)

        reply = (
            f"Done! Transaction **TXN-{tx.id}** has been updated to "
            f"**{_format_inr(float(amt_val))}** under **{category}**. "
            "Your dashboard has been refreshed."
        )

    elif action == "delete_transaction":
        tx = Transaction.query.filter_by(
            id=args.get("transaction_id"), user_id=user.id
        ).first()
        if tx is None:
            return None, "Transaction no longer exists."

        amt_num = float(tx.amount)
        cat = tx.category
        desc = tx.description
        tx_id = tx.id
        db.session.delete(tx)

        create_notification(
            user_id=user.id,
            title="Transaction Deleted via FIN-G",
            message=f"Deleted TXN-{tx_id} ({desc} — {_format_inr(amt_num)}).",
            notification_type="info",
            commit=False,
        )
        reply = (
            f"Done! Transaction **TXN-{tx_id}** (**{desc}**, **{_format_inr(amt_num)}** under **{cat}**) "
            "has been deleted and your balances have been recalculated."
        )

    elif action == "set_budget":
        category = normalize_budget_category(args.get("category"))
        ok_amt, amt_val = parse_positive_amount(args.get("amount"), "Budget amount")
        month = int(args.get("month"))
        year = int(args.get("year"))
        if not category or not ok_amt:
            return None, "Invalid budget parameters."

        existing = Budget.query.filter_by(
            user_id=user.id, category=category, month=month, year=year
        ).first()
        if existing is not None:
            existing.amount = amt_val
            budget_obj = existing
        else:
            budget_obj = Budget(
                user_id=user.id, category=category, amount=amt_val, month=month, year=year
            )
            db.session.add(budget_obj)
        db.session.flush()

        month_label = f"{calendar.month_abbr[month]} {year}"
        create_notification(
            user_id=user.id,
            title="Budget Saved via FIN-G",
            message=f"Set {category} budget to {_format_inr(float(amt_val))} for {month_label}.",
            notification_type="success",
            commit=False,
        )
        alerts = evaluate_budget_alerts(user.id, category, date(year, month, 1), commit=False)
        usage = compute_budgets_with_usage(user.id, month, year)
        b_item = next((b for b in usage["budgets"] if b["id"] == budget_obj.id), None)
        rem_text = f" Remaining: **{_format_inr(b_item['remaining'])}** ({b_item['usage_percentage']}% used)." if b_item else ""

        reply = (
            f"Done! Your **{category}** budget for **{month_label}** is set to "
            f"**{_format_inr(float(amt_val))}**.{rem_text} Your dashboard has been updated."
        )

    elif action == "update_budget":
        budget_obj = Budget.query.filter_by(
            id=args.get("budget_id"), user_id=user.id
        ).first()
        if budget_obj is None:
            return None, "Budget no longer exists."

        ok_amt, amt_val = parse_positive_amount(args.get("amount"), "Budget amount")
        if not ok_amt:
            return None, "Invalid budget amount."

        budget_obj.amount = amt_val
        db.session.flush()
        month_label = f"{calendar.month_abbr[budget_obj.month]} {budget_obj.year}"
        create_notification(
            user_id=user.id,
            title="Budget Updated via FIN-G",
            message=f"Updated {budget_obj.category} budget to {_format_inr(float(amt_val))} for {month_label}.",
            notification_type="info",
            commit=False,
        )
        alerts = evaluate_budget_alerts(
            user.id, budget_obj.category, date(budget_obj.year, budget_obj.month, 1), commit=False
        )
        usage = compute_budgets_with_usage(user.id, budget_obj.month, budget_obj.year)
        b_item = next((b for b in usage["budgets"] if b["id"] == budget_obj.id), None)
        rem_text = f" Remaining: **{_format_inr(b_item['remaining'])}** ({b_item['usage_percentage']}% used)." if b_item else ""

        reply = (
            f"Done! Your **{budget_obj.category}** budget for **{month_label}** has been updated to "
            f"**{_format_inr(float(amt_val))}**.{rem_text}"
        )

    elif action == "delete_budget":
        budget_obj = Budget.query.filter_by(
            id=args.get("budget_id"), user_id=user.id
        ).first()
        if budget_obj is None:
            return None, "Budget no longer exists."

        cat = budget_obj.category
        month_label = f"{calendar.month_abbr[budget_obj.month]} {budget_obj.year}"
        db.session.delete(budget_obj)
        create_notification(
            user_id=user.id,
            title="Budget Deleted via FIN-G",
            message=f"Deleted {cat} budget for {month_label}.",
            notification_type="info",
            commit=False,
        )
        reply = f"Done! Your **{cat}** budget for **{month_label}** has been deleted."

    else:
        return None, "Unsupported action."

    pending.status = "confirmed"
    pending.resolved_at = datetime.now(timezone.utc)
    db.session.commit()

    return {
        "reply": reply,
        "alerts": alerts,
        "refresh_dashboard": True,
    }, None
