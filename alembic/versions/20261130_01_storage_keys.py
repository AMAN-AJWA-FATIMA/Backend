"""Add object storage keys to books and pages.

Revision ID: 20261130_01
Revises: 20261127_01
"""

import sqlalchemy as sa

from alembic import op

revision = "20261130_01"
down_revision = "20261127_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "books",
        sa.Column(
            "pdf_storage_key",
            sa.String(length=1024),
            nullable=True,
        ),
    )

    op.add_column(
        "pages",
        sa.Column(
            "image_storage_key",
            sa.String(length=1024),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("pages", "image_storage_key")
    op.drop_column("books", "pdf_storage_key")
