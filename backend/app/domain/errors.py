"""Domain errors (no HTTP knowledge; the API layer maps ``code`` to a status)."""

from typing import Any


class DomainError(Exception):
    code = "domain_error"

    def __init__(self, message: str, *, details: Any = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details


class InvalidTransition(DomainError):
    code = "invalid_transition"


class InvalidRecurrence(DomainError):
    code = "invalid_recurrence"
