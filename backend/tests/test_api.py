from datetime import date, timedelta
import pytest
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


def _register_user(client, name="Aarav Sharma", email="aarav@example.com", password="Password123"):
    return client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": password},
    )


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_auth_lifecycle_and_validation(client):
    # Invalid password rejected
    bad_pwd = client.post(
        "/api/auth/register",
        json={"name": "Test User", "email": "test@example.com", "password": "weak"},
    )
    assert bad_pwd.status_code == 400

    # Successful registration
    res = _register_user(client)
    assert res.status_code == 201
    data = res.get_json()
    assert data["user"]["email"] == "aarav@example.com"
    assert "password_hash" not in data["user"]
    token = data["token"]

    # Duplicate email prevented
    dup = _register_user(client)
    assert dup.status_code == 409

    # /me works with valid token
    me_res = client.get("/api/auth/me", headers=_auth_header(token))
    assert me_res.status_code == 200
    assert me_res.get_json()["user"]["name"] == "Aarav Sharma"

    # Logout revokes token
    logout_res = client.post("/api/auth/logout", headers=_auth_header(token))
    assert logout_res.status_code == 200

    # Accessing protected route with revoked token fails
    me_after = client.get("/api/auth/me", headers=_auth_header(token))
    assert me_after.status_code == 401

    # Login with wrong password fails
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "aarav@example.com", "password": "WrongPassword1"},
    )
    assert bad_login.status_code == 401

    # Login with correct password succeeds
    login_res = client.post(
        "/api/auth/login",
        json={"email": "aarav@example.com", "password": "Password123"},
    )
    assert login_res.status_code == 200
    assert login_res.get_json()["token"]


def test_transactions_crud_filtering_and_user_isolation(client):
    token_a = _register_user(client, "User A", "a@example.com", "Password123").get_json()["token"]
    token_b = _register_user(client, "User B", "b@example.com", "Password123").get_json()["token"]

    today = date.today().isoformat()
    yesterday = (date.today() - timedelta(days=1)).isoformat()

    # User A creates income & expense
    inc_res = client.post(
        "/api/transactions",
        headers=_auth_header(token_a),
        json={
            "transaction_type": "income",
            "amount": 50000,
            "category": "Salary",
            "description": "Monthly Stipend",
            "payment_method": "Bank Transfer",
            "transaction_date": yesterday,
        },
    )
    assert inc_res.status_code == 201
    inc_id = inc_res.get_json()["transaction"]["id"]

    exp_res = client.post(
        "/api/transactions",
        headers=_auth_header(token_a),
        json={
            "transaction_type": "expense",
            "amount": 1250.5,
            "category": "Food",
            "description": "Groceries & Lunch",
            "payment_method": "UPI",
            "transaction_date": today,
        },
    )
    assert exp_res.status_code == 201
    exp_id = exp_res.get_json()["transaction"]["id"]

    # Invalid category for type fails
    bad_cat = client.post(
        "/api/transactions",
        headers=_auth_header(token_a),
        json={
            "transaction_type": "income",
            "amount": 500,
            "category": "Food",
            "description": "Invalid",
            "payment_method": "UPI",
            "transaction_date": today,
        },
    )
    assert bad_cat.status_code == 400

    # User B cannot see, update, or delete User A's transactions
    list_b = client.get("/api/transactions", headers=_auth_header(token_b)).get_json()
    assert list_b["pagination"]["total"] == 0

    edit_b = client.put(
        f"/api/transactions/{exp_id}",
        headers=_auth_header(token_b),
        json={
            "transaction_type": "expense",
            "amount": 100,
            "category": "Food",
            "description": "Hack",
            "payment_method": "UPI",
            "transaction_date": today,
        },
    )
    assert edit_b.status_code == 404

    del_b = client.delete(f"/api/transactions/{inc_id}", headers=_auth_header(token_b))
    assert del_b.status_code == 404

    # Search and filter for User A
    search_a = client.get(
        "/api/transactions?search=Groceries&type=expense",
        headers=_auth_header(token_a),
    ).get_json()
    assert search_a["pagination"]["total"] == 1
    assert search_a["transactions"][0]["amount"] == 1250.5

    # Update transaction
    upd_a = client.put(
        f"/api/transactions/{exp_id}",
        headers=_auth_header(token_a),
        json={
            "transaction_type": "expense",
            "amount": 2000,
            "category": "Food",
            "description": "Updated Groceries",
            "payment_method": "UPI",
            "transaction_date": today,
        },
    )
    assert upd_a.status_code == 200

    # Dashboard summary reflects actual calculations
    summary = client.get("/api/analytics/summary", headers=_auth_header(token_a)).get_json()
    assert summary["total_income"] == 50000.0
    assert summary["total_expenses"] == 2000.0
    assert summary["total_balance"] == 48000.0

    # Delete transaction
    del_a = client.delete(f"/api/transactions/{exp_id}", headers=_auth_header(token_a))
    assert del_a.status_code == 200
    summary_after = client.get("/api/analytics/summary", headers=_auth_header(token_a)).get_json()
    assert summary_after["total_balance"] == 50000.0


def test_budgets_and_threshold_notifications(client):
    token = _register_user(client).get_json()["token"]
    today = date.today()

    # Create Food budget of ₹1,000
    b_res = client.post(
        "/api/budgets",
        headers=_auth_header(token),
        json={"category": "Food", "amount": 1000, "month": today.month, "year": today.year},
    )
    assert b_res.status_code == 201
    budget_id = b_res.get_json()["budget"]["id"]

    # Spend ₹800 -> crosses 75%
    t1 = client.post(
        "/api/transactions",
        headers=_auth_header(token),
        json={
            "transaction_type": "expense",
            "amount": 800,
            "category": "Food",
            "description": "Dinner",
            "payment_method": "UPI",
            "transaction_date": today.isoformat(),
        },
    ).get_json()
    assert any(a["usage_percentage"] == 80.0 for a in t1["alerts"])

    # Spend ₹150 -> crosses 90%
    t2 = client.post(
        "/api/transactions",
        headers=_auth_header(token),
        json={
            "transaction_type": "expense",
            "amount": 150,
            "category": "Food",
            "description": "Coffee",
            "payment_method": "UPI",
            "transaction_date": today.isoformat(),
        },
    ).get_json()
    assert any(a["usage_percentage"] == 95.0 for a in t2["alerts"])

    # Spend ₹100 -> exceeds 100%
    t3 = client.post(
        "/api/transactions",
        headers=_auth_header(token),
        json={
            "transaction_type": "expense",
            "amount": 100,
            "category": "Food",
            "description": "Snacks",
            "payment_method": "Cash",
            "transaction_date": today.isoformat(),
        },
    ).get_json()
    assert any(a["type"] == "danger" and a["usage_percentage"] == 105.0 for a in t3["alerts"])

    # Check budget usage summary
    b_list = client.get(
        f"/api/budgets?month={today.month}&year={today.year}",
        headers=_auth_header(token),
    ).get_json()
    assert b_list["summary"]["total_budget"] == 1000.0
    assert b_list["summary"]["total_spent"] == 1050.0
    assert b_list["summary"]["remaining_budget"] == -50.0
    assert b_list["budgets"][0]["status"] == "exceeded"

    # Update budget to ₹2,000
    upd = client.put(
        f"/api/budgets/{budget_id}",
        headers=_auth_header(token),
        json={"category": "Food", "amount": 2000, "month": today.month, "year": today.year},
    )
    assert upd.status_code == 200
    assert upd.get_json()["budget"]["remaining"] == 950.0

    # Delete budget
    del_b = client.delete(f"/api/budgets/{budget_id}", headers=_auth_header(token))
    assert del_b.status_code == 200


def test_analytics_reports_csv_and_profile(client):
    token = _register_user(client).get_json()["token"]
    today = date.today().isoformat()

    client.post(
        "/api/transactions",
        headers=_auth_header(token),
        json={
            "transaction_type": "income",
            "amount": 15000,
            "category": "Scholarship",
            "description": "Semester Grant",
            "payment_method": "Bank Transfer",
            "transaction_date": today,
        },
    )
    client.post(
        "/api/transactions",
        headers=_auth_header(token),
        json={
            "transaction_type": "expense",
            "amount": 2500,
            "category": "Education",
            "description": "=SUM(A1:A2) TextBooks",
            "payment_method": "Debit Card",
            "transaction_date": today,
        },
    )

    # Analytics endpoints
    cats = client.get("/api/analytics/categories?range=30d", headers=_auth_header(token)).get_json()
    assert cats["total_expense"] == 2500.0
    assert cats["expense_categories"][0]["category"] == "Education"

    series = client.get("/api/analytics/monthly?range=7d", headers=_auth_header(token)).get_json()
    assert series["granularity"] == "day"
    assert len(series["series"]) == 7

    # Reports summary
    rep = client.get("/api/reports/summary?period=monthly", headers=_auth_header(token)).get_json()
    assert rep["total_income"] == 15000.0
    assert rep["total_expenses"] == 2500.0
    assert rep["net_savings"] == 12500.0
    assert rep["most_expensive_category"]["category"] == "Education"

    # CSV export & formula injection prevention
    csv_res = client.get("/api/reports/export?period=monthly", headers=_auth_header(token))
    assert csv_res.status_code == 200
    csv_text = csv_res.data.decode("utf-8")
    assert "'=SUM(A1:A2) TextBooks" in csv_text

    # Notifications & mark as read
    notifs = client.get("/api/notifications", headers=_auth_header(token)).get_json()
    assert notifs["unread_count"] > 0
    first_id = notifs["notifications"][0]["id"]
    mark_res = client.put(f"/api/notifications/{first_id}/read", headers=_auth_header(token))
    assert mark_res.status_code == 200
    assert mark_res.get_json()["notification"]["is_read"] is True

    # Profile update & change password
    prof_res = client.put(
        "/api/profile",
        headers=_auth_header(token),
        json={"name": "Aarav Verma", "preferred_theme": "light", "preferred_currency": "INR"},
    )
    assert prof_res.status_code == 200
    assert prof_res.get_json()["user"]["name"] == "Aarav Verma"

    pwd_res = client.post(
        "/api/profile/change-password",
        headers=_auth_header(token),
        json={"current_password": "Password123", "new_password": "NewPassword456"},
    )
    assert pwd_res.status_code == 200
    new_token = pwd_res.get_json()["token"]
    # Old token invalidated after password change
    assert client.get("/api/auth/me", headers=_auth_header(token)).status_code == 401
    # New token works
    assert client.get("/api/auth/me", headers=_auth_header(new_token)).status_code == 200


def test_google_auth_config_and_token_verification(client, monkeypatch):
    # Unconfigured by default -> explicit 503 without faking auth
    cfg_off = client.get("/api/auth/google/config")
    assert cfg_off.status_code == 200
    assert cfg_off.get_json()["configured"] is False

    res_off = client.post("/api/auth/google", json={"credential": "dummy"})
    assert res_off.status_code == 503

    # Configure client ID via app config and mock Google tokeninfo verification
    client.application.config["GOOGLE_CLIENT_ID"] = "test-google-client-id.apps.googleusercontent.com"
    cfg_on = client.get("/api/auth/google/config")
    assert cfg_on.status_code == 200
    assert cfg_on.get_json()["configured"] is True
    assert cfg_on.get_json()["client_id"] == "test-google-client-id.apps.googleusercontent.com"

    class FakeResp:
        status_code = 200
        content = b"{}"

        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    monkeypatch.setattr(
        "app.routes.auth.requests.get",
        lambda url, params=None, timeout=8: FakeResp(
            {
                "aud": "test-google-client-id.apps.googleusercontent.com",
                "iss": "https://accounts.google.com",
                "email_verified": "true",
                "email": "priya.google@example.com",
                "name": "Priya Nair",
            }
        ),
    )

    res_ok = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert res_ok.status_code == 201
    data_ok = res_ok.get_json()
    assert data_ok["user"]["email"] == "priya.google@example.com"
    assert data_ok["token"]

    # Subsequent sign-in logs in existing user
    res_again = client.post("/api/auth/google", json={"credential": "valid-google-id-token"})
    assert res_again.status_code == 200
    assert res_again.get_json()["user"]["id"] == data_ok["user"]["id"]

    # Wrong audience rejected
    monkeypatch.setattr(
        "app.routes.auth.requests.get",
        lambda url, params=None, timeout=8: FakeResp(
            {
                "aud": "wrong-client-id.apps.googleusercontent.com",
                "iss": "https://accounts.google.com",
                "email_verified": "true",
                "email": "priya.google@example.com",
            }
        ),
    )
    res_bad_aud = client.post("/api/auth/google", json={"credential": "wrong-aud-token"})
    assert res_bad_aud.status_code == 401
