from uuid import UUID, uuid4

import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.dependencies.authentication import get_current_user
from app.models.curriculum import Book
from app.models.family import FamilyLink, StudentProfile
from app.models.user import User
from app.routers import storage as storage_router
from app.services import object_storage as object_storage_module
from app.services.object_storage import ObjectStorage, ObjectStorageError


class FakeStorage:
    def __init__(self):
        self.uploads = []
        self.signed_urls = []
        self.deletions = []
        self.fail_upload = False
        self.fail_signed_url = False
        self.fail_delete = False

    def upload_file(self, file_bytes, object_key, content_type):
        if self.fail_upload:
            raise ObjectStorageError("Simulated upload failure.")

        self.uploads.append(
            {
                "file_bytes": file_bytes,
                "object_key": object_key,
                "content_type": content_type,
            }
        )

    def generate_signed_url(self, object_key, expires_seconds=None):
        if self.fail_signed_url:
            raise ObjectStorageError("Simulated signed URL failure.")

        self.signed_urls.append(object_key)
        return f"https://storage.example.com/{object_key}?signed=test"

    def delete_file(self, object_key):
        if self.fail_delete:
            raise ObjectStorageError("Simulated delete failure.")

        self.deletions.append(object_key)


def set_role(client, role):
    def override_current_user():
        return User(
            id=1,
            full_name="Storage Test User",
            email=f"{role}@storage-test.example",
            role=role,
        )

    client.app.dependency_overrides[get_current_user] = override_current_user


def create_hierarchy(client, published=True):
    set_role(client, "admin")

    grade_response = client.post(
        "/curriculum/admin/grades",
        json={"name": f"Storage Grade {uuid4()}"},
    )
    assert grade_response.status_code == 201, grade_response.text
    grade = grade_response.json()

    subject_response = client.post(
        "/curriculum/admin/subjects",
        json={
            "grade_id": grade["id"],
            "name": f"Storage Subject {uuid4()}",
        },
    )
    assert subject_response.status_code == 201, subject_response.text
    subject = subject_response.json()

    book_response = client.post(
        "/curriculum/admin/books",
        json={
            "subject_id": subject["id"],
            "title": f"Storage Book {uuid4()}",
            "published": published,
        },
    )
    assert book_response.status_code == 201, book_response.text
    book = book_response.json()

    chapter_response = client.post(
        "/curriculum/admin/chapters",
        json={
            "book_id": book["id"],
            "chapter_no": 1,
            "title": "Storage Test Chapter",
        },
    )
    assert chapter_response.status_code == 201, chapter_response.text
    chapter = chapter_response.json()

    page_response = client.post(
        "/curriculum/admin/pages",
        json={
            "book_id": book["id"],
            "chapter_id": chapter["id"],
            "page_no": 1,
            "text": "Storage test page",
        },
    )
    assert page_response.status_code == 201, page_response.text
    page = page_response.json()

    return {
        "grade": grade,
        "subject": subject,
        "book": book,
        "chapter": chapter,
        "page": page,
    }


def assign_student_grade(db_session, hierarchy):
    db_session.add(
        StudentProfile(
            user_id=1,
            name="Storage Test Student",
            grade_id=UUID(hierarchy["grade"]["id"]),
        )
    )
    db_session.commit()


@pytest.fixture
def fake_storage(monkeypatch):
    storage = FakeStorage()
    monkeypatch.setattr(storage_router, "get_storage", lambda: storage)
    return storage


# -------------------------------------------------------------------
# PDF uploads
# -------------------------------------------------------------------


def test_admin_can_upload_book_pdf(client, db_session, fake_storage):
    hierarchy = create_hierarchy(client)
    book_id = hierarchy["book"]["id"]

    set_role(client, "admin")

    pdf_content = b"%PDF-1.7 test PDF content"

    response = client.post(
        f"/storage/books/{book_id}/pdf",
        files={
            "file": (
                "book.pdf",
                pdf_content,
                "application/pdf",
            )
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["message"] == "PDF uploaded successfully."

    assert len(fake_storage.uploads) == 1
    upload = fake_storage.uploads[0]

    assert upload["file_bytes"] == pdf_content
    assert upload["content_type"] == "application/pdf"
    assert upload["object_key"].startswith(f"books/{book_id}/pdf/")
    assert upload["object_key"].endswith(".pdf")

    book = db_session.query(Book).filter(Book.id == UUID(book_id)).first()
    assert book.pdf_storage_key == upload["object_key"]


def test_student_cannot_upload_pdf(client, fake_storage):
    hierarchy = create_hierarchy(client)
    set_role(client, "student")

    response = client.post(
        f"/storage/books/{hierarchy['book']['id']}/pdf",
        files={
            "file": (
                "book.pdf",
                b"%PDF-1.7 test",
                "application/pdf",
            )
        },
    )

    assert response.status_code == 403
    assert fake_storage.uploads == []


def test_pdf_upload_rejects_wrong_content_type(client, fake_storage):
    hierarchy = create_hierarchy(client)
    set_role(client, "admin")

    response = client.post(
        f"/storage/books/{hierarchy['book']['id']}/pdf",
        files={
            "file": (
                "book.txt",
                b"plain text",
                "text/plain",
            )
        },
    )

    assert response.status_code == 415
    assert fake_storage.uploads == []


def test_pdf_upload_rejects_invalid_pdf_signature(client, fake_storage):
    hierarchy = create_hierarchy(client)
    set_role(client, "admin")

    response = client.post(
        f"/storage/books/{hierarchy['book']['id']}/pdf",
        files={
            "file": (
                "book.pdf",
                b"this is not a PDF",
                "application/pdf",
            )
        },
    )

    assert response.status_code == 400
    assert fake_storage.uploads == []


def test_pdf_upload_rejects_oversized_file(
    client,
    fake_storage,
    monkeypatch,
):
    hierarchy = create_hierarchy(client)
    set_role(client, "admin")

    monkeypatch.setattr(storage_router, "MAX_PDF_SIZE", 10)

    response = client.post(
        f"/storage/books/{hierarchy['book']['id']}/pdf",
        files={
            "file": (
                "book.pdf",
                b"%PDF-1.7 " + b"x" * 20,
                "application/pdf",
            )
        },
    )

    assert response.status_code == 413
    assert fake_storage.uploads == []


def test_pdf_upload_returns_503_when_storage_fails(
    client,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    set_role(client, "admin")
    fake_storage.fail_upload = True

    response = client.post(
        f"/storage/books/{hierarchy['book']['id']}/pdf",
        files={
            "file": (
                "book.pdf",
                b"%PDF-1.7 test",
                "application/pdf",
            )
        },
    )

    assert response.status_code == 503


# -------------------------------------------------------------------
# PDF signed URLs and access control
# -------------------------------------------------------------------


def test_student_can_get_signed_url_for_published_book(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client, published=True)
    book_id = hierarchy["book"]["id"]

    book = db_session.query(Book).filter(Book.id == UUID(book_id)).first()
    book.pdf_storage_key = "books/test/pdf/book.pdf"
    db_session.commit()

    assign_student_grade(db_session, hierarchy)

    set_role(client, "student")

    response = client.get(f"/storage/books/{book_id}/pdf")

    assert response.status_code == 200
    assert response.json()["url"].startswith("https://storage.example.com/")
    assert response.json()["expires_in"] == (
        storage_router.settings.storage_signed_url_expire_seconds
    )
    assert fake_storage.signed_urls == ["books/test/pdf/book.pdf"]


def test_local_pdf_signed_url_uses_https_base_url(
    client,
    db_session,
    fake_storage,
    monkeypatch,
):
    hierarchy = create_hierarchy(client, published=True)
    book_id = hierarchy["book"]["id"]

    book = db_session.query(Book).filter(Book.id == UUID(book_id)).first()
    book.pdf_storage_key = "books/test/pdf/book.pdf"
    db_session.commit()

    assign_student_grade(db_session, hierarchy)
    set_role(client, "student")

    client.base_url = "https://localhost"
    monkeypatch.setattr(
        fake_storage,
        "generate_signed_url",
        lambda object_key, expires_seconds=None: "/storage/files/test-token",
    )

    response = client.get(f"/storage/books/{book_id}/pdf")

    assert response.status_code == 200
    assert response.json()["url"] == ("https://localhost/storage/files/test-token")


def test_student_cannot_get_signed_url_for_another_grade_book(
    client, db_session, fake_storage
):
    own = create_hierarchy(client, published=True)
    other = create_hierarchy(client, published=True)
    assign_student_grade(db_session, own)
    set_role(client, "student")

    response = client.get(f"/storage/books/{other['book']['id']}/pdf")

    assert response.status_code == 403
    assert fake_storage.signed_urls == []


def test_student_cannot_get_signed_url_for_unpublished_book(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client, published=False)
    book_id = hierarchy["book"]["id"]

    book = db_session.query(Book).filter(Book.id == UUID(book_id)).first()
    book.pdf_storage_key = "books/test/private.pdf"
    db_session.commit()

    assign_student_grade(db_session, hierarchy)

    set_role(client, "student")

    response = client.get(f"/storage/books/{book_id}/pdf")

    assert response.status_code == 403
    assert fake_storage.signed_urls == []


def test_pdf_signed_url_returns_404_when_no_pdf_exists(client, db_session):
    hierarchy = create_hierarchy(client)
    assign_student_grade(db_session, hierarchy)

    set_role(client, "student")

    response = client.get(f"/storage/books/{hierarchy['book']['id']}/pdf")

    assert response.status_code == 404


def test_pdf_signed_url_returns_503_when_storage_fails(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    book_id = hierarchy["book"]["id"]

    book = db_session.query(Book).filter(Book.id == UUID(book_id)).first()
    book.pdf_storage_key = "books/test/pdf/book.pdf"
    db_session.commit()

    assign_student_grade(db_session, hierarchy)

    set_role(client, "student")
    fake_storage.fail_signed_url = True

    response = client.get(f"/storage/books/{book_id}/pdf")

    assert response.status_code == 503


# -------------------------------------------------------------------
# PDF deletion
# -------------------------------------------------------------------


def test_admin_can_delete_book_pdf(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    book_id = hierarchy["book"]["id"]

    book = db_session.query(Book).filter(Book.id == UUID(book_id)).first()
    book.pdf_storage_key = "books/test/pdf/book.pdf"
    db_session.commit()

    set_role(client, "admin")

    response = client.delete(f"/storage/books/{book_id}/pdf")

    assert response.status_code == 200
    assert response.json()["message"] == "PDF deleted successfully."
    assert fake_storage.deletions == ["books/test/pdf/book.pdf"]

    db_session.refresh(book)
    assert book.pdf_storage_key is None


def test_student_cannot_delete_book_pdf(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    book_id = hierarchy["book"]["id"]

    book = db_session.query(Book).filter(Book.id == UUID(book_id)).first()
    book.pdf_storage_key = "books/test/pdf/book.pdf"
    db_session.commit()

    set_role(client, "student")

    response = client.delete(f"/storage/books/{book_id}/pdf")

    assert response.status_code == 403
    assert fake_storage.deletions == []


# -------------------------------------------------------------------
# Page image upload
# -------------------------------------------------------------------


def test_admin_can_upload_page_png(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    page_id = hierarchy["page"]["id"]

    set_role(client, "admin")

    png_content = b"\x89PNG\r\n\x1a\n" + b"test PNG content"

    response = client.post(
        f"/storage/pages/{page_id}/image",
        files={
            "file": (
                "page.png",
                png_content,
                "image/png",
            )
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["message"] == "Page image uploaded successfully."

    upload = fake_storage.uploads[0]
    assert upload["file_bytes"] == png_content
    assert upload["content_type"] == "image/png"
    assert upload["object_key"].endswith(".png")

    from app.models.curriculum import Page

    page = db_session.query(Page).filter(Page.id == UUID(page_id)).first()
    assert page.image_storage_key == upload["object_key"]


def test_page_image_upload_rejects_invalid_signature(
    client,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    set_role(client, "admin")

    response = client.post(
        f"/storage/pages/{hierarchy['page']['id']}/image",
        files={
            "file": (
                "page.png",
                b"not a PNG image",
                "image/png",
            )
        },
    )

    assert response.status_code == 400
    assert fake_storage.uploads == []


def test_page_image_upload_rejects_unsupported_type(
    client,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    set_role(client, "admin")

    response = client.post(
        f"/storage/pages/{hierarchy['page']['id']}/image",
        files={
            "file": (
                "page.gif",
                b"GIF89a",
                "image/gif",
            )
        },
    )

    assert response.status_code == 415
    assert fake_storage.uploads == []


# -------------------------------------------------------------------
# Page image signed URLs and deletion
# -------------------------------------------------------------------


def test_student_can_get_signed_url_for_published_page(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client, published=True)
    page_id = hierarchy["page"]["id"]

    from app.models.curriculum import Page

    page = db_session.query(Page).filter(Page.id == UUID(page_id)).first()
    page.image_storage_key = "books/test/pages/page.png"
    db_session.commit()

    assign_student_grade(db_session, hierarchy)

    set_role(client, "student")

    response = client.get(f"/storage/pages/{page_id}/image")

    assert response.status_code == 200
    assert response.json()["url"].startswith("https://storage.example.com/")
    assert response.json()["expires_in"] == (
        storage_router.settings.storage_signed_url_expire_seconds
    )
    assert fake_storage.signed_urls == ["books/test/pages/page.png"]


def test_local_page_image_signed_url_uses_https_base_url(
    client,
    db_session,
    fake_storage,
    monkeypatch,
):
    hierarchy = create_hierarchy(client, published=True)
    page_id = hierarchy["page"]["id"]

    from app.models.curriculum import Page

    page = db_session.query(Page).filter(Page.id == UUID(page_id)).first()
    page.image_storage_key = "books/test/pages/page.png"
    db_session.commit()

    assign_student_grade(db_session, hierarchy)
    set_role(client, "student")

    client.base_url = "https://localhost"
    monkeypatch.setattr(
        fake_storage,
        "generate_signed_url",
        lambda object_key, expires_seconds=None: "/storage/files/test-token",
    )

    response = client.get(f"/storage/pages/{page_id}/image")

    assert response.status_code == 200
    assert response.json()["url"] == ("https://localhost/storage/files/test-token")


def test_student_cannot_get_unpublished_page_image(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client, published=False)
    page_id = hierarchy["page"]["id"]

    from app.models.curriculum import Page

    page = db_session.query(Page).filter(Page.id == UUID(page_id)).first()
    page.image_storage_key = "books/test/private/page.png"
    db_session.commit()

    assign_student_grade(db_session, hierarchy)

    set_role(client, "student")

    response = client.get(f"/storage/pages/{page_id}/image")

    assert response.status_code == 403
    assert fake_storage.signed_urls == []


def test_admin_can_delete_page_image(
    client,
    db_session,
    fake_storage,
):
    hierarchy = create_hierarchy(client)
    page_id = hierarchy["page"]["id"]

    from app.models.curriculum import Page

    page = db_session.query(Page).filter(Page.id == UUID(page_id)).first()
    page.image_storage_key = "books/test/pages/page.png"
    db_session.commit()

    set_role(client, "admin")

    response = client.delete(f"/storage/pages/{page_id}/image")

    assert response.status_code == 200
    assert fake_storage.deletions == ["books/test/pages/page.png"]

    db_session.refresh(page)
    assert page.image_storage_key is None


# -------------------------------------------------------------------
# Missing resources
# -------------------------------------------------------------------


def test_storage_returns_404_for_unknown_book(client):
    set_role(client, "admin")

    response = client.get(f"/storage/books/{uuid4()}/pdf")

    assert response.status_code == 404


def test_storage_returns_404_for_unknown_page(client):
    set_role(client, "admin")

    response = client.get(f"/storage/pages/{uuid4()}/image")

    assert response.status_code == 404


class FakeS3Client:
    def __init__(self):
        self.presign_calls = []

    def generate_presigned_url(
        self,
        ClientMethod,
        Params,
        ExpiresIn,
    ):
        self.presign_calls.append(
            {
                "ClientMethod": ClientMethod,
                "Params": Params,
                "ExpiresIn": ExpiresIn,
            }
        )
        return "https://mock-storage.example.com/signed"


def test_object_storage_initializes_cloudflare_r2(monkeypatch):
    fake_client = FakeS3Client()
    captured = {}

    def fake_boto_client(*args, **kwargs):
        captured["args"] = args
        captured["kwargs"] = kwargs
        return fake_client

    monkeypatch.setattr(
        object_storage_module.boto3,
        "client",
        fake_boto_client,
    )

    monkeypatch.setattr(settings, "storage_provider", "r2")
    monkeypatch.setattr(settings, "r2_account_id", "test-account")
    monkeypatch.setattr(settings, "r2_endpoint_url", "")
    monkeypatch.setattr(settings, "r2_access_key_id", "test-access")
    monkeypatch.setattr(
        settings,
        "r2_secret_access_key",
        SecretStr("test-secret"),
    )
    monkeypatch.setattr(settings, "r2_bucket_name", "test-r2-bucket")
    monkeypatch.setattr(settings, "storage_bucket_name", "")

    storage = ObjectStorage()

    assert storage.bucket_name == "test-r2-bucket"
    assert captured["args"] == ("s3",)
    assert captured["kwargs"]["endpoint_url"] == (
        "https://test-account.r2.cloudflarestorage.com"
    )
    assert captured["kwargs"]["region_name"] == "auto"
    assert captured["kwargs"]["aws_access_key_id"] == "test-access"


def test_object_storage_initializes_backblaze_b2(monkeypatch):
    fake_client = FakeS3Client()
    captured = {}

    def fake_boto_client(*args, **kwargs):
        captured["args"] = args
        captured["kwargs"] = kwargs
        return fake_client

    monkeypatch.setattr(
        object_storage_module.boto3,
        "client",
        fake_boto_client,
    )

    monkeypatch.setattr(settings, "storage_provider", "b2")
    monkeypatch.setattr(
        settings,
        "b2_endpoint_url",
        "https://s3.us-west-004.backblazeb2.com",
    )
    monkeypatch.setattr(settings, "b2_region", "us-west-004")
    monkeypatch.setattr(settings, "b2_access_key_id", "b2-test-access")
    monkeypatch.setattr(
        settings,
        "b2_secret_access_key",
        SecretStr("b2-test-secret"),
    )
    monkeypatch.setattr(settings, "b2_bucket_name", "test-b2-bucket")
    monkeypatch.setattr(settings, "storage_bucket_name", "")

    storage = ObjectStorage()

    assert storage.bucket_name == "test-b2-bucket"
    assert captured["kwargs"]["endpoint_url"] == (
        "https://s3.us-west-004.backblazeb2.com"
    )
    assert captured["kwargs"]["region_name"] == "us-west-004"
    assert captured["kwargs"]["aws_access_key_id"] == "b2-test-access"


def test_object_storage_generates_signed_url_with_expiry(
    monkeypatch,
):
    fake_client = FakeS3Client()

    monkeypatch.setattr(
        object_storage_module.boto3,
        "client",
        lambda *args, **kwargs: fake_client,
    )

    monkeypatch.setattr(settings, "storage_provider", "r2")
    monkeypatch.setattr(settings, "r2_account_id", "test-account")
    monkeypatch.setattr(settings, "r2_endpoint_url", "https://r2.example.com")
    monkeypatch.setattr(settings, "r2_access_key_id", "test-access")
    monkeypatch.setattr(
        settings,
        "r2_secret_access_key",
        SecretStr("test-secret"),
    )
    monkeypatch.setattr(settings, "r2_bucket_name", "test-bucket")
    monkeypatch.setattr(settings, "storage_bucket_name", "")

    storage = ObjectStorage()

    url = storage.generate_signed_url(
        "books/test/book.pdf",
        expires_seconds=120,
    )

    assert url == "https://mock-storage.example.com/signed"
    assert fake_client.presign_calls == [
        {
            "ClientMethod": "get_object",
            "Params": {
                "Bucket": "test-bucket",
                "Key": "books/test/book.pdf",
            },
            "ExpiresIn": 120,
        }
    ]


def test_local_storage_upload_and_download(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "storage_provider", "local")
    monkeypatch.setattr(settings, "files_directory", str(tmp_path))
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("test-secret"))

    storage = ObjectStorage()
    key = "books/test/pages/test.png"
    content = b"test image content"

    storage.upload_file(content, key, "image/png")
    url = storage.generate_signed_url(key)
    token = url.rsplit("/", 1)[-1]

    assert storage.get_file_path(token).read_bytes() == content

    storage.delete_file(key)
    assert not (tmp_path / key).exists()


def test_local_storage_rejects_expired_link(tmp_path, monkeypatch):
    import app.services.object_storage as storage_module

    monkeypatch.setattr(settings, "storage_provider", "local")
    monkeypatch.setattr(settings, "files_directory", str(tmp_path))
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("test-secret"))
    monkeypatch.setattr(storage_module.time, "time", lambda: 1000)

    storage = ObjectStorage()
    storage.upload_file(b"test", "test.txt", "text/plain")
    url = storage.generate_signed_url("test.txt", expires_seconds=10)
    token = url.rsplit("/", 1)[-1]

    monkeypatch.setattr(storage_module.time, "time", lambda: 1011)

    with pytest.raises(ObjectStorageError, match="expired"):
        storage.get_file_path(token)


def test_local_storage_rejects_tampered_link(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "storage_provider", "local")
    monkeypatch.setattr(settings, "files_directory", str(tmp_path))
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("test-secret"))

    storage = ObjectStorage()
    storage.upload_file(b"test", "test.txt", "text/plain")
    url = storage.generate_signed_url("test.txt")
    token = url.rsplit("/", 1)[-1]

    tampered_token = ("A" if token[0] != "A" else "B") + token[1:]

    with pytest.raises(ObjectStorageError):
        storage.get_file_path(tampered_token)


def test_local_storage_rejects_path_traversal(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "storage_provider", "local")
    monkeypatch.setattr(settings, "files_directory", str(tmp_path))

    storage = ObjectStorage()

    with pytest.raises(ObjectStorageError):
        storage.upload_file(b"test", "../outside.txt", "text/plain")


def test_parent_can_get_signed_url_for_linked_students_book(
    client, db_session, fake_storage
):
    hierarchy = create_hierarchy(client, published=True)
    book = (
        db_session.query(Book).filter(Book.id == UUID(hierarchy["book"]["id"])).first()
    )
    book.pdf_storage_key = "books/linked-child/pdf/book.pdf"
    db_session.add(
        StudentProfile(
            user_id=2,
            name="Linked Student",
            grade_id=UUID(hierarchy["grade"]["id"]),
        )
    )
    db_session.add(FamilyLink(parent_id=1, student_id=2))
    db_session.commit()
    set_role(client, "parent")

    response = client.get(f"/storage/books/{hierarchy['book']['id']}/pdf?student_id=2")

    assert response.status_code == 200, response.text
    assert fake_storage.signed_urls == ["books/linked-child/pdf/book.pdf"]
