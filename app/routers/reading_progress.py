from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.permissions import require_roles
from app.models.curriculum import Book, Page, Subject
from app.models.family import StudentProfile
from app.models.reading_progress import ReadingProgress
from app.models.user import User
from app.schemas.reading_progress import ReadingProgressRead, ReadingProgressSave

router = APIRouter(prefix="/reading-progress", tags=["Reading Progress"])

DB = Annotated[Session, Depends(get_db)]
Student = Annotated[User, Depends(require_roles("student"))]


@router.put(
    "/{book_id}",
    response_model=ReadingProgressRead,
)
def save_reading_progress(
    book_id: UUID,
    payload: ReadingProgressSave,
    db: DB,
    student: Student,
):
    book = db.get(Book, book_id)

    if book is None:
        raise HTTPException(status_code=404, detail="Book not found.")

    profile = db.get(StudentProfile, student.id)
    subject = db.get(Subject, book.subject_id)
    if (
        not book.published
        or profile is None
        or subject is None
        or subject.grade_id != profile.grade_id
    ):
        raise HTTPException(status_code=404, detail="Book not found.")
    page = db.scalar(
        select(Page).where(Page.book_id == book_id, Page.page_no == payload.page_no)
    )
    if page is None:
        raise HTTPException(status_code=404, detail="Page not found in this book.")

    dialect = db.get_bind().dialect.name
    insert_fn = sqlite_insert if dialect == "sqlite" else pg_insert

    statement = insert_fn(ReadingProgress).values(
        student_id=student.id,
        book_id=book_id,
        page_no=payload.page_no,
        time_spent_seconds=payload.time_spent_seconds,
        last_read_at=func.now(),
        updated_at=func.now(),
    )

    statement = statement.on_conflict_do_update(
        index_elements=["student_id", "book_id"],
        set_={
            "page_no": statement.excluded.page_no,
            "time_spent_seconds": statement.excluded.time_spent_seconds,
            "last_read_at": func.now(),
            "updated_at": func.now(),
        },
    ).returning(ReadingProgress)

    progress = db.scalar(statement)
    db.commit()

    return progress


@router.get(
    "/{book_id}",
    response_model=ReadingProgressRead,
)
def get_reading_progress(
    book_id: UUID,
    db: DB,
    student: Student,
):
    book = db.get(Book, book_id)
    if book is None:
        raise HTTPException(status_code=404, detail="Book not found.")

    profile = db.get(StudentProfile, student.id)
    subject = db.get(Subject, book.subject_id)

    if (
        not book.published
        or profile is None
        or subject is None
        or subject.grade_id != profile.grade_id
    ):
        raise HTTPException(status_code=404, detail="Book not found.")

    progress = db.scalar(
        select(ReadingProgress).where(
            ReadingProgress.student_id == student.id,
            ReadingProgress.book_id == book_id,
        )
    )

    if progress is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reading progress not found.",
        )

    return progress
