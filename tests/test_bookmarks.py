from uuid import uuid4

from app.dependencies.authentication import get_current_user
from app.models.bookmark import Bookmark
from app.models.curriculum import Book, Chapter, Grade, Page, Subject
from app.models.family import StudentProfile
from app.models.user import User


def set_student(client, student_id):
    def override_current_user():
        return User(
            id=student_id,
            full_name=f"Student {student_id}",
            email=f"student{student_id}@example.com",
            role="student",
        )

    client.app.dependency_overrides[get_current_user] = override_current_user


def create_book_with_page(db_session, page_no=1):
    grade = Grade(name=f"Grade {uuid4()}")
    db_session.add(grade)
    db_session.flush()

    subject = Subject(grade_id=grade.id, name=f"Subject {uuid4()}")
    db_session.add(subject)
    db_session.flush()

    book = Book(
        subject_id=subject.id,
        title=f"Test Book {uuid4()}",
        published=True,
    )
    db_session.add(book)
    db_session.flush()

    chapter = Chapter(
        book_id=book.id,
        chapter_no=1,
        title="Test Chapter",
    )
    db_session.add(chapter)
    db_session.flush()

    page = Page(
        book_id=book.id,
        chapter_id=chapter.id,
        page_no=page_no,
    )
    db_session.add(page)
    db_session.commit()

    return book, page, grade.id


def create_student(db_session, student_id, grade_id):
    student = User(
        id=student_id,
        full_name=f"Student {student_id}",
        email=f"student{student_id}@example.com",
        role="student",
    )
    db_session.add(student)
    db_session.flush()

    profile = StudentProfile(
        user_id=student_id,
        name=f"Student {student_id}",
        grade_id=grade_id,
    )
    db_session.add(profile)
    db_session.commit()
    return student


def test_student_can_add_bookmark(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    assert response.status_code == 201, response.text
    data = response.json()
    assert data["book_id"] == str(book.id)
    assert data["page_no"] == page.page_no
    assert data["id"]


def test_duplicate_bookmark_does_not_create_duplicate(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    first = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )
    second = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    assert first.status_code == 201
    assert second.status_code == 201
    assert first.json()["id"] == second.json()["id"]
    assert db_session.query(Bookmark).count() == 1


def test_student_can_list_own_bookmarks(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    response = client.get("/bookmarks")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["page_no"] == page.page_no


def test_student_can_remove_bookmark(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    saved = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )
    bookmark_id = saved.json()["id"]

    response = client.delete(f"/bookmarks/{bookmark_id}")

    assert response.status_code == 204
    assert db_session.query(Bookmark).count() == 0


def test_student_cannot_remove_another_students_bookmark(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    create_student(db_session, 1, grade_id)
    create_student(db_session, 2, grade_id)

    set_student(client, 1)
    saved = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    set_student(client, 2)
    response = client.delete(f"/bookmarks/{saved.json()['id']}")

    assert response.status_code == 404
    assert db_session.query(Bookmark).count() == 1


def test_student_cannot_see_other_students_bookmarks(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    create_student(db_session, 1, grade_id)
    create_student(db_session, 2, grade_id)

    set_student(client, 1)
    client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    set_student(client, 2)
    response = client.get("/bookmarks")

    assert response.status_code == 200
    assert response.json() == []


def test_bookmark_requires_existing_book_and_page(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    missing_book = client.post(
        "/bookmarks",
        json={"book_id": str(uuid4()), "page_no": 1},
    )
    assert missing_book.status_code == 404

    missing_page = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": 999},
    )
    assert missing_page.status_code == 404


def test_parent_cannot_use_bookmark_endpoints(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)

    def override_parent():
        return User(
            id=1,
            full_name="Parent",
            email="parent@example.com",
            role="parent",
        )

    client.app.dependency_overrides[get_current_user] = override_parent

    response = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    assert response.status_code == 403


def test_student_cannot_bookmark_unpublished_book(client, db_session):
    book, page, grade_id = create_book_with_page(db_session)
    book.published = False
    db_session.commit()

    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    assert response.status_code == 404


def test_student_cannot_bookmark_another_grades_book(client, db_session):
    book, page, _ = create_book_with_page(db_session)

    other_grade = Grade(name=f"Other Grade {uuid4()}")
    db_session.add(other_grade)
    db_session.commit()

    create_student(db_session, 1, other_grade.id)
    set_student(client, 1)

    response = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    assert response.status_code == 404


def test_student_without_profile_cannot_create_bookmark(client, db_session):
    book, page, _ = create_book_with_page(db_session)

    student = User(
        id=1,
        full_name="Student 1",
        email="student1@example.com",
        role="student",
    )
    db_session.add(student)
    db_session.commit()

    set_student(client, 1)

    response = client.post(
        "/bookmarks",
        json={"book_id": str(book.id), "page_no": page.page_no},
    )

    assert response.status_code == 404
