"""Server-side conversation state: a sticky taint flag the client can never clear (fix 2).

A conversation becomes *tainted* once imported text, a stored-text tool result or a memory that
the user did not type has entered it. From then on every non-read tool call in that conversation
needs confirmation, however the next message looks. The client may send a ``conversation_id``
but never a taint flag; client-supplied history without a known conversation is itself treated as
untrusted (it cannot be verified), so that conversation starts tainted.
"""

from __future__ import annotations

import threading
import uuid
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class ConversationState:
    id: str
    tainted: bool
    known: bool  # True when the id existed on the server before this call


class ConversationStore(Protocol):
    def open(self, conversation_id: str | None, *, has_client_history: bool) -> ConversationState:
        """Return the conversation (creating one with a server-made id when unknown)."""
        ...

    def mark_tainted(self, conversation_id: str) -> None: ...


class InMemoryConversationStore:
    def __init__(self, max_items: int = 500) -> None:
        self._items: dict[str, bool] = {}
        self._max = max_items
        self._lock = threading.Lock()

    def open(self, conversation_id: str | None, *, has_client_history: bool) -> ConversationState:
        with self._lock:
            if conversation_id is not None and conversation_id in self._items:
                return ConversationState(conversation_id, self._items[conversation_id], True)
            if len(self._items) >= self._max:
                del self._items[next(iter(self._items))]
            new_id = str(uuid.uuid4())  # never adopt a client-chosen id
            self._items[new_id] = has_client_history
            return ConversationState(new_id, has_client_history, False)

    def mark_tainted(self, conversation_id: str) -> None:
        with self._lock:
            if conversation_id in self._items:
                self._items[conversation_id] = True
