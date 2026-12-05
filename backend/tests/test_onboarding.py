from util import P

from app.services import onboarding as svc


def test_hardware_endpoint_shape_and_no_identifiers(client):
    r = client.get(f"{P}/system/hardware")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"os_family", "os_release", "cpu_cores", "ram_gb", "recommendation"}
    assert body["cpu_cores"] >= 1
    assert body["ram_gb"] is None or body["ram_gb"] > 0
    import getpass
    import platform

    text = r.text.lower()
    assert getpass.getuser().lower() not in text
    assert platform.node().lower() not in text


def test_requires_auth(raw_client):
    assert raw_client.get(f"{P}/system/hardware").status_code == 401


def test_tiers_follow_ai_models_doc():
    assert svc.tier_for(None) == "lite"
    assert svc.tier_for(8.0) == "lite"
    assert svc.tier_for(15.3) == "standard"
    assert svc.tier_for(64.0) == "standard"


def test_recommendation_uses_benchmarked_default_and_pull_commands(monkeypatch):
    hw = svc.Hardware("Windows", "11", 16, 15.3)
    rec = svc.recommendation(hw)
    names = {m["name"] for m in rec["models"]}
    assert names == {"qwen3.5:4b-q4_K_M", "bge-m3"}
    assert all(m["pull_command"] == f"ollama pull {m['name']}" for m in rec["models"])
    assert rec["total_download_gb"] == 4.5
    lite = svc.recommendation(svc.Hardware("Linux", "6", 4, 8.0))
    assert {m["name"] for m in lite["models"]} == {"qwen3.5:2b-q4_K_M", "qwen3-embedding:0.6b"}


def test_endpoint_never_starts_a_download(client, monkeypatch):
    import subprocess

    def boom(*a, **k):
        raise AssertionError("no process may be started")

    monkeypatch.setattr(subprocess, "Popen", boom)
    assert client.get(f"{P}/system/hardware").status_code == 200
