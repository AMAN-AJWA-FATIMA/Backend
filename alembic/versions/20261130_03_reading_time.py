"""Add cumulative time spent to reading progress.

Revision ID: 20261130_03
Revises: 20261130_02
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "20261130_03"
down_revision: Union[str, None] = "20261130_02"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "reading_progress",
        sa.Column(
            "time_spent_seconds",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("reading_progress", "time_spent_seconds")
