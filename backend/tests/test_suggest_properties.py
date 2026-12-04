"""Property tests for the deterministic suggestion engine (hypothesis)."""

from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from hypothesis import given, settings
from hypothesis import strategies as st

from app.scheduling.availability import WorkHours, free_ranges
from app.scheduling.intervals import Interval, overlaps
from app.scheduling.suggest import TIME_OF_DAY, SuggestionParams, suggest_sessions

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
    wh = WorkHours(
        time(draw(st.integers(6, 12)), draw(st.sampled_from([0, 15, 30, 45]))),
        time(draw(st.integers(13, 22)), 0),
        frozenset(draw(st.sets(st.integers(1, 7), min_size=1))),
    )
    start = base + timedelta(minutes=draw(st.integers(0, 24 * 60)))
    horizon = start + timedelta(minutes=draw(st.integers(0, 10 * 24 * 60)))
    busy = []
    for _ in range(draw(st.integers(0, 20))):
        s = start + timedelta(minutes=draw(st.integers(-120, 10 * 24 * 60)))
        busy.append(Interval(s, s + timedelta(minutes=draw(st.integers(1, 600)))))
    min_s = draw(st.sampled_from([15, 30, 45, 60]))
    params = SuggestionParams(
        remaining_minutes=draw(st.integers(1, 3000)),
        start=start,
        horizon_end=horizon,
        slot_minutes=draw(st.sampled_from([15, 30, 60])),
        min_session_minutes=min_s,
        max_session_minutes=draw(st.integers(min_s, 240)),
        buffer_minutes=draw(st.sampled_from([0, 5, 10, 15, 30])),
        preferred=draw(st.sampled_from(["any", "any", "morning", "afternoon", "evening"])),
    )
    return params, busy, wh, tz


@settings(max_examples=400, deadline=None)
@given(scenario())
def test_proposals_respect_every_constraint(sc):
    p, busy, wh, tz = sc
    res = suggest_sessions(p, busy, wh, tz)
    pad = timedelta(minutes=p.buffer_minutes)
    for prop in res.proposals:
        assert prop.start < prop.end
        # never before the start or after the horizon (the deadline)
        assert p.start <= prop.start and prop.end <= p.horizon_end
        # inside working hours, on a working day, within one local day
        ls, le = prop.start.astimezone(tz), prop.end.astimezone(tz)
        assert ls.date() == le.date() and ls.isoweekday() in wh.days
        assert wh.start <= ls.time() and le.time() <= wh.end
        # grid aligned start and bounded length
        assert (ls.hour * 60 + ls.minute) % p.slot_minutes == 0 and ls.second == 0
        assert prop.minutes <= p.max_session_minutes
        # never touches fixed/busy time, including its buffer
        assert not any(overlaps(prop.start, prop.end, b.start - pad, b.end + pad) for b in busy)
    # sessions of the same task never overlap and keep the buffer between them
    for a, b in zip(res.proposals, res.proposals[1:], strict=False):
        assert a.end + pad <= b.start
    # at most one short session, and only as the remainder
    short = [x for x in res.proposals if x.minutes < p.min_session_minutes]
    assert len(short) <= 1
    # never over-allocates; totals are consistent
    assert res.proposed_minutes <= p.remaining_minutes
    if res.complete:
        assert res.proposed_minutes == p.remaining_minutes
        assert res.infeasibility is None
    else:
        inf = res.infeasibility
        assert inf is not None and inf.reasons
        assert inf.shortfall_minutes == p.remaining_minutes - res.proposed_minutes > 0
        assert inf.proposed_minutes == res.proposed_minutes


@settings(max_examples=200, deadline=None)
@given(scenario())
def test_preferred_time_is_used_first(sc):
    p, busy, wh, tz = sc
    if p.preferred == "any":
        return
    res = suggest_sessions(p, busy, wh, tz)
    lo, hi = TIME_OF_DAY[p.preferred]
    outside = [
        x
        for x in res.proposals
        if not (lo <= x.start.astimezone(tz).time() and x.end.astimezone(tz).time() <= hi)
    ]
    if outside:
        # Anything placed outside the preferred window means no preferred free time was left.
        taken = busy + [Interval(x.start, x.end) for x in res.proposals]
        for a, b in free_ranges(
            p.start, p.horizon_end, taken, wh, tz, p.slot_minutes, p.buffer_minutes
        ):
            for day_offset in range(0, int((b - a).total_seconds() // 86400) + 2):
                day = a.astimezone(tz).date() + timedelta(days=day_offset)
                ws = datetime.combine(day, lo, tzinfo=tz).astimezone(UTC)
                we = datetime.combine(day, hi, tzinfo=tz).astimezone(UTC)
                s, e = max(a, ws), min(b, we)
                assert (e - s) < timedelta(minutes=p.min_session_minutes) or e <= s


@settings(max_examples=300, deadline=None)
@given(scenario())
def test_greedy_leaves_no_usable_gap_and_is_deterministic(sc):
    p, busy, wh, tz = sc
    res = suggest_sessions(p, busy, wh, tz)
    assert res == suggest_sessions(p, busy, wh, tz)
    if res.complete or p.preferred != "any" or p.horizon_end <= p.start:
        return
    taken = busy + [Interval(x.start, x.end) for x in res.proposals]
    for a, b in free_ranges(
        p.start, p.horizon_end, taken, wh, tz, p.slot_minutes, p.buffer_minutes
    ):
        assert (b - a) < timedelta(minutes=p.min_session_minutes) + timedelta(seconds=0)


def test_known_infeasible_scenario_reports_shortfall():
    tz = ZoneInfo("UTC")
    wh = WorkHours(time(9), time(17), frozenset({1, 2, 3, 4, 5}))
    start = datetime(2026, 6, 8, 9, 0, tzinfo=UTC)  # Monday
    busy = [Interval(start, start + timedelta(hours=7))]  # 09:00-16:00 fixed
    p = SuggestionParams(
        remaining_minutes=240, start=start, horizon_end=start + timedelta(hours=8),
        min_session_minutes=30, max_session_minutes=120,
    )  # fmt: skip
    res = suggest_sessions(p, busy, wh, tz)
    assert [(x.start.hour, x.minutes) for x in res.proposals] == [(16, 60)]
    assert res.infeasibility.shortfall_minutes == 180
    assert res.infeasibility.reasons == ["insufficient_free_time"]


def test_estimate_split_avoids_tiny_remainder():
    tz = ZoneInfo("UTC")
    wh = WorkHours(time(9), time(17), frozenset({1, 2, 3, 4, 5}))
    start = datetime(2026, 6, 8, 9, 0, tzinfo=UTC)
    p = SuggestionParams(
        remaining_minutes=130, start=start, horizon_end=start + timedelta(days=1),
        min_session_minutes=30, max_session_minutes=120,
    )  # fmt: skip
    res = suggest_sessions(p, [], wh, tz)
    assert sorted(x.minutes for x in res.proposals) == [30, 100]
