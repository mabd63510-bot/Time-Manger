"""preferred time of day

Revision ID: 0003_scheduling_prefs
Revises: 0002_categories_reminders
"""

from alembic import op
import sqlalchemy as sa


revision = "0003_scheduling_prefs"
down_revision = "0002_categories_reminders"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_preferences",
        sa.Column(
            "preferred_time_of_day", sa.String(length=12), nullable=False, server_default="any"
        ),
    )


def downgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch:
        batch.drop_column("preferred_time_of_day")
