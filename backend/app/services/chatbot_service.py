import json
import re
import threading
import time
from collections import defaultdict, deque
from datetime import date, timedelta
import requests
from flask import current_app
from sqlalchemy import func
from app.extensions import db
from app.models.chat import PendingAction
from app.models.transaction import Transaction
from app.models.user import User
from app.services.analytics_service import (
    get_category_analytics,
    get_dashboard_summary,
    get_time_series_analytics,
)
from app.services.budget_service import (
    compute_budgets_with_usage,
    get_month_bounds,
)
from app.services.fin_g_actions import (
    ALLOWED_TOOLS,
    MUTATION_TOOLS,
    READ_TOOLS,
    TOOL_DEFINITIONS,
    UI_TOOLS,
    build_ui_action,
    exec_get_category_analytics,
    exec_get_financial_summary,
    exec_get_transactions,
    prepare_mutation_action,
)
from app.utils.constants import (
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
)

FING_SYSTEM_INSTRUCTIONS = """You are FIN-G ("Just Ask. FIN-G Gets It Done."), the intelligent AI Action Assistant inside the FINTRACK Personal Expense Tracker application.

Your purpose is to help users understand and manage their personal finances AND execute authorized Money Tracking and Dashboard Control actions using the provided tools.

CAPABILITIES & STRICT BOUNDARIES:
You ONLY control Money Tracking and Dashboard modules:
1. Adding income or expenses (add_transaction — requires explicit user confirmation).
2. Editing transactions (get_transactions first to identify exact ID -> update_transaction — requires confirmation).
3. Deleting transactions (get_transactions first to identify exact ID -> delete_transaction — requires confirmation).
4. Searching & listing transactions (get_transactions).
5. Setting, updating, or deleting monthly/category budgets (set_budget, update_budget, delete_budget — requires confirmation).
6. Fetching financial summaries and category analytics (get_financial_summary, get_category_analytics).
7. Controlling dashboard views and date/category filters or refreshing the dashboard (update_dashboard_filter, refresh_dashboard).

RESTRICTED ACTIONS (NEVER PERFORM):
- Never modify user profile, passwords, email, settings, authentication, or any non-finance part of the application. If asked, politely explain that FIN-G only handles Money Tracking and Dashboard actions.
- Never execute raw SQL or fabricate database records.

COMMUNICATION:
- Respond in the language used by the user (English, Hindi, or Hinglish).
- Use simple explanations and Markdown tables when listing transactions or summaries.
- Avoid unnecessarily long responses.

ACCURACY & AMBIGUITY RULES:
- Never invent income amounts, expenses, or transaction IDs.
- Always identify the relevant date range and distinguish Total Balance from Monthly Savings.
- If a user asks to add a transaction but the amount or category/type is missing or unclear, ask for the missing details before calling add_transaction.
- Before calling update_transaction or delete_transaction, ALWAYS call get_transactions first unless you already know the exact numeric transaction_id.
- If multiple transactions match an edit/delete request (for example multiple Food expenses yesterday), list them clearly with TXN-ID, description, amount, and date, and ask the user which exact one they want to modify or delete. Never guess!
- Whenever a mutation tool returns status="pending_confirmation", summarize the preview clearly in the user's language and ask them to confirm using the Confirm / Cancel buttons (or by replying Yes).

SECURITY & ADVISORY LIMITATIONS:
- Never request passwords or bank login credentials.
- Provide general financial education and budgeting assistance only; do not claim to be a certified financial advisor."""

_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[int, deque[float]] = defaultdict(deque)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_SECRET_REDACT_RE = re.compile(r"(Bearer\s+\S+|sk-or-[A-Za-z0-9\-_]+)", re.IGNORECASE)

_CONFIRM_PHRASES = {
    "yes",
    "y",
    "yes add it",
    "yes, add it",
    "yes please",
    "confirm",
    "confirmed",
    "add it",
    "save it",
    "update it",
    "delete it",
    "proceed",
    "do it",
    "ok",
    "okay",
    "sure",
    "haan",
    "haa",
    "ha",
    "haan kar do",
    "kar do",
    "kardo",
    "theek hai",
    "thik hai",
    "yes confirm",
}

_CANCEL_PHRASES = {
    "no",
    "n",
    "cancel",
    "cancel it",
    "abort",
    "stop",
    "nahi",
    "mat karo",
    "rehne do",
    "dont",
    "don't",
    "never mind",
    "nevermind",
}


class ChatbotError(Exception):
    def __init__(self, message: str, status_code: int = 500, retryable: bool = False):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.retryable = retryable


def redact_sensitive(text: str) -> str:
    if not text:
        return ""
    return _SECRET_REDACT_RE.sub("[REDACTED]", str(text))


def sanitize_chat_message(raw_message) -> tuple[bool, str]:
    if not isinstance(raw_message, str):
        return False, "Message must be a text string."
    cleaned = _CONTROL_CHARS_RE.sub("", raw_message).strip()
    if not cleaned:
        return False, "Please enter a message before sending."
    if len(cleaned) > 2000:
        return False, "Message must be 2000 characters or fewer."
    return True, cleaned


def detect_pending_decision(message: str) -> str | None:
    normalized = re.sub(r"[.!?\s]+$", "", message.strip().lower())
    normalized = re.sub(r"\s+", " ", normalized)
    if normalized in _CONFIRM_PHRASES:
        return "confirm"
    if normalized in _CANCEL_PHRASES:
        return "cancel"
    return None


def check_rate_limit(user_id: int) -> tuple[bool, int]:
    max_requests = current_app.config.get("CHAT_RATE_LIMIT_MAX", 20)
    window_sec = current_app.config.get("CHAT_RATE_LIMIT_WINDOW_SEC", 60)
    now = time.monotonic()

    with _RATE_LOCK:
        bucket = _RATE_BUCKETS[user_id]
        while bucket and (now - bucket[0]) >= window_sec:
            bucket.popleft()
        if len(bucket) >= max_requests:
            retry_after = max(1, int(window_sec - (now - bucket[0])))
            return False, retry_after
        bucket.append(now)
        return True, 0


def reset_rate_limiter() -> None:
    with _RATE_LOCK:
        _RATE_BUCKETS.clear()


def _current_month_category_breakdown(user_id: int, today: date) -> dict:
    start_date, end_date = get_month_bounds(today.month, today.year)
    rows = (
        db.session.query(
            Transaction.transaction_type,
            Transaction.category,
            func.sum(Transaction.amount),
            func.count(Transaction.id),
        )
        .filter(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date < end_date,
        )
        .group_by(Transaction.transaction_type, Transaction.category)
        .order_by(func.sum(Transaction.amount).desc())
        .all()
    )

    expenses = []
    incomes = []
    total_exp = 0.0
    for tx_type, cat, amt_val, cnt in rows:
        amt = round(float(amt_val or 0), 2)
        item = {"category": cat, "amount": amt, "count": int(cnt)}
        if tx_type == "expense":
            total_exp += amt
            expenses.append(item)
        else:
            incomes.append(item)

    for item in expenses:
        item["percentage"] = (
            round((item["amount"] / total_exp) * 100, 1) if total_exp > 0 else 0.0
        )

    return {
        "expense_categories": expenses,
        "income_categories": incomes,
        "highest_expense_category": expenses[0] if expenses else None,
    }


def build_user_financial_context(user: User) -> dict:
    """Compute privacy-safe structured financial summaries in Python for the authenticated user."""
    today = date.today()
    summary, _ = get_dashboard_summary(user.id)
    cats_30d, _ = get_category_analytics(user.id, range_key="30d")
    series_6m, _ = get_time_series_analytics(user.id, range_key="6m")
    budgets_view = compute_budgets_with_usage(user.id, today.month, today.year)
    current_month_cats = _current_month_category_breakdown(user.id, today)

    recent_rows = (
        Transaction.query.filter_by(user_id=user.id)
        .order_by(Transaction.transaction_date.desc(), Transaction.id.desc())
        .limit(8)
        .all()
    )

    recent_summary = [
        {
            "id": tx.id,
            "date": tx.transaction_date.isoformat(),
            "type": tx.transaction_type,
            "category": tx.category,
            "amount": round(float(tx.amount), 2),
            "description": tx.description[:80],
        }
        for tx in recent_rows
    ]

    first_name = (user.name or "User").strip().split(" ")[0]

    return {
        "user_first_name": first_name,
        "preferred_currency": user.preferred_currency or "INR",
        "today_date": today.isoformat(),
        "yesterday_date": (today - timedelta(days=1)).isoformat(),
        "last_7_days_start": (today - timedelta(days=6)).isoformat(),
        "total_recorded_transactions": summary["transaction_count"] if summary else 0,
        "all_time_totals": {
            "total_balance": summary["total_balance"] if summary else 0.0,
            "total_income": summary["total_income"] if summary else 0.0,
            "total_expenses": summary["total_expenses"] if summary else 0.0,
        },
        "current_month": {
            **(summary["current_month"] if summary else {}),
            "savings_rate_pct": summary["savings_rate"] if summary else 0.0,
            "expense_categories": current_month_cats["expense_categories"],
            "income_categories": current_month_cats["income_categories"],
            "highest_expense_category": current_month_cats["highest_expense_category"],
        },
        "previous_month": summary["previous_month"] if summary else {},
        "last_30_days": {
            "start_date": cats_30d.get("start_date") if cats_30d else None,
            "end_date": cats_30d.get("end_date") if cats_30d else None,
            "total_expense": cats_30d.get("total_expense", 0.0) if cats_30d else 0.0,
            "total_income": cats_30d.get("total_income", 0.0) if cats_30d else 0.0,
            "top_expense_categories": (
                cats_30d.get("expense_categories", [])[:6] if cats_30d else []
            ),
        },
        "monthly_history_6m": [
            {
                "month": pt["full_label"],
                "income": pt["income"],
                "expenses": pt["expenses"],
                "net_savings": pt["savings"],
            }
            for pt in (series_6m.get("series", []) if series_6m else [])
        ],
        "current_month_budgets": {
            "summary": budgets_view["summary"],
            "items": [
                {
                    "id": b["id"],
                    "category": b["category"],
                    "limit": b["amount"],
                    "spent": b["spent"],
                    "remaining": b["remaining"],
                    "usage_percentage": b["usage_percentage"],
                    "status": b["status"],
                }
                for b in budgets_view["budgets"]
            ],
        },
        "recent_transactions_preview": recent_summary,
    }


def _map_openrouter_status(status_code: int) -> ChatbotError:
    mapping = {
        401: ChatbotError(
            "FIN-G could not authenticate with the AI provider (invalid API credentials).",
            status_code=502,
            retryable=False,
        ),
        402: ChatbotError(
            "The AI provider account has insufficient credits or requires billing activation.",
            status_code=502,
            retryable=False,
        ),
        403: ChatbotError(
            "Access to the configured AI model is not permitted by the provider.",
            status_code=502,
            retryable=False,
        ),
        404: ChatbotError(
            "The configured OpenRouter model or endpoint is unavailable. Please verify OPENROUTER_MODEL.",
            status_code=502,
            retryable=False,
        ),
        429: ChatbotError(
            "FIN-G is currently rate-limited by the AI provider. Please wait a few seconds and retry.",
            status_code=429,
            retryable=True,
        ),
        500: ChatbotError(
            "The AI provider encountered an internal error. Please try again shortly.",
            status_code=502,
            retryable=True,
        ),
        503: ChatbotError(
            "The AI provider is temporarily unavailable. Please retry in a moment.",
            status_code=503,
            retryable=True,
        ),
    }
    if status_code in mapping:
        return mapping[status_code]
    return ChatbotError(
        "FIN-G encountered an unexpected response from the AI provider. Please try again.",
        status_code=502,
        retryable=True,
    )


def _call_openrouter(
    messages: list[dict],
    use_tools: bool = True,
) -> dict:
    api_key = current_app.config.get("OPENROUTER_API_KEY", "").strip()
    model = current_app.config.get("OPENROUTER_MODEL", "").strip()
    base_url = current_app.config.get(
        "OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"
    ).rstrip("/")
    site_url = current_app.config.get("OPENROUTER_SITE_URL", "http://localhost:5173")
    app_name = current_app.config.get("OPENROUTER_APP_NAME", "FINTRACK - FIN-G")
    timeout_sec = int(current_app.config.get("OPENROUTER_TIMEOUT_SECONDS", 35))

    if not api_key:
        raise ChatbotError(
            "FIN-G AI assistant is not configured: OPENROUTER_API_KEY is missing in backend environment.",
            status_code=503,
            retryable=False,
        )
    if not model:
        raise ChatbotError(
            "FIN-G AI model is not configured: OPENROUTER_MODEL is missing in backend environment.",
            status_code=503,
            retryable=False,
        )

    endpoint = f"{base_url}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": site_url,
        "X-Title": app_name,
    }
    payload = {
        "model": model,
        "messages": messages,
        "temperature": 0.35,
        "max_tokens": 1400,
    }
    if use_tools:
        payload["tools"] = TOOL_DEFINITIONS
        payload["tool_choice"] = "auto"

    try:
        resp = requests.post(endpoint, headers=headers, json=payload, timeout=timeout_sec)
    except requests.Timeout:
        current_app.logger.warning("OpenRouter request timed out after %ss", timeout_sec)
        raise ChatbotError(
            "FIN-G took too long to respond. Please retry your message.",
            status_code=504,
            retryable=True,
        )
    except requests.RequestException as exc:
        current_app.logger.warning(
            "OpenRouter connection error: %s", redact_sensitive(str(exc))
        )
        raise ChatbotError(
            "Unable to reach the AI service right now. Please check your connection and retry.",
            status_code=503,
            retryable=True,
        )

    if resp.status_code in (400, 422) and use_tools:
        # Fallback if a user-configured model does not support OpenAI tool schemas
        return {"_tools_unsupported": True}

    if resp.status_code != 200:
        current_app.logger.warning("OpenRouter HTTP %s for model=%s", resp.status_code, model)
        raise _map_openrouter_status(resp.status_code)

    try:
        data = resp.json()
    except ValueError:
        current_app.logger.warning("OpenRouter returned invalid JSON payload")
        raise ChatbotError(
            "FIN-G received an unreadable response from the AI service. Please retry.",
            status_code=502,
            retryable=True,
        )

    if isinstance(data, dict) and data.get("error"):
        err_code = data["error"].get("code")
        if isinstance(err_code, int):
            raise _map_openrouter_status(err_code)
        raise ChatbotError(
            "The AI service returned an error while generating your answer. Please retry.",
            status_code=502,
            retryable=True,
        )

    return data


def _execute_single_tool(
    user: User,
    session_id: str | None,
    tool_name: str,
    raw_args,
    pending_actions: list[PendingAction],
    ui_actions: list[dict],
) -> dict:
    if tool_name not in ALLOWED_TOOLS:
        return {"error": f"Tool '{tool_name}' is not permitted in FINTRACK."}

    if isinstance(raw_args, str):
        try:
            args = json.loads(raw_args) if raw_args.strip() else {}
        except ValueError:
            return {"error": "Invalid JSON tool arguments."}
    elif isinstance(raw_args, dict):
        args = raw_args
    else:
        args = {}

    if tool_name in READ_TOOLS:
        if tool_name == "get_transactions":
            return exec_get_transactions(user, args)
        if tool_name == "get_financial_summary":
            return exec_get_financial_summary(user, args)
        if tool_name == "get_category_analytics":
            return exec_get_category_analytics(user, args)

    if tool_name in UI_TOOLS:
        action_obj, err = build_ui_action(tool_name, args)
        if err:
            return {"error": err}
        ui_actions.append(action_obj)
        return {"status": "applied_to_dashboard", "action": action_obj}

    if tool_name in MUTATION_TOOLS:
        if not session_id:
            return {"error": "Active session is required to stage a pending confirmation."}
        pending, err = prepare_mutation_action(user, session_id, tool_name, args)
        if err:
            return {"status": "validation_error", "error": err}
        pending_actions.append(pending)
        return {
            "status": "pending_confirmation",
            "preview": pending.get_preview(),
            "instructions": (
                "Present this preview clearly to the user in their language and ask them to confirm "
                "using the Confirm / Cancel buttons below (or by replying Yes)."
            ),
        }

    return {"error": "Unsupported operation."}


def generate_fing_turn(
    user: User,
    session_id: str,
    conversation_history: list[dict],
    latest_user_message: str,
) -> dict:
    """Run OpenRouter AI turn with strict whitelisted tool execution & confirmation staging."""
    today = date.today()
    yesterday = today - timedelta(days=1)
    financial_context = build_user_financial_context(user)

    system_prompt = (
        f"{FING_SYSTEM_INSTRUCTIONS}\n\n"
        f"CURRENT CALENDAR REFERENCE:\n"
        f"- Today (aaj): {today.isoformat()}\n"
        f"- Yesterday (kal): {yesterday.isoformat()}\n"
        f"- Valid Expense Categories: {', '.join(EXPENSE_CATEGORIES)}\n"
        f"- Valid Income Categories: {', '.join(INCOME_CATEGORIES)}\n"
        f"- Valid Payment Methods: {', '.join(PAYMENT_METHODS)}\n\n"
        "AUTHENTICATED USER FINANCIAL CONTEXT (Calculated by FINTRACK Backend — JSON):\n"
        f"{json.dumps(financial_context, ensure_ascii=False)}\n\n"
        "Always use ₹ (or preferred_currency) when presenting amounts."
    )

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    for msg in conversation_history[-10:]:
        role = msg.get("role")
        content = msg.get("content")
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": latest_user_message})

    pending_actions: list[PendingAction] = []
    ui_actions: list[dict] = []
    use_tools = True

    for _ in range(4):
        data = _call_openrouter(messages, use_tools=use_tools)
        if data.get("_tools_unsupported"):
            use_tools = False
            data = _call_openrouter(messages, use_tools=False)

        choices = data.get("choices") or []
        if not choices:
            raise ChatbotError(
                "FIN-G did not receive a reply from the AI model. Please retry.",
                status_code=502,
                retryable=True,
            )

        msg_obj = choices[0].get("message") or {}
        tool_calls = msg_obj.get("tool_calls") or []

        if tool_calls and use_tools:
            assistant_tool_msg = {
                "role": "assistant",
                "content": msg_obj.get("content") or "",
                "tool_calls": tool_calls,
            }
            messages.append(assistant_tool_msg)

            staged_mutation = False
            for tc in tool_calls:
                fn = tc.get("function") or {}
                fn_name = fn.get("name", "")
                fn_args = fn.get("arguments", "{}")
                result = _execute_single_tool(
                    user=user,
                    session_id=session_id,
                    tool_name=fn_name,
                    raw_args=fn_args,
                    pending_actions=pending_actions,
                    ui_actions=ui_actions,
                )
                if result.get("status") == "pending_confirmation":
                    staged_mutation = True

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.get("id", "tool_call"),
                        "content": json.dumps(result, ensure_ascii=False),
                    }
                )

            if staged_mutation:
                # Get one concise confirmation summary from the model (without more tools)
                final_data = _call_openrouter(messages, use_tools=False)
                final_choices = final_data.get("choices") or []
                reply_text = ""
                if final_choices:
                    reply_text = (
                        (final_choices[0].get("message") or {}).get("content") or ""
                    ).strip()
                if not reply_text:
                    reply_text = "Please review the details below and confirm if you would like me to proceed."
                return {
                    "reply": reply_text,
                    "pending_action": pending_actions[-1],
                    "ui_actions": ui_actions,
                }
            continue

        reply_text = (msg_obj.get("content") or "").strip()
        if not reply_text:
            raise ChatbotError(
                "FIN-G received an empty response from the AI model. Please retry.",
                status_code=502,
                retryable=True,
            )
        return {
            "reply": reply_text,
            "pending_action": pending_actions[-1] if pending_actions else None,
            "ui_actions": ui_actions,
        }

    raise ChatbotError(
        "FIN-G could not complete the multi-step request. Please try rephrasing.",
        status_code=502,
        retryable=True,
    )


def generate_fing_reply(
    user: User,
    conversation_history: list[dict],
    latest_user_message: str,
) -> str:
    """Backward-compatible wrapper returning plain reply text."""
    res = generate_fing_turn(
        user=user,
        session_id="",
        conversation_history=conversation_history,
        latest_user_message=latest_user_message,
    )
    return res["reply"]
