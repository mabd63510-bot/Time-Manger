"""checkin_answers: the user's answer about one past occurrence of an event

Revision ID: 0009_checkin_answers
Revises: 0008_event_status
"""

from alembic import op
import sqlalchemy as sa


revision = "0009_checkin_answers"
down_revision = "0008_event_status"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "checkin_answers",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "event_id",
            sa.String(length=36),
            sa.ForeignKey("calendar_events.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("occurrence_start", sa.DateTime(), nullable=False),
        sa.Column("answer", sa.String(length=12), nullable=False),
        sa.UniqueConstraint(
            "workspace_id", "event_id", "occurrence_start", name="uq_checkin_occurrence"
        ),
    )
    op.create_index("ix_checkin_answers_workspace_id", "checkin_answers", ["workspace_id"])
    op.create_index("ix_checkin_answers_event_id", "checkin_answers", ["event_id"])


def downgrade() -> None:
    op.drop_index("ix_checkin_answers_event_id", table_name="checkin_answers")
    op.drop_index("ix_checkin_answers_workspace_id", table_name="checkin_answers")
    op.drop_table("checkin_answers")
