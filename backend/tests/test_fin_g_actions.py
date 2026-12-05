from datetime import date, timedelta
from unittest.mock import MagicMock, patch
import pytest
from app import create_app
from app.extensions import db
from app.models.budget import Budget
from app.models.transaction import Transaction
from app.services.chatbot_service import reset_rate_limiter
from config import TestConfig


class ActionTestConfig(TestConfig):
    OPENROUTER_API_KEY = "test-placeholder-key"
    OPENROUTER_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free"
    OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
    CHAT_RATE_LIMIT_MAX = 30
    CHAT_RATE_LIMIT_WINDOW_SEC = 60


@pytest.fixture()
def client():
    reset_rate_limiter()
    app = create_app(ActionTestConfig)
    with app.test_client() as test_client:
        with app.app_context():
            db.create_all()
        yield test_client, app
        with app.app_context():
            db.session.remove()
            db.drop_all()
    reset_rate_limiter()


def _register(client, name="Riya Patel", email="riya@example.com"):
    res = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": "Password123"},
    )
    return res.get_json()["token"]


def _headers(token):
    return {"Authorization": f"Bearer {token}"}


def _mock_tool_call(name, args_json, call_id="call_1"):
    resp = MagicMock()
    resp.status_code = 200
    resp.json.return_value = {
        "choices": [
            {
                "message": {
                    "content": None,
                    "tool_calls": [
                        {
                            "id": call_id,
                            "type": "function",
                            "function": {"name": name, "arguments": args_json},
                        }
                    ],
                }
            }
        ]
    }
    return resp


def _mock_text_reply(content):
    resp = MagicMock()
    resp.status_code = 200
    resp.json.return_value = {"choices": [{"message": {"content": content}}]}
    return resp


def test_add_transaction_requires_confirmation_and_updates_db_on_confirm(client):
    tc, app = client
    token_a = _register(tc, "Riya Patel", "riya@example.com")
    token_b = _register(tc, "Dev Shah", "dev@example.com")
    today = date.today().isoformat()

    # Stage an expense via AI tool call (using Hinglish category alias "khana" -> "Food")
    tool_resp = _mock_tool_call(
        "add_transaction",
        f'{{"transaction_type": "expense", "amount": 250, "category": "khana", "transaction_date": "{today}"}}',
    )
    preview_reply = _mock_text_reply(
        "I've understood your request. Confirm adding ₹250 Food expense for today?"
    )

    with patch(
        "app.services.chatbot_service.requests.post",
        side_effect=[tool_resp, preview_reply],
    ):
        res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_a),
            json={"message": "FIN-G, aaj ka 250 khana add kar do."},
        )

    assert res.status_code == 200
    body = res.get_json()
    pending = body["pending_action"]
    assert pending is not None
    assert pending["status"] == "pending"
    assert pending["action_name"] == "add_transaction"
    assert any(f["value"] == "Food" for f in pending["preview"]["fields"])

    # Database MUST NOT be modified before confirmation!
    with app.app_context():
        assert Transaction.query.count() == 0

    # User B cannot confirm User A's pending action
    cross_confirm = tc.post(
        f"/api/fin-g/actions/{pending['action_id']}/confirm",
        headers=_headers(token_b),
    )
    assert cross_confirm.status_code == 404

    # User A confirms via button endpoint
    confirm_res = tc.post(
        f"/api/fin-g/actions/{pending['action_id']}/confirm",
        headers=_headers(token_a),
    )
    assert confirm_res.status_code == 200
    confirm_json = confirm_res.get_json()
    assert confirm_json["refresh_dashboard"] is True
    assert "₹250" in confirm_json["reply"]

    # Second confirm must return 409 conflict (idempotent)
    dup_confirm = tc.post(
        f"/api/fin-g/actions/{pending['action_id']}/confirm",
        headers=_headers(token_a),
    )
    assert dup_confirm.status_code == 409

    # Transaction is now in SQLite
    txs = tc.get("/api/transactions", headers=_headers(token_a)).get_json()
    assert txs["pagination"]["total"] == 1
    assert txs["transactions"][0]["amount"] == 250.0
    assert txs["transactions"][0]["category"] == "Food"


def test_text_confirmation_and_cancellation(client):
    tc, app = client
    token = _register(tc)
    today = date.today().isoformat()

    # 1) Add income staged, then confirmed via text "Yes, add it."
    t1 = _mock_tool_call(
        "add_transaction",
        f'{{"transaction_type": "income", "amount": 10000, "category": "Salary", "transaction_date": "{today}"}}',
    )
    r1 = _mock_text_reply("Confirm adding ₹10,000 Salary income?")
    with patch("app.services.chatbot_service.requests.post", side_effect=[t1, r1]):
        chat1 = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token),
            json={"message": "Add 10000 salary income"},
        ).get_json()

    cid = chat1["conversation_id"]
    yes_res = tc.post(
        "/api/fin-g/chat",
        headers=_headers(token),
        json={"message": "Yes, add it.", "conversation_id": cid},
    )
    assert yes_res.status_code == 200
    assert yes_res.get_json()["refresh_dashboard"] is True

    with app.app_context():
        assert Transaction.query.count() == 1

    # 2) Stage deletion, then cancel via text "Cancel"
    tx_id = tc.get("/api/transactions", headers=_headers(token)).get_json()["transactions"][0]["id"]
    t2 = _mock_tool_call("delete_transaction", f'{{"transaction_id": {tx_id}}}')
    r2 = _mock_text_reply("Confirm deleting this transaction?")
    with patch("app.services.chatbot_service.requests.post", side_effect=[t2, r2]):
        tc.post(
            "/api/fin-g/chat",
            headers=_headers(token),
            json={"message": "Delete my last transaction", "conversation_id": cid},
        )

    cancel_res = tc.post(
        "/api/fin-g/chat",
        headers=_headers(token),
        json={"message": "Cancel", "conversation_id": cid},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.get_json()["refresh_dashboard"] is False
    with app.app_context():
        assert Transaction.query.count() == 1


def test_edit_delete_budgets_and_read_tools_and_ui_filters(client):
    tc, app = client
    token_a = _register(tc, "User A", "a@example.com")
    token_b = _register(tc, "User B", "b@example.com")
    today = date.today().isoformat()

    # Create a real expense for User A and one for User B
    tx_a = tc.post(
        "/api/transactions",
        headers=_headers(token_a),
        json={
            "transaction_type": "expense",
            "amount": 500,
            "category": "Shopping",
            "description": "Shoes",
            "payment_method": "UPI",
            "transaction_date": today,
        },
    ).get_json()["transaction"]

    tx_b = tc.post(
        "/api/transactions",
        headers=_headers(token_b),
        json={
            "transaction_type": "expense",
            "amount": 900,
            "category": "Shopping",
            "description": "User B Shoes",
            "payment_method": "UPI",
            "transaction_date": today,
        },
    ).get_json()["transaction"]

    # User A triggers get_transactions -> update_transaction -> confirmation
    read_call = _mock_tool_call("get_transactions", '{"category": "Shopping", "limit": 5}', "c1")
    upd_call = _mock_tool_call(
        "update_transaction", f'{{"transaction_id": {tx_a["id"]}, "amount": 800}}', "c2"
    )
    upd_reply = _mock_text_reply("Confirm updating Shoes from ₹500 to ₹800?")

    with patch(
        "app.services.chatbot_service.requests.post",
        side_effect=[read_call, upd_call, upd_reply],
    ):
        res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_a),
            json={"message": "Update my shopping expense to 800"},
        )
    action_id = res.get_json()["pending_action"]["action_id"]
    tc.post(f"/api/fin-g/actions/{action_id}/confirm", headers=_headers(token_a))

    updated_tx = tc.get("/api/transactions", headers=_headers(token_a)).get_json()["transactions"][0]
    assert updated_tx["amount"] == 800.0

    # User A cannot target User B's transaction ID
    bad_upd = _mock_tool_call(
        "update_transaction", f'{{"transaction_id": {tx_b["id"]}, "amount": 100}}', "c3"
    )
    bad_reply = _mock_text_reply("That transaction was not found.")
    with patch("app.services.chatbot_service.requests.post", side_effect=[bad_upd, bad_reply]):
        bad_res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_a),
            json={"message": f"Update TXN-{tx_b['id']} to 100"},
        )
    assert bad_res.get_json()["pending_action"] is None

    # Set budget via FIN-G + confirm + delete budget
    bud_call = _mock_tool_call("set_budget", '{"category": "monthly", "amount": 5000}', "c4")
    bud_reply = _mock_text_reply("Confirm setting Overall Monthly budget to ₹5,000?")
    with patch("app.services.chatbot_service.requests.post", side_effect=[bud_call, bud_reply]):
        b_res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_a),
            json={"message": "Set my monthly budget to 5000"},
        )
    b_act_id = b_res.get_json()["pending_action"]["action_id"]
    tc.post(f"/api/fin-g/actions/{b_act_id}/confirm", headers=_headers(token_a))
    with app.app_context():
        assert Budget.query.filter_by(category="Overall Monthly").count() == 1

    # UI Filter tool executes without confirmation
    ui_call = _mock_tool_call(
        "update_dashboard_filter",
        '{"target_view": "transactions", "transaction_type": "expense", "category": "Food"}',
        "c5",
    )
    ui_reply = _mock_text_reply("Displaying Food expenses on your Transactions dashboard.")
    with patch("app.services.chatbot_service.requests.post", side_effect=[ui_call, ui_reply]):
        u_res = tc.post(
            "/api/fin-g/chat",
            headers=_headers(token_a),
            json={"message": "Display food expenses only"},
        ).get_json()
    assert u_res["pending_action"] is None
    assert u_res["ui_actions"][0]["payload"]["target_view"] == "transactions"
    assert u_res["ui_actions"][0]["payload"]["category"] == "Food"
