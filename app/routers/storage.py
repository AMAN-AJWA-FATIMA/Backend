import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.dependencies.authentication import get_current_user
from app.dependencies.family_access import verify_parent_student_access
from app.dependencies.permissions import require_roles
from app.models.curriculum import Book, Page, Subject
from app.models.family import StudentProfile
from app.models.user import User
from app.services.object_storage import ObjectStorage, ObjectStorageError

router = APIRouter(prefix="/storage", tags=["Storage"])

MAX_PDF_SIZE = 50 * 1024 * 1024
MAX_IMAGE_SIZE = 10 * 1024 * 1024

ALLOWED_IMAGES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


def get_storage() -> ObjectStorage:
    try:
        return ObjectStorage()
    except ObjectStorageError as exc:
        raise HTTPException(
            status_code=503,
            detail="Object storage is not configured.",
        ) from exc


def get_book_or_404(db: Session, book_id: uuid.UUID) -> Book:
    book = db.query(Book).filter(Book.id == book_id).first()

    if book is None:
        raise HTTPException(status_code=404, detail="Book not found.")

    return book


def get_page_or_404(db: Session, page_id: uuid.UUID) -> Page:
    page = db.query(Page).filter(Page.id == page_id).first()

    if page is None:
        raise HTTPException(status_code=404, detail="Page not found.")

    return page


def ensure_book_access(
    db: Session, book: Book, user: User, student_id: int | None = None
) -> None:
    if user.role == "admin":
        return

    if not book.published:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this book.",
        )

    if user.role == "student":
        if student_id is not None and student_id != user.id:
            raise HTTPException(
                status_code=403,
                detail="You do not have access to this book.",
            )
        target_student_id = user.id
    elif user.role == "parent" and student_id is not None:
        verify_parent_student_access(db, user.id, student_id)
        target_student_id = student_id
    else:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this book.",
        )

    profile = db.get(StudentProfile, target_student_id)
    subject = db.get(Subject, book.subject_id)
    if profile is None or subject is None or subject.grade_id != profile.grade_id:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this book.",
        )


def handle_storage_error() -> HTTPException:
    return HTTPException(
        status_code=503,
        detail="Object storage operation failed.",
    )


@router.post("/books/{book_id}/pdf")
def upload_book_pdf(
    book_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    book = get_book_or_404(db, book_id)

    if file.content_type != "application/pdf":
        raise HTTPException(
            status_code=415,
            detail="Only PDF files are allowed.",
        )

    file_bytes = file.file.read(MAX_PDF_SIZE + 1)

    if len(file_bytes) > MAX_PDF_SIZE:
        raise HTTPException(
            status_code=413,
            detail="PDF exceeds the 50 MB limit.",
        )

    if not file_bytes.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=400,
            detail="Invalid PDF file.",
        )

    storage_key = f"books/{book.id}/pdf/{uuid.uuid4()}.pdf"
    storage = get_storage()

    try:
        storage.upload_file(
            file_bytes=file_bytes,
            object_key=storage_key,
            content_type="application/pdf",
        )
    except ObjectStorageError as exc:
        raise handle_storage_error() from exc

    old_key = book.pdf_storage_key
    book.pdf_storage_key = storage_key

    try:
        db.commit()
    except Exception:
        db.rollback()

        try:
            storage.delete_file(storage_key)
        except ObjectStorageError:
            pass

        raise

    if old_key:
        try:
            storage.delete_file(old_key)
        except ObjectStorageError:
            # The new PDF is already saved. The old private object
            # may need cleanup if remote deletion fails.
            pass

    return {
        "message": "PDF uploaded successfully.",
        "book_id": str(book.id),
        "storage_key": storage_key,
    }


@router.get("/books/{book_id}/pdf")
def get_book_pdf_url(
    book_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    student_id: int | None = Query(None, ge=1),
):
    book = get_book_or_404(db, book_id)
    ensure_book_access(db, book, user, student_id)

    if not book.pdf_storage_key:
        raise HTTPException(
            status_code=404,
            detail="PDF is not available.",
        )

    storage = get_storage()

    try:
        signed_url = storage.generate_signed_url(book.pdf_storage_key)
    except ObjectStorageError as exc:
        raise handle_storage_error() from exc

    return {
        "book_id": str(book.id),
        "url": signed_url
        if signed_url.startswith(("http://", "https://"))
        else str(request.base_url).rstrip("/") + signed_url,
        "expires_in": settings.storage_signed_url_expire_seconds,
    }


@router.delete("/books/{book_id}/pdf")
def delete_book_pdf(
    book_id: uuid.UUID,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    book = get_book_or_404(db, book_id)

    if not book.pdf_storage_key:
        raise HTTPException(
            status_code=404,
            detail="PDF is not available.",
        )

    storage = get_storage()
    old_key = book.pdf_storage_key

    # Clear the DB reference first. If remote deletion fails, the object
    # remains private but is no longer referenced by the application.
    book.pdf_storage_key = None

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    try:
        storage.delete_file(old_key)
    except ObjectStorageError as exc:
        raise handle_storage_error() from exc

    return {
        "message": "PDF deleted successfully.",
        "book_id": str(book.id),
    }


@router.post("/pages/{page_id}/image")
def upload_page_image(
    page_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    page = get_page_or_404(db, page_id)

    if file.content_type not in ALLOWED_IMAGES:
        raise HTTPException(
            status_code=415,
            detail="Only JPEG, PNG, and WebP images are allowed.",
        )

    file_bytes = file.file.read(MAX_IMAGE_SIZE + 1)

    if len(file_bytes) > MAX_IMAGE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image exceeds the 10 MB limit.",
        )

    signatures = {
        "image/jpeg": file_bytes.startswith(b"\xff\xd8\xff"),
        "image/png": file_bytes.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": (
            len(file_bytes) >= 12
            and file_bytes.startswith(b"RIFF")
            and file_bytes[8:12] == b"WEBP"
        ),
    }

    if not signatures[file.content_type]:
        raise HTTPException(
            status_code=400,
            detail="Image content does not match its declared type.",
        )

    extension = ALLOWED_IMAGES[file.content_type]

    storage_key = (
        f"books/{page.book_id}/pages/{page.page_no}/{uuid.uuid4()}.{extension}"
    )

    storage = get_storage()

    try:
        storage.upload_file(
            file_bytes=file_bytes,
            object_key=storage_key,
            content_type=file.content_type,
        )
    except ObjectStorageError as exc:
        raise handle_storage_error() from exc

    old_key = page.image_storage_key
    page.image_storage_key = storage_key

    try:
        db.commit()
    except Exception:
        db.rollback()

        try:
            storage.delete_file(storage_key)
        except ObjectStorageError:
            pass

        raise

    if old_key:
        try:
            storage.delete_file(old_key)
        except ObjectStorageError:
            pass

    return {
        "message": "Page image uploaded successfully.",
        "page_id": str(page.id),
        "storage_key": storage_key,
    }


@router.get("/pages/{page_id}/image")
def get_page_image_url(
    page_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    student_id: int | None = Query(None, ge=1),
):
    page = get_page_or_404(db, page_id)
    book = get_book_or_404(db, page.book_id)

    ensure_book_access(db, book, user, student_id)

    if not page.image_storage_key:
        raise HTTPException(
            status_code=404,
            detail="Page image is not available in object storage.",
        )

    storage = get_storage()

    try:
        signed_url = storage.generate_signed_url(page.image_storage_key)
    except ObjectStorageError as exc:
        raise handle_storage_error() from exc

    return {
        "page_id": str(page.id),
        "url": signed_url
        if signed_url.startswith(("http://", "https://"))
        else str(request.base_url).rstrip("/") + signed_url,
        "expires_in": settings.storage_signed_url_expire_seconds,
    }


@router.delete("/pages/{page_id}/image")
def delete_page_image(
    page_id: uuid.UUID,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    page = get_page_or_404(db, page_id)

    if not page.image_storage_key:
        raise HTTPException(
            status_code=404,
            detail="Page image is not available.",
        )

    storage = get_storage()
    old_key = page.image_storage_key

    page.image_storage_key = None

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    try:
        storage.delete_file(old_key)
    except ObjectStorageError as exc:
        raise handle_storage_error() from exc

    return {
        "message": "Page image deleted successfully.",
        "page_id": str(page.id),
    }


@router.get("/files/{token}", name="download_stored_file")
def download_stored_file(token: str):
    storage = get_storage()

    try:
        file_path = storage.get_file_path(token)
    except ObjectStorageError as exc:
        detail = str(exc)
        status_code = 410 if "expired" in detail.lower() else 404
        raise HTTPException(status_code=status_code, detail=detail) from exc

    return FileResponse(
        path=file_path,
        filename=file_path.name,
    )
