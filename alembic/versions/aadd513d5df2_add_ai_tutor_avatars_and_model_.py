"""Add AI tutor avatars and model configurations.

Revision ID: aadd513d5df2
Revises: 20261130_03
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "aadd513d5df2"
down_revision: Union[str, None] = "20261130_03"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_model_configs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("provider", sa.String(50), nullable=False),
        sa.Column("model_name", sa.String(150), nullable=False),
        sa.Column("model_type", sa.String(20), nullable=False),
        sa.Column("endpoint_url", sa.String(2048), nullable=True),
        sa.Column("api_key_env", sa.String(100), nullable=True),
        sa.Column("local_model_path", sa.String(1024), nullable=True),
        sa.Column(
            "download_status",
            sa.String(30),
            server_default="not_required",
            nullable=False,
        ),
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default="false",
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "avatars",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("persona", sa.Text(), nullable=False),
        sa.Column("gestures", sa.JSON(), nullable=False),
        sa.Column("asset_storage_key", sa.String(1024), nullable=True),
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default="true",
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "avatar_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("avatar_id", sa.Uuid(), nullable=False),
        sa.Column("model_config_id", sa.Uuid(), nullable=True),
        sa.Column(
            "language",
            sa.String(20),
            server_default="English",
            nullable=False,
        ),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["avatar_id"], ["avatars.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["model_config_id"],
            ["ai_model_configs.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_index(
        "ix_avatar_sessions_user_id",
        "avatar_sessions",
        ["user_id"],
    )
    op.create_index(
        "ix_avatar_sessions_avatar_id",
        "avatar_sessions",
        ["avatar_id"],
    )
    op.create_index(
        "ix_avatar_sessions_model_config_id",
        "avatar_sessions",
        ["model_config_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_avatar_sessions_model_config_id",
        table_name="avatar_sessions",
    )
    op.drop_index(
        "ix_avatar_sessions_avatar_id",
        table_name="avatar_sessions",
    )
    op.drop_index(
        "ix_avatar_sessions_user_id",
        table_name="avatar_sessions",
    )
    op.drop_table("avatar_sessions")
    op.drop_table("avatars")
    op.drop_table("ai_model_configs")
