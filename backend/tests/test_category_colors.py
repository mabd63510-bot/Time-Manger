"""Category colors in the app ("Tinted blocks"): the calendar feed carries each item's category
color and icon, categories have an order and an icon, and deleting one can move its items."""

from util import P, mk_event, mk_session, mk_task

DAY = "2026-06-15"


def cat(client, name: str, **kw) -> dict:
    r = client.post(f"{P}/categories", json={"name": name, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def feed(client) -> list[dict]:
    r = client.get(
        f"{P}/calendar", params={"start": f"{DAY}T00:00:00Z", "end": "2026-06-16T00:00:00Z"}
    )
    assert r.status_code == 200, r.text
    return r.json()["items"]


def test_new_categories_get_an_icon_from_their_name_and_go_last(client):
    study = cat(client, "Study")
    work = cat(client, "Work stuff")
    gym = cat(client, "חדר כושר")
    other = cat(client, "amdocs")
    chosen = cat(client, "Fun", icon="music")
    assert [c["icon"] for c in (study, work, gym, other, chosen)] == [
        "book", "briefcase", "dumbbell", "tag", "music",
    ]  # fmt: skip
    listed = client.get(f"{P}/categories").json()
    assert [c["name"] for c in listed] == ["Study", "Work stuff", "חדר כושר", "amdocs", "Fun"]
    assert [c["position"] for c in listed] == [1, 2, 3, 4, 5]


def test_reorder_categories(client):
    a, _b, c = cat(client, "A"), cat(client, "B"), cat(client, "C")
    r = client.put(f"{P}/categories/order", json={"ids": [c["id"], a["id"]]})
    assert r.status_code == 200, r.text
    assert [x["name"] for x in r.json()] == ["C", "A", "B"]  # B was not listed: it goes after
    assert [x["name"] for x in client.get(f"{P}/categories").json()] == ["C", "A", "B"]
    assert client.put(f"{P}/categories/order", json={"ids": ["nope"]}).status_code == 404
    d = cat(client, "D")
    assert [x["name"] for x in client.get(f"{P}/categories").json()][-1] == d["name"]


def test_calendar_feed_sends_category_color_and_icon(client):
    study = cat(client, "Study", color_token="category-1")
    work = cat(client, "Work", color_token="category-2", icon="code")
    mk_event(client, f"{DAY}T08:00:00Z", f"{DAY}T09:00:00Z", category_id=study["id"])
    mk_event(client, f"{DAY}T10:00:00Z", f"{DAY}T11:00:00Z", title="Plain")
    t = mk_task(client, title="Slides", category_id=work["id"], deadline_at=f"{DAY}T18:00:00Z")
    assert mk_session(client, t["id"], f"{DAY}T12:00:00Z", f"{DAY}T13:00:00Z").status_code == 201
    items = {(i["kind"], i["title"]): i for i in feed(client)}
    assert (
        items[("event", "Lecture")]["category_color"],
        items[("event", "Lecture")]["category_icon"],
    ) == ("category-1", "book")
    assert items[("event", "Plain")]["category_color"] is None
    assert items[("event", "Plain")]["category_icon"] is None
    for kind in ("work_session", "deadline"):
        assert items[(kind, "Slides")]["category_color"] == "category-2"
        assert items[(kind, "Slides")]["category_icon"] == "code"
    # recolor: the feed follows at once
    client.patch(f"{P}/categories/{study['id']}", json={"color_token": "category-5"})
    lecture = next(i for i in feed(client) if i["title"] == "Lecture")
    assert lecture["category_color"] == "category-5"


def test_delete_can_move_items_to_another_category(client):
    old, new = cat(client, "Old"), cat(client, "New")
    t = mk_task(client, title="T", category_id=old["id"])
    ev = mk_event(client, f"{DAY}T08:00:00Z", f"{DAY}T09:00:00Z", category_id=old["id"])
    same = client.delete(f"{P}/categories/{old['id']}?confirm=true&move_to={old['id']}")
    assert same.status_code == 422
    missing = client.delete(f"{P}/categories/{old['id']}?confirm=true&move_to=nope")
    assert missing.status_code == 404
    assert client.get(f"{P}/categories/{old['id']}").status_code == 200  # nothing changed
    r = client.delete(f"{P}/categories/{old['id']}?confirm=true&move_to={new['id']}")
    assert r.status_code == 204, r.text
    task = client.get(f"{P}/tasks/{t['id']}").json()
    event = client.get(f"{P}/events/{ev['id']}").json()
    assert (task["category_id"], task["category"]) == (new["id"], "New")
    assert (event["category_id"], event["category"]) == (new["id"], "New")


def test_asta_event_suggestion_category_and_a_deleted_guess(client):
    work = cat(client, "Work")
    gone = cat(client, "Gone")
    client.delete(f"{P}/categories/{gone['id']}?confirm=true")
    r = client.post(f"{P}/imports/text", json={"text": "Send the report by 2026-06-15\n"})
    assert r.status_code in (200, 201), r.text
    item = client.get(f"{P}/inbox").json()["items"][0]
    # a guess naming a deleted category leaves the task uncategorized (no stray plain label)
    client.patch(f"{P}/inbox/{item['id']}", json={"payload": {"category": "Gone"}})
    made = client.post(f"{P}/inbox/{item['id']}/approve").json()
    t = client.get(f"{P}/tasks/{made['created_id']}").json()
    assert (t["category_id"], t["category"]) == (None, None)
    # an event suggestion can carry a category too
    r = client.post(f"{P}/imports/text", json={"text": "Team meeting\n"})
    item = next(
        i for i in client.get(f"{P}/inbox").json()["items"] if i["status"] == "pending_review"
    )
    payload = {
        "title": "Team meeting",
        "start_at": f"{DAY}T08:00:00Z",
        "end_at": f"{DAY}T09:00:00Z",
        "category": "work",
    }
    r = client.patch(
        f"{P}/inbox/{item['id']}", json={"classification": "event", "payload": payload}
    )
    assert r.status_code == 200, r.text
    made = client.post(f"{P}/inbox/{item['id']}/approve").json()
    ev = client.get(f"{P}/events/{made['created_id']}").json()
    assert (ev["category_id"], ev["category"]) == (work["id"], "Work")
