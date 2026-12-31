"""Add grade registration visibility."""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "20261231_01"
down_revision: Union[str, None] = "20261227_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "grades",
        sa.Column(
            "available_for_registration",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )


def downgrade() -> None:
    op.drop_column("grades", "available_for_registration")
