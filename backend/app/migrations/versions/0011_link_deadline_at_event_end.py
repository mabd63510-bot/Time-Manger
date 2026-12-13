"""A task linked to an event is due when the event ends (new default); "before it starts" stays

Revision ID: 0011_link_deadline_end
Revises: 0010_task_event_link
"""

from alembic import op
import sqlalchemy as sa


revision = "0011_link_deadline_end"
down_revision = "0010_task_event_link"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch:
        batch.add_column(
            sa.Column(
                "link_deadline_anchor", sa.String(length=8), nullable=False, server_default="end"
            )
        )
        batch.alter_column("link_deadline_minutes", server_default="0")
    # Settings still at the old default (1 hour before the start) move to the new default
    # (when the event ends). Anyone who picked another time keeps it, counted from the start.
    op.execute(
        "UPDATE user_preferences SET link_deadline_minutes = 0 WHERE link_deadline_minutes = 60"
    )
    op.execute(
        "UPDATE user_preferences SET link_deadline_anchor = 'start' WHERE link_deadline_minutes <> 0"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE user_preferences SET link_deadline_minutes = 60 WHERE link_deadline_anchor = 'end'"
    )
    with op.batch_alter_table("user_preferences") as batch:
        batch.alter_column("link_deadline_minutes", server_default="60")
        batch.drop_column("link_deadline_anchor")
