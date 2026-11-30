from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.permissions import require_roles
from app.models.bookmark import Bookmark
from app.models.curriculum import Book, Page
from app.models.user import User
from app.schemas.bookmark import BookmarkCreate, BookmarkRead

router = APIRouter(prefix="/bookmarks", tags=["Bookmarks"])

DB = Annotated[Session, Depends(get_db)]
Student = Annotated[User, Depends(require_roles("student"))]


@router.post(
    "",
    response_model=BookmarkRead,
    status_code=status.HTTP_201_CREATED,
)
def add_bookmark(
    payload: BookmarkCreate,
    db: DB,
    student: Student,
):
    book = db.get(Book, payload.book_id)

    if book is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found.",
        )

    page = db.scalar(
        select(Page).where(
            Page.book_id == payload.book_id,
            Page.page_no == payload.page_no,
        )
    )

    if page is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Page not found in this book.",
        )

    existing = db.scalar(
        select(Bookmark).where(
            Bookmark.student_id == student.id,
            Bookmark.book_id == payload.book_id,
            Bookmark.page_no == payload.page_no,
        )
    )

    if existing is not None:
        return existing

    bookmark = Bookmark(
        student_id=student.id,
        book_id=payload.book_id,
        page_no=payload.page_no,
    )

    db.add(bookmark)
    db.commit()
    db.refresh(bookmark)

    return bookmark


@router.get("", response_model=list[BookmarkRead])
def list_bookmarks(
    db: DB,
    student: Student,
):
    return db.scalars(
        select(Bookmark)
        .where(Bookmark.student_id == student.id)
        .order_by(Bookmark.created_at.desc())
    ).all()


@router.delete("/{bookmark_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_bookmark(
    bookmark_id: UUID,
    db: DB,
    student: Student,
):
    bookmark = db.scalar(
        select(Bookmark).where(
            Bookmark.id == bookmark_id,
            Bookmark.student_id == student.id,
        )
    )

    if bookmark is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bookmark not found.",
        )

    db.delete(bookmark)
    db.commit()

    return None
