from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from hypothesis import given, settings
from hypothesis import strategies as st

from app.scheduling.availability import ImpossibleReport, WorkHours, find_slots, free_slots
from app.scheduling.intervals import Interval, overlaps

ZONES = [ZoneInfo("UTC"), ZoneInfo("Asia/Jerusalem"), ZoneInfo("America/New_York")]
BASES = [
    datetime(2026, 3, 25, tzinfo=UTC),  # Israel DST start 2026-03-27
    datetime(2026, 10, 22, tzinfo=UTC),  # Israel DST end 2026-10-25
    datetime(2026, 6, 8, tzinfo=UTC),
]


@st.composite
def scenario(draw):
    tz = draw(st.sampled_from(ZONES))
    base = draw(st.sampled_from(BASES))
    start_h = draw(st.integers(6, 12))
    end_h = draw(st.integers(13, 22))
    start_m = draw(st.sampled_from([0, 15, 30, 45]))
    days = draw(st.sets(st.integers(1, 7), min_size=1))
    wh = WorkHours(time(start_h, start_m), time(end_h, 0), frozenset(days))
    r_start = base + timedelta(minutes=draw(st.integers(0, 24 * 60)))
    r_end = r_start + timedelta(minutes=draw(st.integers(30, 8 * 24 * 60)))
    busy = []
    for _ in range(draw(st.integers(0, 15))):
        s = r_start + timedelta(minutes=draw(st.integers(-120, 8 * 24 * 60)))
        busy.append(Interval(s, s + timedelta(minutes=draw(st.integers(1, 600)))))
    return tz, wh, r_start, r_end, busy, draw(st.sampled_from([15, 30, 60]))


@settings(max_examples=300, deadline=None)
@given(scenario())
def test_free_slots_invariants(sc):
    tz, wh, r_start, r_end, busy, slot = sc
    slots = free_slots(r_start, r_end, busy, wh, tz, slot)
    prev_end = None
    for s in slots:
        assert s.end - s.start == timedelta(minutes=slot)
        assert r_start <= s.start and s.end <= r_end
        ls, le = s.start.astimezone(tz), s.end.astimezone(tz)
        assert ls.date() == le.date() and ls.isoweekday() in wh.days
        assert wh.start <= ls.time() and le.time() <= wh.end
        assert (ls.hour * 60 + ls.minute) % slot == 0 and ls.second == 0
        assert not any(overlaps(s.start, s.end, b.start, b.end) for b in busy)
        if prev_end is not None:
            assert s.start >= prev_end
        prev_end = s.end


@settings(max_examples=200, deadline=None)
@given(scenario(), st.integers(15, 600))
def test_find_slots_never_invents_time(sc, duration):
    tz, wh, r_start, r_end, busy, slot = sc
    result = find_slots(r_start, r_end, busy, wh, tz, slot, duration, limit=1000)
    if isinstance(result, ImpossibleReport):
        assert result.shortfall_minutes > 0 or result.reasons == ["no_work_hours_in_range"]
        assert result.longest_block_minutes < duration
        return
    for s in result:
        assert s.end - s.start == timedelta(minutes=duration)
        assert r_start <= s.start and s.end <= r_end
        assert not any(overlaps(s.start, s.end, b.start, b.end) for b in busy)
        ls, le = s.start.astimezone(tz), s.end.astimezone(tz)
        assert ls.date() == le.date() and wh.start <= ls.time() and le.time() <= wh.end


def test_buffer_is_respected():
    tz = ZoneInfo("UTC")
    wh = WorkHours(time(9), time(17))
    r_start = datetime(2026, 6, 10, 0, tzinfo=UTC)
    busy = [Interval(datetime(2026, 6, 10, 12, tzinfo=UTC), datetime(2026, 6, 10, 13, tzinfo=UTC))]
    slots = free_slots(r_start, r_start + timedelta(days=1), busy, wh, tz, 30, buffer_minutes=30)
    assert all(
        not (11 * 60 + 30 <= s.start.hour * 60 + s.start.minute < 13 * 60 + 30) for s in slots
    )
