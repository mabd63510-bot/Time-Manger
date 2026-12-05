from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.clock import FixedClock
from app.config import Settings
from app.main import create_app

NOW = datetime(2026, 6, 10, 12, 0, tzinfo=UTC)  # a Wednesday


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(NOW)


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(data_dir=tmp_path / "data", enforce_acl=False, secret_backend="memory")


def auth_headers(app) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {app.state.session_token}",
        "X-Time-Manger-Client": "web",
    }


def make_client(settings: Settings, clock: FixedClock) -> TestClient:
    app = create_app(settings, clock)
    return TestClient(app, base_url="http://127.0.0.1:8000", headers=auth_headers(app))


@pytest.fixture
def client(settings, clock):
    with make_client(settings, clock) as c:
        yield c


@pytest.fixture
def raw_client(settings, clock):
    """Client without auth headers."""
    app = create_app(settings, clock)
    with TestClient(app, base_url="http://127.0.0.1:8000") as c:
        yield c
