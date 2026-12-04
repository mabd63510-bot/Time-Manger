from util import P


def mk_note(client, **kw):
    r = client.post(f"{P}/notes", json={"title": "Untitled", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def ids(r):
    return [n["id"] for n in r.json()["items"]]


def test_crud(client):
    n = mk_note(
        client, title="Lecture 1", body="# Intro\nlimits", folder="calc", tags=["math", "math"]
    )
    assert n["tags"] == ["math"]
    assert client.get(f"{P}/notes/{n['id']}").json()["body"] == "# Intro\nlimits"
    r = client.patch(f"{P}/notes/{n['id']}", json={"title": "Lecture 01", "pinned": True})
    assert r.json()["title"] == "Lecture 01" and r.json()["pinned"] is True
    assert client.delete(f"{P}/notes/{n['id']}").status_code == 400
    assert client.delete(f"{P}/notes/{n['id']}?confirm=true").status_code == 204
    assert client.get(f"{P}/notes/{n['id']}").status_code == 404


def test_fts_search_english_prefix_and_reindex(client):
    a = mk_note(client, title="Chemistry", body="The periodic table and covalent bonds")
    b = mk_note(client, title="Shopping", body="milk and eggs")
    assert ids(client.get(f"{P}/notes", params={"q": "covalent"})) == [a["id"]]
    assert ids(client.get(f"{P}/notes", params={"q": "period"})) == [a["id"]]  # prefix
    assert ids(client.get(f"{P}/notes", params={"q": "chemistry bonds"})) == [a["id"]]  # AND
    r = client.get(f"{P}/notes", params={"q": "covalent"})
    assert "covalent" in r.json()["items"][0]["excerpt"]
    client.patch(f"{P}/notes/{a['id']}", json={"body": "ionic only"})
    assert ids(client.get(f"{P}/notes", params={"q": "covalent"})) == []
    assert ids(client.get(f"{P}/notes", params={"q": "ionic"})) == [a["id"]]
    client.delete(f"{P}/notes/{b['id']}?confirm=true")
    assert ids(client.get(f"{P}/notes", params={"q": "milk"})) == []


def test_fts_search_hebrew(client):
    a = mk_note(client, title="סיכום הרצאה", body="פגישה עם המרצה בנושא פרויקט הסיום")
    mk_note(client, title="קניות", body="חלב וביצים")
    assert ids(client.get(f"{P}/notes", params={"q": "פרויקט"})) == [a["id"]]
    assert ids(client.get(f"{P}/notes", params={"q": "פרוי"})) == [a["id"]]
    assert ids(client.get(f"{P}/notes", params={"q": "הרצאה"})) == [a["id"]]
    assert ids(client.get(f"{P}/notes", params={"q": "ספר"})) == []
    # known limitation: Hebrew prefixes (ה, ב, ל) are not stripped, so "הפרויקט" != "פרויקט"


def test_search_is_injection_safe(client):
    mk_note(client, body="plain text")
    for q in ['"', "*", 'a" OR "b', "NEAR(", "title:x", "-", "AND"]:
        r = client.get(f"{P}/notes", params={"q": q})
        assert r.status_code == 200, q
    assert client.get(f"{P}/notes", params={"q": "!!!"}).json()["items"] == []


def test_folders_tags_filters(client):
    a = mk_note(client, folder="work", tags=["x", "y"])
    mk_note(client, folder="home", tags=["y"], pinned=True)
    assert ids(client.get(f"{P}/notes", params={"folder": "work"})) == [a["id"]]
    assert len(ids(client.get(f"{P}/notes", params={"tag": "y"}))) == 2
    assert len(ids(client.get(f"{P}/notes", params={"pinned": "true"}))) == 1
    assert {f["name"]: f["count"] for f in client.get(f"{P}/notes/folders").json()} == {
        "work": 1, "home": 1,
    }  # fmt: skip
    assert {t["name"]: t["count"] for t in client.get(f"{P}/notes/tags").json()} == {"x": 1, "y": 2}


def test_note_body_not_in_audit_or_errors(client):
    n = mk_note(client, body="TOP-SECRET-BODY")
    audit = client.get(f"{P}/audit", params={"entity": "note", "entity_id": n["id"]}).text
    assert "TOP-SECRET-BODY" not in audit
    r = client.post(f"{P}/notes", json={"title": "", "body": "TOP-SECRET-BODY"})
    assert r.status_code == 422 and "TOP-SECRET-BODY" not in r.text
    assert client.post(f"{P}/notes", json={"title": "x", "tags": ["t"] * 21}).status_code == 422
