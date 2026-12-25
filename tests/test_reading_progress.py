from uuid import uuid4

from app.dependencies.authentication import get_current_user
from app.models.curriculum import Book, Chapter, Grade, Page, Subject
from app.models.family import StudentProfile
from app.models.reading_progress import ReadingProgress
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


def create_book(db_session):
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

    for page_no in (3, 5, 7, 10, 12):
        db_session.add(
            Page(
                book_id=book.id,
                chapter_id=chapter.id,
                page_no=page_no,
            )
        )

    db_session.commit()
    return book, grade.id


def create_student(db_session, student_id, grade_id):
    student = User(
        id=student_id,
        full_name=f"Student {student_id}",
        email=f"student{student_id}@example.com",
        role="student",
    )
    db_session.add(student)
    db_session.flush()

    db_session.add(
        StudentProfile(
            user_id=student_id,
            name=f"Student {student_id}",
            grade_id=grade_id,
        )
    )
    db_session.commit()
    return student


def test_student_can_save_reading_progress(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 5, "time_spent_seconds": 120},
    )

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["book_id"] == str(book.id)
    assert data["page_no"] == 5
    assert data["time_spent_seconds"] == 120
    assert data["last_read_at"]


def test_repeated_saves_update_existing_progress(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    first = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 5, "time_spent_seconds": 30},
    )
    second = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 10, "time_spent_seconds": 60},
    )

    assert first.status_code == 200, first.text
    assert second.status_code == 200, second.text
    assert second.json()["page_no"] == 10
    assert second.json()["time_spent_seconds"] == 60

    records = (
        db_session.query(ReadingProgress).filter_by(student_id=1, book_id=book.id).all()
    )
    assert len(records) == 1
    assert records[0].page_no == 10
    assert records[0].time_spent_seconds == 60


def test_student_can_retrieve_last_read_progress(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 12, "time_spent_seconds": 300},
    )

    response = client.get(f"/reading-progress/{book.id}")

    assert response.status_code == 200
    assert response.json()["page_no"] == 12
    assert response.json()["time_spent_seconds"] == 300


def test_student_cannot_access_another_students_progress(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    create_student(db_session, 2, grade_id)

    set_student(client, 1)
    saved = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 7, "time_spent_seconds": 90},
    )
    assert saved.status_code == 200

    set_student(client, 2)
    response = client.get(f"/reading-progress/{book.id}")

    assert response.status_code == 404


def test_missing_book_returns_404(client, db_session):
    grade = Grade(name=f"Grade {uuid4()}")
    db_session.add(grade)
    db_session.commit()

    create_student(db_session, 1, grade.id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{uuid4()}",
        json={"page_no": 3, "time_spent_seconds": 45},
    )

    assert response.status_code == 404


def test_missing_progress_returns_404(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.get(f"/reading-progress/{book.id}")

    assert response.status_code == 404


def test_invalid_page_number_is_rejected(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 0, "time_spent_seconds": 30},
    )

    assert response.status_code == 422


def test_negative_reading_time_is_rejected(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 3, "time_spent_seconds": -1},
    )

    assert response.status_code == 422


def test_reading_time_defaults_to_zero(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 3},
    )

    assert response.status_code == 200
    assert response.json()["time_spent_seconds"] == 0


def test_non_student_cannot_access_reading_progress(client, db_session):
    book, grade_id = create_book(db_session)

    def override_parent():
        return User(
            id=1,
            full_name="Parent",
            email="parent@example.com",
            role="parent",
        )

    client.app.dependency_overrides[get_current_user] = override_parent

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 3, "time_spent_seconds": 30},
    )

    assert response.status_code == 403


def test_student_cannot_save_progress_for_unpublished_book(client, db_session):
    book, grade_id = create_book(db_session)
    book.published = False
    db_session.commit()

    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 5, "time_spent_seconds": 60},
    )

    assert response.status_code == 404


def test_student_cannot_save_progress_for_another_grades_book(client, db_session):
    book, _ = create_book(db_session)

    other_grade = Grade(name=f"Other Grade {uuid4()}")
    db_session.add(other_grade)
    db_session.commit()

    create_student(db_session, 1, other_grade.id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 5, "time_spent_seconds": 60},
    )

    assert response.status_code == 404


def test_student_without_profile_cannot_save_reading_progress(client, db_session):
    book, _ = create_book(db_session)

    student = User(
        id=1,
        full_name="Student 1",
        email="student1@example.com",
        role="student",
    )
    db_session.add(student)
    db_session.commit()

    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 5, "time_spent_seconds": 60},
    )

    assert response.status_code == 404


def test_progress_rejects_nonexistent_page(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 4, "time_spent_seconds": 30},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Page not found in this book."


def test_progress_rejects_reading_time_over_one_day(client, db_session):
    book, grade_id = create_book(db_session)
    create_student(db_session, 1, grade_id)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 5, "time_spent_seconds": 86401},
    )

    assert response.status_code == 422
