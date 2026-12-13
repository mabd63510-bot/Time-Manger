"""Categories get an order (position) and a first icon guessed from their name

Revision ID: 0012_category_order_icons
Revises: 0011_link_deadline_end
"""

import re

import sqlalchemy as sa
from alembic import op

revision = "0012_category_order_icons"
down_revision = "0011_link_deadline_end"
branch_labels = None
depends_on = None

# A frozen copy of app.services.categories.ICON_GUESSES as it was when this migration was written.
GUESSES = (
    ("briefcase", ("work", "job", "office", "business", "meeting", "עבודה", "משרד", "عمل", "شغل")),
    ("graduation-cap", ("university", "college", "degree", "אוניברסיטה", "תואר", "جامعة")),
    ("book", ("study", "studies", "school", "course", "lecture", "class", "homework", "exam",
              "learn", "לימוד", "שיעור", "קורס", "מבחן", "دراسة", "مدرسة", "درس")),
    ("dumbbell", ("gym", "sport", "workout", "fitness", "training", "run", "כושר", "ספורט",
                  "אימון", "رياضة", "تمرين")),
    ("code", ("code", "coding", "dev", "development", "programming", "automation", "software",
              "תכנות", "פיתוח", "برمجة")),
    ("users", ("family", "friends", "kids", "משפחה", "חברים", "ילדים", "عائلة", "أصدقاء")),
    ("house", ("home", "house", "chores", "בית", "منزل", "بيت")),
    ("heart", ("personal", "me", "self", "אישי", "شخصي")),
    ("shopping-cart", ("shop", "shopping", "groceries", "קניות", "تسوق")),
    ("plane", ("travel", "trip", "vacation", "holiday", "טיול", "חופשה", "سفر")),
    ("stethoscope", ("health", "doctor", "medical", "בריאות", "רופא", "صحة", "طبيب")),
    ("wallet", ("money", "finance", "bills", "budget", "כסף", "כספים", "مال", "فواتير")),
    ("music", ("music", "guitar", "piano", "מוזיקה", "موسيقى")),
)  # fmt: skip


def _guess(name: str) -> str:
    folded = name.strip().casefold()
    words = re.findall(r"\w+", folded)
    for icon, keys in GUESSES:
        for key in keys:
            if key.isascii():
                if any(w == key or (len(key) >= 4 and w.startswith(key)) for w in words):
                    return icon
            elif key in folded:
                return icon
    return "tag"


def upgrade() -> None:
    with op.batch_alter_table("categories") as batch:
        batch.add_column(sa.Column("position", sa.Integer(), nullable=False, server_default="0"))
    conn = op.get_bind()
    rows = conn.execute(
        sa.text("SELECT id, workspace_id, name, icon FROM categories ORDER BY workspace_id")
    ).fetchall()
    # Today's order is by name; keep it as the starting order, per workspace.
    by_ws: dict[str, list] = {}
    for row in rows:
        by_ws.setdefault(row.workspace_id, []).append(row)
    for cats in by_ws.values():
        cats.sort(key=lambda r: (r.name.casefold(), r.id))
        for pos, row in enumerate(cats, start=1):
            conn.execute(
                sa.text("UPDATE categories SET position = :p, icon = :i WHERE id = :id"),
                {"p": pos, "i": row.icon or _guess(row.name), "id": row.id},
            )


def downgrade() -> None:
    with op.batch_alter_table("categories") as batch:
        batch.drop_column("position")
