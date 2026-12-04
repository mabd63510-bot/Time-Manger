"""Log redaction: bearer tokens and the session token never reach log output."""

import logging
import re

_BEARER = re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]+")


class RedactionFilter(logging.Filter):
    def __init__(self, secret: str | None = None) -> None:
        super().__init__()
        self.secret = secret

    def redact(self, text: str) -> str:
        text = _BEARER.sub(r"\1[redacted]", text)
        if self.secret:
            text = text.replace(self.secret, "[redacted]")
        return text

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        redacted = self.redact(message)
        if redacted != message:
            record.msg, record.args = redacted, None
        return True


def install_redaction(secret: str) -> None:
    for name in ("uvicorn.error", "uvicorn", "time_manger"):
        logger = logging.getLogger(name)
        logger.filters = [f for f in logger.filters if not isinstance(f, RedactionFilter)]
        logger.addFilter(RedactionFilter(secret))
