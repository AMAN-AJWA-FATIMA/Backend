"""Add student bookmarks.

Revision ID: 20261130_02
Revises: c3e11f5b79b2
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "20261130_02"
down_revision: Union[str, None] = "c3e11f5b79b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "bookmarks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("book_id", sa.Uuid(), nullable=False),
        sa.Column("page_no", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["student_id"],
            ["users.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["book_id"],
            ["books.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "student_id",
            "book_id",
            "page_no",
            name="uq_bookmarks_student_book_page",
        ),
    )
    op.create_index(
        "ix_bookmarks_student_id",
        "bookmarks",
        ["student_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_bookmarks_student_id", table_name="bookmarks")
    op.drop_table("bookmarks")
