"""Start the local API on 127.0.0.1 (``uv run python run.py``)."""

import multiprocessing
import sys

import uvicorn
from pydantic import ValidationError

from app.config import Settings
from app.main import create_app


def main() -> int:
    try:
        settings = Settings()
    except ValidationError as exc:
        print(f"Refusing to start: {exc.errors()[0]['msg']}", file=sys.stderr)
        return 2
    try:
        app = create_app(settings)
    except RuntimeError as exc:  # data directory permissions
        print(f"Refusing to start: {exc}", file=sys.stderr)
        return 2
    # access_log off: URLs can carry search terms; tokens/bodies are never logged.
    uvicorn.run(app, host=settings.host, port=settings.port, access_log=False, log_level="info")
    return 0


if __name__ == "__main__":
    multiprocessing.freeze_support()  # spawned import workers in a frozen build
    raise SystemExit(main())
