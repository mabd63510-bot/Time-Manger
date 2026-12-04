import json
import sqlite3

import pytest

from app.ai.memory import SqliteMemoryStore, estimate_tokens, fts_query


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:", check_same_thread=False)
    yield c
    c.close()


def vec_embedder(mapping):
    def embed(texts):
        return [mapping(t) for t in texts]

    return embed


def test_add_get_list_update_delete(conn):
    s = SqliteMemoryStore(conn)
    a = s.add(kind="preference", text="I prefer studying in the evening", source="chat")
    b = s.add(kind="pattern", text="Mornings are for gym", origin="asta")
    assert s.get(a.id).text.startswith("I prefer")
    assert {i.id for i in s.list()} == {a.id, b.id}
    assert [i.id for i in s.list(kind="pattern")] == [b.id]
    up = s.update(a.id, text="I prefer studying at night")
    assert up.text.endswith("night")
    assert s.search("night")[0].id == a.id and s.search("evening") == []  # index re-synced
    assert s.delete(a.id) is True and s.delete(a.id) is False
    assert s.search("night") == [] and s.get(a.id) is None
    assert s.update("missing", text="x") is None


def test_validation(conn):
    s = SqliteMemoryStore(conn)
    with pytest.raises(ValueError):
        s.add(kind="nope", text="x")
    with pytest.raises(ValueError):
        s.add(kind="preference", text="  ")
    with pytest.raises(ValueError):
        s.add(kind="preference", text="x" * 2001)
    with pytest.raises(ValueError):
        s.add(kind="preference", text="x", origin="hacker")


def test_keyword_search_hebrew_arabic_english(conn):
    s = SqliteMemoryStore(conn)
    he = s.add(kind="preference", text="אני מעדיף ללמוד בערב")
    ar = s.add(kind="preference", text="أفضل الدراسة في المساء")
    en = s.add(kind="duration_history", text="Statistics homework usually takes 90 minutes")
    assert s.search("ללמוד")[0].id == he.id
    assert s.search("الدراسة")[0].id == ar.id
    assert s.search("homework minutes")[0].id == en.id
    assert s.search("") == [] and s.search('"*()') == []  # hostile FTS syntax is neutralized


def test_fts_query_sanitizes():
    assert fts_query("a AND (b) NEAR c*") is not None
    assert '"' not in fts_query('he said "hi"').replace('"he"', "").replace('"said"*', "").replace(
        '"hi"', ""
    )
    assert fts_query("***") is None


def test_token_budget_and_k_limit_results(conn):
    s = SqliteMemoryStore(conn)
    for i in range(10):
        s.add(kind="pattern", text=f"study session note number {i} " + "word " * 30)
    assert len(s.search("study", k=3, token_budget=10_000)) == 3
    one_cost = estimate_tokens(s.list()[0].text)
    assert len(s.search("study", k=10, token_budget=one_cost * 2 + 1)) == 2
    assert s.search("study", k=10, token_budget=1) == []


def test_kind_filter(conn):
    s = SqliteMemoryStore(conn)
    s.add(kind="preference", text="tea in the evening")
    s.add(kind="pattern", text="tea breaks help")
    got = s.search("tea", kinds=["pattern"])
    assert [i.kind for i in got] == ["pattern"]


def test_export_json_and_markdown_exclude_embeddings(conn):
    s = SqliteMemoryStore(conn, embedder=lambda t: [[1.0, 0.0] for _ in t])
    s.add(kind="preference", text="עברית", source="chat")
    data = json.loads(s.export())
    assert data[0]["text"] == "עברית" and "embedding" not in data[0]
    assert "עברית" in s.export(fmt="markdown")


def test_delete_all_and_by_kind(conn):
    s = SqliteMemoryStore(conn)
    s.add(kind="preference", text="a one")
    s.add(kind="pattern", text="b two")
    assert s.delete_all(kind="pattern") == 1 and len(s.list()) == 1
    assert s.delete_all() == 1 and s.list() == [] and s.search("one") == []


def test_embeddings_enable_cross_lingual_retrieval(conn):
    axes = {"evening": [1.0, 0.0, 0.0], "ערב": [1.0, 0.1, 0.0], "gym": [0.0, 1.0, 0.0]}

    def emb(t):
        for k, v in axes.items():
            if k in t:
                return v
        return [0.0, 0.0, 1.0]

    s = SqliteMemoryStore(conn, embedder=vec_embedder(emb))
    ev = s.add(kind="preference", text="I like the evening")
    s.add(kind="pattern", text="gym time")
    assert s.get(ev.id).has_embedding
    # No shared keyword between the Hebrew query and the English memory: only vectors can match.
    got = s.search("ערב")
    assert [i.id for i in got] == [ev.id]


def test_embedder_failure_falls_back_to_keywords(conn):
    def boom(texts):
        raise RuntimeError("ollama down")

    s = SqliteMemoryStore(conn, embedder=boom)
    m = s.add(kind="preference", text="deep work before noon")
    assert not m.has_embedding
    assert s.search("noon")[0].id == m.id


def test_update_reembeds_and_dimension_mismatch_is_ignored(conn):
    calls = []

    def emb(texts):
        calls.append(texts)
        return [[1.0, 0.0] for _ in texts]

    s = SqliteMemoryStore(conn, embedder=emb)
    m = s.add(kind="preference", text="alpha")
    s.update(m.id, text="beta")
    assert len(calls) == 2
    s._embedder = lambda texts: [[1.0, 0.0, 0.0] for _ in texts]  # different dimension
    assert s.search("zzzz") == []
