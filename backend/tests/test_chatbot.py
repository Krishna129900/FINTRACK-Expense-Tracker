from datetime import date
from unittest.mock import MagicMock, patch
import pytest
import requests
from app import create_app
from app.extensions import db
from app.models.user import User
from app.services.chatbot_service import (
    build_user_financial_context,
    redact_sensitive,
    reset_rate_limiter,
)
from config import TestConfig


class ChatbotTestConfig(TestConfig):
    OPENROUTER_API_KEY = "test-placeholder-key"
    OPENROUTER_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free"
    OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
    CHAT_RATE_LIMIT_MAX = 5
    CHAT_RATE_LIMIT_WINDOW_SEC = 60


@pytest.fixture()
def client():
    reset_rate_limiter()
    app = create_app(ChatbotTestConfig)
    with app.test_client() as test_client:
        with app.app_context():
            db.create_all()
        yield test_client, app
        with app.app_context():
            db.session.remove()
            db.drop_all()
    reset_rate_limiter()


def _register(client, name="Ananya Rao", email="ananya@example.com"):
    res = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": "Password123"},
    )
    return res.get_json()["token"]


def _headers(token):
    return {"Authorization": f"Bearer {token}"}


def test_chatbot_requires_auth_and_validates_input(client):
    tc, _ = client
    assert tc.post("/api/fin-g/chat", json={"message": "hi"}).status_code == 401
    assert tc.get("/api/fin-g/sessions").status_code == 401

    token = _register(tc)
    empty = tc.post("/api/fin-g/chat", headers=_headers(token), json={"message": "   "})
    assert empty.status_code == 400

    too_long = tc.post(
        "/api/fin-g/chat",
        headers=_headers(token),
        json={"message": "a" * 2005},
    )
    assert too_long.status_code == 400


def test_missing_openrouter_key_returns_503_not_dummy(client):
    tc, app = client
    token = _register(tc)
    app.config["OPENROUTER_API_KEY"] = ""
    res = tc.post(
        "/api/fin-g/chat",
        headers=_headers(token),
        json={"message": "How much did I spend?"},
    )
    assert res.status_code == 503
    assert "OPENROUTER_API_KEY" in res.get_json()["error"]


def test_financial_context_uses_real_db_and_hides_pii(client):
    tc, app = client
    token_a = _register(tc, "Ananya Rao", "ananya@example.com")
    token_b = _register(tc, "Kabir Sen", "kabir@example.com")
    today = date.today().isoformat()

    tc.post(
        "/api/transactions",
        headers=_headers(token_a),
        json={
            "transaction_type": "income",
            "amount": 40000,
            "category": "Salary",
            "description": "Monthly Salary",
            "payment_method": "Bank Transfer",
            "transaction_date": today,
        },
    )
    tc.post(
        "/api/transactions",
        headers=_headers(token_a),
        json={
            "transaction_type": "expense",
            "amount": 3200,
            "category": "Food",
            "description": "Dining",
            "payment_method": "UPI",
            "transaction_date": today,
        },
    )
    # User B transaction that must NEVER appear in User A's context
    tc.post(
        "/api/transactions",
        headers=_headers(token_b),
        json={
            "transaction_type": "expense",
            "amount": 99999,
            "category": "Travel",
            "description": "User B Private Trip",
            "payment_method": "Credit Card",
            "transaction_date": today,
        },
    )

    with app.app_context():
        user_a = User.query.filter_by(email="ananya@example.com").first()
        ctx = build_user_financial_context(user_a)
        serialized = str(ctx)
        assert ctx["all_time_totals"]["total_income"] == 40000.0
        assert ctx["all_time_totals"]["total_expenses"] == 3200.0
        assert ctx["all_time_totals"]["total_balance"] == 36800.0
        assert ctx["current_month"]["highest_expense_category"]["category"] == "Food"
        assert "ananya@example.com" not in serialized
        assert "User B Private Trip" not in serialized
        assert "99999" not in serialized


def test_chat_session_regenerate_clear_and_user_isolation(client):
    tc, _ = client
    token_a = _register(tc, "User A", "a@example.com")
    token_b = _register(tc, "User B", "b@example.com")

    mock_resp_1 = MagicMock()
    mock_resp_1.status_code = 200
    mock_resp_1.json.return_value = {
        "choices": [{"message": {"content": "Your balance is **₹0**."}}]
    }

    mock_resp_2 = MagicMock()
    mock_resp_2.status_code = 200
    mock_resp_2.json.return_value = {
        "choices": [{"message": {"content": "Regenerated financial summary."}}]
    }

    with patch("app.services.chatbot_service.requests.post", side_effect=[mock_resp_1, mock_resp_2]) as mock_post:
        chat_res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_a),
            json={"message": "Analyze my expenses"},
        )
        assert chat_res.status_code == 200
        body = chat_res.get_json()
        assert body["success"] is True
        assert body["assistant"] == "FIN-G"
        session_id = body["conversation_id"]
        assert "₹0" in body["reply"]

        # Verify Authorization Bearer header sent to OpenRouter
        call_kwargs = mock_post.call_args.kwargs
        assert call_kwargs["headers"]["Authorization"] == "Bearer test-placeholder-key"

        # User B cannot read, chat in, or delete User A's session
        assert tc.get(f"/api/fin-g/sessions/{session_id}", headers=_headers(token_b)).status_code == 404
        assert tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_b),
            json={"message": "Steal", "conversation_id": session_id},
        ).status_code == 404
        assert tc.delete(f"/api/fin-g/sessions/{session_id}", headers=_headers(token_b)).status_code == 404

        # Regenerate for User A replaces assistant response cleanly
        regen_res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_a),
            json={"conversation_id": session_id, "regenerate": True},
        )
        assert regen_res.status_code == 200
        assert regen_res.get_json()["reply"] == "Regenerated financial summary."

        sess_detail = tc.get(
            f"/api/fin-g/sessions/{session_id}", headers=_headers(token_a)
        ).get_json()
        assert len(sess_detail["messages"]) == 2

        # Clear conversation
        del_res = tc.delete(
            f"/api/fin-g/sessions/{session_id}", headers=_headers(token_a)
        )
        assert del_res.status_code == 200
        assert tc.get("/api/fin-g/sessions", headers=_headers(token_a)).get_json()["sessions"] == []


@pytest.mark.parametrize(
    ("upstream_status", "expected_status"),
    [(401, 502), (402, 502), (403, 502), (404, 502), (429, 429), (500, 502), (503, 503)],
)
def test_openrouter_error_status_mapping(client, upstream_status, expected_status):
    tc, _ = client
    token = _register(tc)

    err_resp = MagicMock()
    err_resp.status_code = upstream_status

    with patch("app.services.chatbot_service.requests.post", return_value=err_resp):
        res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token),
            json={"message": "Help me budget"},
        )
        assert res.status_code == expected_status
        err_text = res.get_json()["error"]
        assert "test-placeholder-key" not in err_text


def test_openrouter_timeout_and_rate_limit_and_redaction(client):
    tc, _ = client
    token = _register(tc)

    with patch("app.services.chatbot_service.requests.post", side_effect=requests.Timeout("timed out")):
        t_res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token),
            json={"message": "Summary please"},
        )
        assert t_res.status_code == 504

    # Trigger rate limit (>5 within 60s)
    ok_resp = MagicMock()
    ok_resp.status_code = 200
    ok_resp.json.return_value = {"choices": [{"message": {"content": "OK"}}]}
    with patch("app.services.chatbot_service.requests.post", return_value=ok_resp):
        for _ in range(4):
            assert tc.post("/api/fin-g/chat", headers=_headers(token), json={"message": "hi"}).status_code == 200
        limited = tc.post("/api/fin-g/chat", headers=_headers(token), json={"message": "hi"})
        assert limited.status_code == 429

    assert "sk-or-" not in redact_sensitive("Error with Bearer sk-or-v1-secret12345")
