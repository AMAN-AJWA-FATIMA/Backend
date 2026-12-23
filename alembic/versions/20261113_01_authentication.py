"""Add authentication fields and refresh token storage.

Revision ID: 20261113_01
Revises:
"""

import sqlalchemy as sa
from sqlalchemy import inspect

from alembic import op

revision = "20261113_01"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Preserve compatibility with the legacy Docker initialization SQL.
    # Native PostgreSQL installations may not have these tables yet.
    inspector = inspect(op.get_bind())

    if not inspector.has_table("users"):
        op.create_table(
            "users",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("full_name", sa.String(length=100), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(),
                server_default=sa.func.current_timestamp(),
                nullable=True,
            ),
            sa.UniqueConstraint("email", name="uq_users_email"),
        )

    inspector = inspect(op.get_bind())

    if not inspector.has_table("tasks"):
        op.create_table(
            "tasks",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column(
                "is_completed",
                sa.Boolean(),
                server_default=sa.text("false"),
                nullable=True,
            ),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(),
                server_default=sa.func.current_timestamp(),
                nullable=True,
            ),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_tasks_users"),
        )
        op.create_index("ix_tasks_user_id", "tasks", ["user_id"])

    # Add authentication fields to both newly created and legacy users tables.
    user_columns = {
        column["name"] for column in inspect(op.get_bind()).get_columns("users")
    }

    if "password_hash" not in user_columns:
        op.add_column(
            "users",
            sa.Column("password_hash", sa.String(length=255), nullable=True),
        )

    if "role" not in user_columns:
        op.add_column(
            "users",
            sa.Column(
                "role",
                sa.String(length=20),
                server_default="student",
                nullable=False,
            ),
        )

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint("token_hash", name="uq_refresh_tokens_token_hash"),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_refresh_tokens_user_id", table_name="refresh_tokens")
    op.drop_table("refresh_tokens")
    op.drop_column("users", "role")
    op.drop_column("users", "password_hash")
