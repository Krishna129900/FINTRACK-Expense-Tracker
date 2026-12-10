import secrets
import requests
from flask import Blueprint, current_app, g, jsonify, make_response, request
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models.user import User
from app.services.auth_service import (
    clear_auth_cookie,
    extract_token_from_request,
    generate_auth_token,
    login_required,
    revoke_token,
    set_auth_cookie,
    verify_auth_token,
)
from app.services.notification_service import create_notification
from app.utils.validators import validate_email, validate_password

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@auth_bp.route("/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email_raw = data.get("email")
    password = data.get("password")

    if len(name) < 2 or len(name) > 120:
        return (
            jsonify({"error": "Full name must be between 2 and 120 characters."}),
            400,
        )

    ok_email, email_or_err = validate_email(email_raw)
    if not ok_email:
        return jsonify({"error": email_or_err}), 400

    ok_pwd, pwd_err = validate_password(password)
    if not ok_pwd:
        return jsonify({"error": pwd_err}), 400

    existing = User.query.filter_by(email=email_or_err).first()
    if existing is not None:
        return (
            jsonify({"error": "An account with this email already exists."}),
            409,
        )

    user = User(name=name, email=email_or_err)
    user.set_password(password)

    try:
        db.session.add(user)
        db.session.flush()
        create_notification(
            user_id=user.id,
            title="Welcome to FINTRACK!",
            message="Your personal finance workspace is ready. Start by logging income, expenses, or setting a monthly budget.",
            notification_type="success",
            commit=False,
        )
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "An account with this email already exists."}), 409

    token, _ = generate_auth_token(user)
    response = make_response(
        jsonify(
            {
                "message": "Account created successfully.",
                "user": user.to_dict(),
                "token": token,
            }
        ),
        201,
    )
    set_auth_cookie(response, token)
    return response


@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    ok_email, email_or_err = validate_email(data.get("email"))
    password = data.get("password") or ""

    if not ok_email or not password:
        return jsonify({"error": "Valid email and password are required."}), 400

    user = User.query.filter_by(email=email_or_err).first()
    if user is None or not user.check_password(password):
        return jsonify({"error": "Invalid email or password."}), 401

    token, _ = generate_auth_token(user)
    response = make_response(
        jsonify(
            {
                "message": "Logged in successfully.",
                "user": user.to_dict(),
                "token": token,
            }
        ),
        200,
    )
    set_auth_cookie(response, token)
    return response


@auth_bp.route("/logout", methods=["POST"])
def logout():
    token = extract_token_from_request()
    if token:
        _, payload = verify_auth_token(token)
        if payload and payload.get("jti"):
            revoke_token(payload["jti"])

    response = make_response(jsonify({"message": "Logged out successfully."}), 200)
    clear_auth_cookie(response)
    return response


@auth_bp.route("/me", methods=["GET"])
@login_required
def me():
    return jsonify({"user": g.current_user.to_dict()}), 200


@auth_bp.route("/google/config", methods=["GET"])
def google_config():
    web_client_id = (current_app.config.get("GOOGLE_CLIENT_ID") or "").strip()
    android_client_id = (
        current_app.config.get("GOOGLE_ANDROID_CLIENT_ID") or ""
    ).strip()
    return (
        jsonify(
            {
                "configured": bool(web_client_id or android_client_id),
                "client_id": web_client_id or None,
                "android_client_id": android_client_id or web_client_id or None,
            }
        ),
        200,
    )


@auth_bp.route("/google", methods=["POST"])
def google_sign_in():
    allowed_audiences = [
        cid.strip()
        for cid in (
            current_app.config.get("GOOGLE_CLIENT_ID") or "",
            current_app.config.get("GOOGLE_ANDROID_CLIENT_ID") or "",
        )
        if cid and cid.strip()
    ]
    if not allowed_audiences:
        return (
            jsonify(
                {
                    "error": (
                        "Google Sign-In is not configured on the server yet. "
                        "Set GOOGLE_CLIENT_ID in backend environment variables."
                    )
                }
            ),
            503,
        )

    data = request.get_json(silent=True) or {}
    credential = (data.get("credential") or data.get("id_token") or "").strip()
    if not credential:
        return jsonify({"error": "Google ID token credential is required."}), 400

    try:
        resp = requests.get(
            "https://oauth2.googleapis.com/tokeninfo",
            params={"id_token": credential},
            timeout=8,
        )
    except requests.RequestException:
        return (
            jsonify(
                {"error": "Unable to verify Google Sign-In token right now. Please try again."}
            ),
            502,
        )

    if resp.status_code != 200:
        return jsonify({"error": "Google token verification failed or expired."}), 401

    token_info = resp.json() if resp.content else {}
    aud = (token_info.get("aud") or "").strip()
    iss = (token_info.get("iss") or "").strip()
    email_verified = token_info.get("email_verified")

    if aud not in allowed_audiences:
        return jsonify({"error": "Google token audience does not match this application."}), 401

    if iss not in ("accounts.google.com", "https://accounts.google.com"):
        return jsonify({"error": "Invalid Google token issuer."}), 401

    if str(email_verified).lower() != "true":
        return jsonify({"error": "Your Google account email must be verified."}), 403

    ok_email, email_or_err = validate_email(token_info.get("email") or "")
    if not ok_email:
        return jsonify({"error": email_or_err}), 400

    raw_name = (token_info.get("name") or "").strip()
    if len(raw_name) < 2:
        raw_name = email_or_err.split("@")[0][:120] or "FINTRACK User"
    display_name = raw_name[:120]

    user = User.query.filter_by(email=email_or_err).first()
    created = False
    if user is None:
        created = True
        user = User(name=display_name, email=email_or_err)
        # Random cryptographic password keeps existing User schema untouched
        user.set_password(secrets.token_urlsafe(32))
        try:
            db.session.add(user)
            db.session.flush()
            create_notification(
                user_id=user.id,
                title="Welcome to FINTRACK!",
                message="Your personal finance workspace is ready via Google Sign-In.",
                notification_type="success",
                commit=False,
            )
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            user = User.query.filter_by(email=email_or_err).first()
            created = False
            if user is None:
                return jsonify({"error": "Could not complete Google Sign-In."}), 500

    token, _ = generate_auth_token(user)
    response = make_response(
        jsonify(
            {
                "message": (
                    "Account created with Google."
                    if created
                    else "Signed in with Google."
                ),
                "user": user.to_dict(),
                "token": token,
            }
        ),
        201 if created else 200,
    )
    set_auth_cookie(response, token)
    return response
