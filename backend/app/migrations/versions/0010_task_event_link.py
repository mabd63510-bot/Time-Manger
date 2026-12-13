"""tasks.event_id: link a task to the calendar event it gets you ready for; link defaults

Revision ID: 0010_task_event_link
Revises: 0009_checkin_answers
"""

from alembic import op
import sqlalchemy as sa


revision = "0010_task_event_link"
down_revision = "0009_checkin_answers"
branch_labels = None
depends_on = None

PREFS = (
    ("link_deadline_before_event", sa.Boolean(), "1"),
    ("link_deadline_minutes", sa.Integer(), "60"),
    ("link_remind", sa.Boolean(), "1"),
    ("link_remind_minutes", sa.Integer(), "1440"),
    ("link_take_category", sa.Boolean(), "1"),
)


def upgrade() -> None:
    with op.batch_alter_table("tasks") as batch:
        batch.add_column(sa.Column("event_id", sa.String(length=36), nullable=True))
        batch.add_column(sa.Column("event_occurrence_start", sa.DateTime(), nullable=True))
        batch.create_foreign_key(
            "fk_tasks_event_id", "calendar_events", ["event_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_index("ix_tasks_event_id", ["event_id"])
    with op.batch_alter_table("user_preferences") as batch:
        for name, type_, default in PREFS:
            batch.add_column(sa.Column(name, type_, nullable=False, server_default=default))


def downgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch:
        for name, _, _ in PREFS:
            batch.drop_column(name)
    with op.batch_alter_table("tasks") as batch:
        batch.drop_index("ix_tasks_event_id")
        batch.drop_column("event_occurrence_start")
        batch.drop_column("event_id")
