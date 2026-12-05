"""Write the OpenAPI schema to packages/contracts/openapi.json (no server is started).

Usage (from backend/): uv run python scripts/export_openapi.py
"""

import json
import sys
import tempfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

OUT = BACKEND.parent / "packages" / "contracts" / "openapi.json"


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        # The API creates (and locks down) its data directory itself, so give it a new sub-folder.
        app = create_app(Settings(data_dir=Path(tmp) / "data"))
        schema = app.openapi()
        # create_app opens the SQLite engine lazily; release it before the temp dir is removed.
        app.state.engine.dispose()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(schema, indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
