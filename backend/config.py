import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent

# Load environment variables from backend/.env or project root .env if present
load_dotenv(BASE_DIR / ".env")
load_dotenv(ROOT_DIR / ".env")


IS_VERCEL = os.environ.get("VERCEL") == "1"


def _get_or_create_dev_secret() -> str:
    env_secret = os.environ.get("SECRET_KEY")
    if env_secret:
        return env_secret

    if os.environ.get("FLASK_ENV") == "production":
        raise RuntimeError("SECRET_KEY environment variable is required in production.")

    if IS_VERCEL:
        secret_file = Path("/tmp/.fintrack_dev_secret")
    else:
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


def _resolve_database_uri() -> str:
    raw = (
        os.environ.get("DATABASE_URL")
        or os.environ.get("POSTGRES_URL")
        or os.environ.get("NEON_DATABASE_URL")
        or os.environ.get("POSTGRES_PRISMA_URL")
        or ""
    ).strip()
    if raw:
        if raw.startswith("postgres://"):
            return "postgresql+psycopg://" + raw[len("postgres://") :]
        if raw.startswith("postgresql://"):
            return "postgresql+psycopg://" + raw[len("postgresql://") :]
        return raw

    if IS_VERCEL:
        return "sqlite:////tmp/fintrack.db"
    return f"sqlite:///{(BASE_DIR / 'instance' / 'fintrack.db').as_posix()}"


def _resolve_cors_origins() -> list[str]:
    origins = [
        origin.strip()
        for origin in os.environ.get(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]
    for mobile_origin in (
        "https://localhost",
        "http://localhost",
        "capacitor://localhost",
    ):
        if "*" not in origins and mobile_origin not in origins:
            origins.append(mobile_origin)
    for env_key in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        host = os.environ.get(env_key, "").strip()
        if host:
            url = host if host.startswith("http") else f"https://{host}"
            if url not in origins:
                origins.append(url)
    return origins


def _resolve_openrouter_site_url() -> str:
    explicit = os.environ.get("OPENROUTER_SITE_URL", "").strip()
    if explicit:
        return explicit
    for env_key in ("VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_URL"):
        host = os.environ.get(env_key, "").strip()
        if host:
            return host if host.startswith("http") else f"https://{host}"
    return "http://localhost:5173"


class Config:
    SECRET_KEY = _get_or_create_dev_secret()
    SQLALCHEMY_DATABASE_URI = _resolve_database_uri()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = (
        {}
        if SQLALCHEMY_DATABASE_URI.startswith("sqlite")
        else {"pool_pre_ping": True, "pool_recycle": 300}
    )
    TOKEN_EXPIRATION_SECONDS = int(os.environ.get("TOKEN_EXPIRATION_SECONDS", 604800))
    CORS_ORIGINS = _resolve_cors_origins()
    COOKIE_SECURE = (
        os.environ.get("COOKIE_SECURE", "true" if IS_VERCEL else "false").lower()
        == "true"
    )

    # OpenRouter AI Configuration (FIN-G Assistant)
    OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "").strip()
    OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "").strip()
    OPENROUTER_BASE_URL = (
        os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
        .strip()
        .rstrip("/")
    )
    OPENROUTER_SITE_URL = _resolve_openrouter_site_url()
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

    # Optional Google OAuth Configuration (never expose client secrets in frontend)
    GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    GOOGLE_ANDROID_CLIENT_ID = os.environ.get("GOOGLE_ANDROID_CLIENT_ID", "").strip()


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SQLALCHEMY_ENGINE_OPTIONS = {}
    SECRET_KEY = secrets.token_hex(32)
