"""Add timestamps to avatar sessions and case-insensitive user emails."""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "20261223_01"
down_revision: Union[str, None] = "20261217_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    duplicates = bind.execute(
        sa.text(
            "SELECT lower(email) FROM users "
            "GROUP BY lower(email) HAVING count(*) > 1 LIMIT 1"
        )
    ).first()
    if duplicates:
        raise RuntimeError(
            "Cannot create case-insensitive email uniqueness: duplicate emails exist "
            "when compared without case. Resolve these records before migrating."
        )

    op.add_column(
        "avatar_sessions",
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.add_column(
        "avatar_sessions",
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.execute("CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email))")


def downgrade() -> None:
    op.execute("DROP INDEX uq_users_email_lower")
    op.drop_column("avatar_sessions", "updated_at")
    op.drop_column("avatar_sessions", "created_at")
