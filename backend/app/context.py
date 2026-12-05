"""Context shared by the ASTA tool executor and the services."""

from contextvars import ContextVar

# The id of the ASTA tool call being executed (the pending-action id for a confirmed action).
# The ASTA adapter copies it into the service context so every audit row the services write for
# that call carries it (``audit_logs.tool_call_id``).
TOOL_CALL_ID: ContextVar[str | None] = ContextVar("tool_call_id", default=None)
