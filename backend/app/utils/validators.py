import math
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


def validate_email(email: str) -> tuple[bool, str]:
    if not isinstance(email, str):
        return False, "Email is required."
    cleaned = email.strip().lower()
    if not cleaned:
        return False, "Email is required."
    if len(cleaned) > 255:
        return False, "Email must be 255 characters or fewer."
    if not EMAIL_REGEX.match(cleaned):
        return False, "Please provide a valid email address."
    return True, cleaned


def validate_password(password: str) -> tuple[bool, str]:
    if not isinstance(password, str) or not password:
        return False, "Password is required."
    if len(password) < 8:
        return False, "Password must be at least 8 characters long."
    if len(password) > 128:
        return False, "Password must be 128 characters or fewer."
    if not any(ch.isupper() for ch in password):
        return False, "Password must include at least one uppercase letter."
    if not any(ch.islower() for ch in password):
        return False, "Password must include at least one lowercase letter."
    if not any(ch.isdigit() for ch in password):
        return False, "Password must include at least one number."
    return True, ""


def parse_positive_amount(value, field_name: str = "Amount") -> tuple[bool, Decimal | str]:
    if value is None or (isinstance(value, str) and not value.strip()):
        return False, f"{field_name} is required."
    try:
        if isinstance(value, bool):
            raise ValueError("Boolean not allowed")
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            raise ValueError("Non-finite float")
        dec = Decimal(str(value).strip())
    except (InvalidOperation, ValueError):
        return False, f"{field_name} must be a valid number."

    if dec <= 0:
        return False, f"{field_name} must be greater than zero."
    if dec > Decimal("1000000000"):
        return False, f"{field_name} exceeds maximum allowed limit."

    quantized = dec.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return True, quantized


def parse_iso_date(value: str, field_name: str = "Date") -> tuple[bool, date | str]:
    if not isinstance(value, str) or not value.strip():
        return False, f"{field_name} is required."
    try:
        parsed = datetime.strptime(value.strip(), "%Y-%m-%d").date()
        return True, parsed
    except ValueError:
        return False, f"{field_name} must be in YYYY-MM-DD format."


def sanitize_csv_cell(value) -> str:
    """Prevent CSV formula injection when opening exports in Excel/Sheets."""
    text = "" if value is None else str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text
