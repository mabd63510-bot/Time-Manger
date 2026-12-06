"""calendar_events.status: events can be canceled and restored

Revision ID: 0008_event_status
Revises: 0007_calendar_feeds
"""

from alembic import op
import sqlalchemy as sa


revision = "0008_event_status"
down_revision = "0007_calendar_feeds"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("calendar_events") as batch:
        batch.add_column(
            sa.Column("status", sa.String(length=12), nullable=False, server_default="scheduled")
        )


def downgrade() -> None:
    with op.batch_alter_table("calendar_events") as batch:
        batch.drop_column("status")
