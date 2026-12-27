"""Add shared PostgreSQL rate-limit storage."""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "20261227_01"
down_revision: Union[str, None] = "20261223_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "rate_limit_attempts",
        sa.Column("id", sa.BigInteger(), autoincrement=True, primary_key=True),
        sa.Column("endpoint", sa.String(length=100), nullable=False),
        sa.Column("client_ip", sa.String(length=45), nullable=False),
        sa.Column(
            "attempted_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )

    op.create_index(
        "ix_rate_limit_attempts_lookup",
        "rate_limit_attempts",
        ["endpoint", "client_ip", "attempted_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_rate_limit_attempts_lookup",
        table_name="rate_limit_attempts",
    )
    op.drop_table("rate_limit_attempts")
