"""Analytics summary: deterministic statistics from real data (no AI)."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.api.deps import CtxDep
from app.api.schemas import AnalyticsSummary
from app.services.analytics import AnalyticsService

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary", response_model=AnalyticsSummary)
def summary(
    ctx: CtxDep,
    range_: Annotated[Literal["day", "week", "month", "quarter"], Query(alias="range")] = "day",
    day: Annotated[
        date | None,
        Query(alias="date", description="Any local date in the window (default: today)."),
    ] = None,
) -> AnalyticsSummary:
    """Task, time, estimate, deadline, hour, daily and streak statistics for one window.

    The window is a local day, week, month or quarter (the month and the two before it).
    Windows use the time zone and week start from ``/preferences`` (a day with a DST change is 23
    or 25 hours long). Dates outside 1970-2199 are rejected.
    """
    if day is not None and not 1970 <= day.year <= 2199:
        from app.errors import ValidationFailed

        raise ValidationFailed("date must be between 1970 and 2199")
    return AnalyticsSummary.model_validate(AnalyticsService(ctx).summary(range_, day))
