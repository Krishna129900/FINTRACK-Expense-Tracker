from flask import Blueprint, g, jsonify, make_response, request
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models.user import User
from app.services.auth_service import (
    generate_auth_token,
    login_required,
    set_auth_cookie,
)
from app.services.notification_service import create_notification
from app.utils.constants import SUPPORTED_CURRENCIES, SUPPORTED_THEMES
from app.utils.validators import validate_email, validate_password

profile_bp = Blueprint("profile", __name__, url_prefix="/api/profile")


@profile_bp.route("", methods=["GET"])
@login_required
def get_profile():
    return jsonify({"user": g.current_user.to_dict()}), 200


@profile_bp.route("", methods=["PUT"])
@login_required
def update_profile():
    user = g.current_user
    data = request.get_json(silent=True) or {}

    if "name" in data:
        name = (data.get("name") or "").strip()
        if len(name) < 2 or len(name) > 120:
            return (
                jsonify({"error": "Name must be between 2 and 120 characters."}),
                400,
            )
        user.name = name

    if "email" in data:
        ok_email, email_or_err = validate_email(data.get("email"))
        if not ok_email:
            return jsonify({"error": email_or_err}), 400
        if email_or_err != user.email:
            conflict = User.query.filter(
                User.email == email_or_err, User.id != user.id
            ).first()
            if conflict is not None:
                return (
                    jsonify({"error": "Another account already uses this email."}),
                    409,
                )
            user.email = email_or_err

    if "preferred_theme" in data:
        theme = (data.get("preferred_theme") or "").strip().lower()
        if theme not in SUPPORTED_THEMES:
            return jsonify({"error": "Theme must be 'dark' or 'light'."}), 400
        user.preferred_theme = theme

    if "preferred_currency" in data:
        currency = (data.get("preferred_currency") or "").strip().upper()
        if currency not in SUPPORTED_CURRENCIES:
            return (
                jsonify(
                    {
                        "error": f"Currency must be one of: {', '.join(SUPPORTED_CURRENCIES)}."
                    }
                ),
                400,
            )
        user.preferred_currency = currency

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "Could not update profile due to conflict."}), 409

    return (
        jsonify(
            {
                "message": "Profile updated successfully.",
                "user": user.to_dict(),
            }
        ),
        200,
    )


@profile_bp.route("/change-password", methods=["POST"])
@login_required
def change_password():
    user = g.current_user
    data = request.get_json(silent=True) or {}
    current_password = data.get("current_password") or ""
    new_password = data.get("new_password") or ""

    if not current_password:
        return jsonify({"error": "Current password is required."}), 400

    if not user.check_password(current_password):
        return jsonify({"error": "Current password is incorrect."}), 400

    ok_pwd, pwd_err = validate_password(new_password)
    if not ok_pwd:
        return jsonify({"error": pwd_err}), 400

    if current_password == new_password:
        return (
            jsonify(
                {"error": "New password must be different from your current password."}
            ),
            400,
        )

    user.set_password(new_password)
    user.token_version += 1
    create_notification(
        user_id=user.id,
        title="Password Changed",
        message="Your account password was updated successfully.",
        notification_type="info",
        commit=False,
    )
    db.session.commit()

    new_token, _ = generate_auth_token(user)
    response = make_response(
        jsonify(
            {
                "message": "Password changed successfully.",
                "token": new_token,
            }
        ),
        200,
    )
    set_auth_cookie(response, new_token)
    return response
