"""Subscribed iCalendar feed: the ``.ics`` parser with feed-style provenance.

Items are keyed ``UID#SEQUENCE``: a new SEQUENCE of the same UID is a changed event and is offered
again for review, the same SEQUENCE is a duplicate. Events from a feed are never created directly:
the runner turns them into AI Inbox proposals.
"""

from dataclasses import replace
from typing import Any
from zoneinfo import ZoneInfo

from app.ingestion.adapters.ics import IcsAdapter
from app.ingestion.base import ImportedItem


class IcsFeedAdapter(IcsAdapter):
    kind = "ics_feed"
    display_name = "Calendar feed"
    extensions: tuple[str, ...] = ()  # subscribed by URL, not uploaded

    def _event(self, comp: Any, user_zone: ZoneInfo) -> ImportedItem:
        item = super()._event(comp, user_zone)
        if item.external_id is None:
            return item
        try:
            sequence = int(comp.get("SEQUENCE", 0))
        except (TypeError, ValueError):
            sequence = 0
        return replace(item, external_id=f"{item.external_id[:480]}#{max(sequence, 0)}")
