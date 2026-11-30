"""add reading progress

Revision ID: c3e11f5b79b2
Revises: 20261130_01
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "c3e11f5b79b2"
down_revision: Union[str, None] = "20261130_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "reading_progress",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("book_id", sa.Uuid(), nullable=False),
        sa.Column("page_no", sa.Integer(), nullable=False),
        sa.Column(
            "last_read_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["book_id"], ["books.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "student_id",
            "book_id",
            name="uq_reading_progress_student_book",
        ),
    )
    op.create_index(
        "ix_reading_progress_student_id",
        "reading_progress",
        ["student_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_reading_progress_student_id", table_name="reading_progress")
    op.drop_table("reading_progress")
