import base64
import ipaddress
import os
import re
import socket
from html.parser import HTMLParser
from io import BytesIO
from urllib.parse import urljoin, urlparse
import requests
from PIL import Image, ImageFilter, ImageOps, ImageStat, UnidentifiedImageError

MAX_RECEIPT_FILE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_URL_FETCH_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000
MAX_OCR_IMAGE_DIMENSION = 2800
MAX_REDIRECTS = 3

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
ALLOWED_UPLOAD_EXTENSIONS = ALLOWED_IMAGE_EXTENSIONS | {".pdf"}

ALLOWED_IMAGE_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
}
ALLOWED_URL_CONTENT_TYPES = ALLOWED_IMAGE_CONTENT_TYPES | {
    "application/pdf",
    "text/html",
    "text/plain",
    "application/json",
}

_BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata.goog",
}

_CARD_DIGITS_RE = re.compile(r"\b(?:\d[ -]*?){13,19}\b")
_PIN_CVV_RE = re.compile(
    r"(?i)\b(cvv|cvc|cid|upi\s*pin|mpin|atm\s*pin|pin|otp|password|passcode)\b(\s*[:=\-]?\s*)([A-Za-z0-9*#]{3,16})"
)
_SVG_OR_HTML_RE = re.compile(rb"^\s*(?:<!doctype|<html|<svg|<\?xml)", re.IGNORECASE)


class ReceiptSecurityError(ValueError):
    """Raised when an uploaded file or URL violates safety or format constraints."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def redact_payment_secrets(text: str) -> str:
    """Mask full card numbers and PIN/CVV/OTP/password credentials in extracted text."""
    if not text:
        return ""

    def _mask_card(match: re.Match) -> str:
        raw = match.group(0)
        digits = re.sub(r"\D", "", raw)
        if not (13 <= len(digits) <= 19):
            return raw
        # Preserve only last 4 digits; reject mistaking short GSTIN/UTR? (UTR/GSTIN usually mix letters or >19)
        return f"**** **** **** {digits[-4:]}"

    masked = _CARD_DIGITS_RE.sub(_mask_card, text)
    masked = _PIN_CVV_RE.sub(r"\1\2[REDACTED]", masked)
    return masked


def sanitize_uploaded_image_bytes(
    raw_bytes: bytes, filename: str = ""
) -> tuple[bytes, str, bool]:
    """
    Validate an uploaded image strictly in memory without leaving temp files on disk.

    Returns (sanitized_bytes, mime_type, decoded_with_pillow).
    """
    if not raw_bytes:
        raise ReceiptSecurityError("Uploaded file is empty.")
    if len(raw_bytes) > MAX_RECEIPT_FILE_BYTES:
        raise ReceiptSecurityError(
            "File exceeds the 10 MB maximum size limit.", status_code=413
        )
    if _SVG_OR_HTML_RE.match(raw_bytes[:256]):
        raise ReceiptSecurityError(
            "SVG or HTML masquerading as an image is not permitted."
        )

    ext = os.path.splitext((filename or "").lower())[1]
    if ext and ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise ReceiptSecurityError(
            f"Unsupported image format '{ext}'. Allowed: JPG, JPEG, PNG, WEBP, HEIC."
        )

    # Check ISO-BMFF HEIC/HEIF container headers before Pillow decode
    is_heic_header = len(raw_bytes) >= 12 and raw_bytes[4:8] == b"ftyp" and raw_bytes[8:12] in {
        b"heic",
        b"heix",
        b"hevc",
        b"hevx",
        b"mif1",
        b"msf1",
    }

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            probe.verify()

        with Image.open(BytesIO(raw_bytes)) as img:
            if (img.format or "").upper() not in {"JPEG", "JPG", "PNG", "WEBP", "HEIF", "HEIC"}:
                raise ReceiptSecurityError(
                    "Unsupported image encoding. Please upload JPG, PNG, WEBP, or HEIC."
                )
            width, height = img.size
            if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
                raise ReceiptSecurityError("Image dimensions exceed allowed safety limits.")

            transposed = ImageOps.exif_transpose(img)
            if max(transposed.size) > MAX_OCR_IMAGE_DIMENSION:
                transposed.thumbnail(
                    (MAX_OCR_IMAGE_DIMENSION, MAX_OCR_IMAGE_DIMENSION),
                    Image.Resampling.LANCZOS,
                )
            clean_rgb = transposed.convert("RGB")
            # Gentle auto-contrast & edge-preserving sharpen for server-normalized copies
            enhanced = ImageOps.autocontrast(clean_rgb, cutoff=1)
            enhanced = enhanced.filter(
                ImageFilter.UnsharpMask(radius=1.2, percent=115, threshold=3)
            )
            out_buf = BytesIO()
            # Re-encode cleanly to strip all EXIF/GPS/embedded metadata
            enhanced.save(out_buf, format="PNG", optimize=True)
            return out_buf.getvalue(), "image/png", True
    except ReceiptSecurityError:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        if is_heic_header or ext in {".heic", ".heif"}:
            if not is_heic_header:
                raise ReceiptSecurityError("Invalid HEIC receipt file.") from exc
            return raw_bytes, "image/heic", False
        raise ReceiptSecurityError(
            "Invalid or corrupted image file. Please upload a valid JPG, PNG, WEBP, or HEIC receipt."
        ) from exc


def validate_pdf_bytes(raw_bytes: bytes) -> None:
    if not raw_bytes:
        raise ReceiptSecurityError("Uploaded PDF file is empty.")
    if len(raw_bytes) > MAX_RECEIPT_FILE_BYTES:
        raise ReceiptSecurityError(
            "PDF exceeds the 10 MB maximum size limit.", status_code=413
        )
    if b"%PDF-" not in raw_bytes[:1024]:
        raise ReceiptSecurityError("Invalid PDF file header.")


def estimate_image_blur_score(raw_bytes: bytes) -> float | None:
    """Estimate sharpness via Laplacian edge variance on grayscale thumbnail."""
    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            gray = ImageOps.exif_transpose(img).convert("L")
            gray.thumbnail((640, 640), Image.Resampling.BILINEAR)
            lap = gray.filter(
                ImageFilter.Kernel((3, 3), (0, -1, 0, -1, 4, -1, 0, -1, 0), scale=1, offset=128)
            )
            stat = ImageStat.Stat(lap)
            return round(float(stat.var[0]), 2)
    except Exception:
        return None


def to_data_url(raw_bytes: bytes, mime_type: str) -> str:
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    return f"data:{mime_type};base64,{b64}"


def _is_public_ip(ip_str: str) -> bool:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return False

    if (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
        or not ip_obj.is_global
    ):
        return False
    return True


def validate_safe_https_url(raw_url: str) -> str:
    """Validate an external HTTPS URL and block localhost, private networks, and SSRF targets."""
    if not isinstance(raw_url, str) or not raw_url.strip():
        raise ReceiptSecurityError("Please enter a valid receipt or invoice URL.")

    url = raw_url.strip()
    if len(url) > 2048:
        raise ReceiptSecurityError("URL is too long.")

    parsed = urlparse(url)
    if parsed.scheme.lower() != "https":
        raise ReceiptSecurityError(
            "Only HTTPS receipt links are supported for security reasons."
        )
    if parsed.username or parsed.password:
        raise ReceiptSecurityError("URLs containing embedded credentials are not allowed.")

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise ReceiptSecurityError("Invalid URL hostname.")
    if parsed.port not in (None, 443):
        raise ReceiptSecurityError("Only standard HTTPS port 443 is permitted.")

    if (
        hostname in _BLOCKED_HOSTNAMES
        or hostname.endswith(".local")
        or hostname.endswith(".internal")
        or hostname.endswith(".localhost")
    ):
        raise ReceiptSecurityError(
            "Internal, localhost, and private network URLs are blocked."
        )

    # Check direct IP literal first
    try:
        ip_literal = ipaddress.ip_address(hostname)
    except ValueError:
        ip_literal = None

    if ip_literal is not None:
        if not _is_public_ip(str(ip_literal)):
            raise ReceiptSecurityError(
                "Private, loopback, or reserved IP addresses are blocked."
            )
        return url

    if "." not in hostname:
        raise ReceiptSecurityError("Please provide a valid public HTTPS domain.")

    try:
        addr_infos = socket.getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ReceiptSecurityError(
            "Could not resolve receipt link domain. Verify the URL and try again."
        ) from exc

    if not addr_infos:
        raise ReceiptSecurityError("Receipt link hostname could not be resolved.")

    for info in addr_infos:
        resolved_ip = info[4][0]
        if not _is_public_ip(resolved_ip):
            raise ReceiptSecurityError(
                "Receipt link resolves to a private or restricted network address."
            )

    return url


class _VisibleHTMLTextParser(HTMLParser):
    _SKIP_TAGS = {"script", "style", "noscript", "svg", "template"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._chunks: list[str] = []

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t in self._SKIP_TAGS:
            self._skip_depth += 1
        elif self._skip_depth == 0 and t in {
            "p",
            "div",
            "tr",
            "li",
            "br",
            "h1",
            "h2",
            "h3",
            "h4",
            "td",
            "th",
            "section",
        }:
            self._chunks.append("\n")

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in self._SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        elif self._skip_depth == 0 and t in {"tr", "p", "div", "li", "h1", "h2", "h3"}:
            self._chunks.append("\n")
        elif self._skip_depth == 0 and t in {"td", "th"}:
            self._chunks.append(" ")

    def handle_data(self, data):
        if self._skip_depth == 0 and data:
            self._chunks.append(data)

    def get_text(self) -> str:
        joined = "".join(self._chunks)
        lines = [re.sub(r"\s+", " ", line).strip() for line in joined.splitlines()]
        return "\n".join(line for line in lines if line)


def extract_html_text(html_bytes: bytes) -> str:
    parser = _VisibleHTMLTextParser()
    parser.feed(html_bytes.decode("utf-8", errors="ignore"))
    parser.close()
    return parser.get_text()[:60000]


def fetch_safe_receipt_url(raw_url: str) -> tuple[bytes, str, str]:
    """
    Safely fetch a public HTTPS receipt/invoice document with strict SSRF,
    redirect, timeout, size, and content-type controls.

    Returns (content_bytes, normalized_content_type, final_url).
    """
    current_url = validate_safe_https_url(raw_url)
    headers = {
        "User-Agent": "FINTRACK-ReceiptScanner/1.0 (+https://fintrack.app)",
        "Accept": "application/pdf,image/png,image/jpeg,image/webp,text/html,application/json,text/plain;q=0.9",
    }

    response = None
    for _ in range(MAX_REDIRECTS + 1):
        try:
            response = requests.get(
                current_url,
                headers=headers,
                stream=True,
                timeout=(5, 10),
                allow_redirects=False,
            )
        except requests.Timeout as exc:
            raise ReceiptSecurityError(
                "Receipt link timed out while loading. Please try another link or upload the receipt directly.",
                status_code=504,
            ) from exc
        except requests.RequestException as exc:
            raise ReceiptSecurityError(
                "Could not fetch the receipt URL cleanly. Ensure it is publicly accessible over HTTPS.",
                status_code=502,
            ) from exc

        if response.status_code in {301, 302, 303, 307, 308}:
            location = response.headers.get("Location", "").strip()
            response.close()
            if not location:
                raise ReceiptSecurityError("Invalid redirect in receipt link.")
            next_url = urljoin(current_url, location)
            current_url = validate_safe_https_url(next_url)
            continue
        break
    else:
        raise ReceiptSecurityError("Too many redirects while loading receipt link.")

    try:
        if response.status_code != 200:
            raise ReceiptSecurityError(
                f"Receipt URL returned HTTP {response.status_code}. Make sure the link is publicly viewable.",
                status_code=400,
            )

        raw_ct = (response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        content_len_hdr = response.headers.get("Content-Length")
        if content_len_hdr:
            try:
                if int(content_len_hdr) > MAX_URL_FETCH_BYTES:
                    raise ReceiptSecurityError(
                        "Remote receipt exceeds the 10 MB size limit.", status_code=413
                    )
            except ValueError:
                pass

        # Infer content type cleanly if server sends application/octet-stream for .pdf/.png/.jpg
        if raw_ct == "application/octet-stream":
            path_ext = os.path.splitext(urlparse(current_url).path.lower())[1]
            ext_to_ct = {
                ".pdf": "application/pdf",
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".webp": "image/webp",
            }
            raw_ct = ext_to_ct.get(path_ext, raw_ct)

        if raw_ct and raw_ct not in ALLOWED_URL_CONTENT_TYPES:
            raise ReceiptSecurityError(
                f"Unsupported link content type '{raw_ct}'. Provide a receipt image, PDF, or web invoice link."
            )

        buf = BytesIO()
        total = 0
        for chunk in response.iter_content(chunk_size=65536):
            if not chunk:
                continue
            total += len(chunk)
            if total > MAX_URL_FETCH_BYTES:
                raise ReceiptSecurityError(
                    "Remote receipt exceeds the 10 MB download limit.", status_code=413
                )
            buf.write(chunk)

        return buf.getvalue(), (raw_ct or "text/plain"), current_url
    finally:
        response.close()
