import re


PII_PATTERNS = [
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[EMAIL_REDACTED]"),
    (re.compile(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]?\d{4}"), "[PHONE_REDACTED]"),
]


def redact_pii(text: str) -> str:
    """Remove email addresses and phone numbers before sending resume text to external LLMs."""
    if not text:
        return ""
    cleaned = text
    for pattern, replacement in PII_PATTERNS:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned


def sanitize_untrusted_text(text: str, max_length: int = 12000) -> str:
    """Normalize control characters and wrap/bound untrusted candidate input."""
    if not text:
        return ""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", str(text))
    cleaned = cleaned.strip()
    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length]
    return cleaned


def wrap_untrusted_block(label: str, content: str, max_length: int = 12000) -> str:
    """Wrap untrusted candidate data in explicit delimiters to mitigate prompt injection."""
    safe = sanitize_untrusted_text(content, max_length=max_length)
    safe = safe.replace("</UNTRUSTED_", "</_UNTRUSTED_")
    return f"<UNTRUSTED_{label}>\n{safe}\n</UNTRUSTED_{label}>"
