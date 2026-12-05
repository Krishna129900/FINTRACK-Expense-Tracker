import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent

# Load environment variables from backend/.env or project root .env if present
load_dotenv(BASE_DIR / ".env")
load_dotenv(ROOT_DIR / ".env")


def _get_or_create_dev_secret() -> str:
    env_secret = os.environ.get("SECRET_KEY")
    if env_secret:
        return env_secret

    if os.environ.get("FLASK_ENV") == "production":
        raise RuntimeError("SECRET_KEY environment variable is required in production.")

    instance_dir = BASE_DIR / "instance"
    instance_dir.mkdir(parents=True, exist_ok=True)
    secret_file = instance_dir / ".dev_secret"
    if secret_file.exists():
        stored = secret_file.read_text(encoding="utf-8").strip()
        if stored:
            return stored

    generated = secrets.token_hex(32)
    secret_file.write_text(generated, encoding="utf-8")
    return generated


class Config:
    SECRET_KEY = _get_or_create_dev_secret()
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "DATABASE_URL",
        f"sqlite:///{(BASE_DIR / 'instance' / 'fintrack.db').as_posix()}",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    TOKEN_EXPIRATION_SECONDS = int(os.environ.get("TOKEN_EXPIRATION_SECONDS", 604800))
    CORS_ORIGINS = [
        origin.strip()
        for origin in os.environ.get(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]
    COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "false").lower() == "true"

    # OpenRouter AI Configuration (FIN-G Assistant)
    OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "").strip()
    OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "").strip()
    OPENROUTER_BASE_URL = (
        os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
        .strip()
        .rstrip("/")
    )
    OPENROUTER_SITE_URL = os.environ.get(
        "OPENROUTER_SITE_URL", "http://localhost:5173"
    ).strip()
    OPENROUTER_APP_NAME = os.environ.get(
        "OPENROUTER_APP_NAME", "FINTRACK - FIN-G Assistant"
    ).strip()
    OPENROUTER_TIMEOUT_SECONDS = int(
        os.environ.get("OPENROUTER_TIMEOUT_SECONDS", 35)
    )
    CHAT_RATE_LIMIT_MAX = int(os.environ.get("CHAT_RATE_LIMIT_MAX", 20))
    CHAT_RATE_LIMIT_WINDOW_SEC = int(
        os.environ.get("CHAT_RATE_LIMIT_WINDOW_SEC", 60)
    )


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SECRET_KEY = secrets.token_hex(32)
