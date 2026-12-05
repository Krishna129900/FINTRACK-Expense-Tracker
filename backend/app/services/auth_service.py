import uuid
from functools import wraps
from flask import current_app, g, jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from app.extensions import db
from app.models.revoked_token import RevokedToken
from app.models.user import User


def _get_serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(
        current_app.config["SECRET_KEY"], salt="fintrack-auth-token-v1"
    )


def generate_auth_token(user: User) -> tuple[str, str]:
    jti = uuid.uuid4().hex
    payload = {
        "user_id": user.id,
        "token_version": user.token_version,
        "jti": jti,
    }
    token = _get_serializer().dumps(payload)
    return token, jti


def extract_token_from_request() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_token = request.cookies.get("fintrack_token")
    if cookie_token:
        return cookie_token.strip()
    return None


def verify_auth_token(token: str) -> tuple[User | None, dict | None]:
    if not token:
        return None, None
    try:
        payload = _get_serializer().loads(
            token, max_age=current_app.config["TOKEN_EXPIRATION_SECONDS"]
        )
    except (SignatureExpired, BadSignature):
        return None, None

    jti = payload.get("jti")
    user_id = payload.get("user_id")
    token_version = payload.get("token_version")
    if not jti or not user_id or token_version is None:
        return None, None

    if RevokedToken.query.filter_by(jti=jti).first() is not None:
        return None, None

    user = db.session.get(User, user_id)
    if user is None or user.token_version != token_version:
        return None, None

    return user, payload


def revoke_token(jti: str) -> None:
    if not jti:
        return
    exists = RevokedToken.query.filter_by(jti=jti).first()
    if not exists:
        db.session.add(RevokedToken(jti=jti))
        db.session.commit()


def set_auth_cookie(response, token: str) -> None:
    response.set_cookie(
        "fintrack_token",
        value=token,
        max_age=current_app.config["TOKEN_EXPIRATION_SECONDS"],
        httponly=True,
        samesite="Lax",
        secure=current_app.config.get("COOKIE_SECURE", False),
        path="/",
    )


def clear_auth_cookie(response) -> None:
    response.delete_cookie("fintrack_token", path="/", samesite="Lax")


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        token = extract_token_from_request()
        user, payload = verify_auth_token(token)
        if user is None:
            return (
                jsonify({"error": "Authentication required. Please log in."}),
                401,
            )
        g.current_user = user
        g.auth_payload = payload
        return fn(*args, **kwargs)

    return wrapper
