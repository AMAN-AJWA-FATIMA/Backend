"""Per-gesture avatar images, local model downloads and message emotions.

Adds:
  * avatars.gesture_asset_keys / avatars.mouth_anchor
  * ai_model_configs download tracking columns
  * avatar_messages.emotion
  * indexes for the "is_active" lookups used by students
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "20261217_01"
down_revision: Union[str, None] = "20261216_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("avatars", sa.Column("gesture_asset_keys", sa.JSON(), nullable=True))
    op.add_column("avatars", sa.Column("mouth_anchor", sa.JSON(), nullable=True))
    op.create_index("ix_avatars_is_active", "avatars", ["is_active"])

    op.add_column(
        "ai_model_configs",
        sa.Column("download_url", sa.String(2048), nullable=True),
    )
    op.add_column(
        "ai_model_configs",
        sa.Column("expected_sha256", sa.String(64), nullable=True),
    )
    op.add_column(
        "ai_model_configs",
        sa.Column(
            "downloaded_bytes",
            sa.BigInteger(),
            server_default="0",
            nullable=False,
        ),
    )
    op.add_column(
        "ai_model_configs",
        sa.Column("total_bytes", sa.BigInteger(), nullable=True),
    )
    op.add_column(
        "ai_model_configs",
        sa.Column("download_error", sa.Text(), nullable=True),
    )
    op.create_index(
        "ix_ai_model_configs_is_active", "ai_model_configs", ["is_active"]
    )

    op.add_column(
        "avatar_messages",
        sa.Column("emotion", sa.String(20), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("avatar_messages", "emotion")

    op.drop_index("ix_ai_model_configs_is_active", table_name="ai_model_configs")
    op.drop_column("ai_model_configs", "download_error")
    op.drop_column("ai_model_configs", "total_bytes")
    op.drop_column("ai_model_configs", "downloaded_bytes")
    op.drop_column("ai_model_configs", "expected_sha256")
    op.drop_column("ai_model_configs", "download_url")

    op.drop_index("ix_avatars_is_active", table_name="avatars")
    op.drop_column("avatars", "mouth_anchor")
    op.drop_column("avatars", "gesture_asset_keys")
