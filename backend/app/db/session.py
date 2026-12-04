"""Engine creation (WAL, foreign keys) and programmatic Alembic migrations."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Connection, Engine, create_engine, event

BACKEND_DIR = Path(__file__).resolve().parents[2]
MIGRATIONS_DIR = BACKEND_DIR / "app" / "migrations"


def make_engine(db_path: Path) -> Engine:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(f"sqlite:///{db_path.as_posix()}", hide_parameters=True)

    @event.listens_for(engine, "connect")
    def _pragmas(dbapi_conn, _record):  # noqa: ANN001, ANN202
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA secure_delete=ON")
        cur.execute("PRAGMA synchronous=NORMAL")
        cur.execute("PRAGMA busy_timeout=5000")
        cur.close()

    return engine


def alembic_config() -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(MIGRATIONS_DIR))
    return cfg


def _fk_pragma(conn: Connection, value: str) -> None:
    cur = conn.connection.cursor()  # DBAPI level: does not start a SQLAlchemy transaction
    cur.execute(f"PRAGMA foreign_keys={value}")
    cur.close()


def _migrate(engine: Engine, action: str, revision: str) -> None:
    """Run Alembic with foreign keys off (SQLite table rebuilds), then verify integrity.

    Dropping or rebuilding a parent table with enforcement on would fire ON DELETE CASCADE and
    destroy child rows, so enforcement is disabled for the duration and ``foreign_key_check``
    must come back clean before the transaction commits.
    """
    cfg = alembic_config()
    with engine.connect() as conn:
        _fk_pragma(conn, "OFF")  # a no-op inside a transaction, so set it before anything else
        try:
            with conn.begin():
                cfg.attributes["connection"] = conn
                getattr(command, action)(cfg, revision)
                violations = conn.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
                if violations:
                    raise RuntimeError(f"Migration left {len(violations)} foreign key violations")
        finally:
            _fk_pragma(conn, "ON")


def run_migrations(engine: Engine, revision: str = "head") -> None:
    _migrate(engine, "upgrade", revision)


def run_downgrade(engine: Engine, revision: str = "base") -> None:
    _migrate(engine, "downgrade", revision)


def head_revision() -> str:
    """The schema version this build expects (Alembic head)."""
    from alembic.script import ScriptDirectory

    head = ScriptDirectory.from_config(alembic_config()).get_current_head()
    assert head is not None
    return head
