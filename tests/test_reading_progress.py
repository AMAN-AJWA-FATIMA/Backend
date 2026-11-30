from uuid import uuid4

from app.dependencies.authentication import get_current_user
from app.models.curriculum import Book, Grade, Subject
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
    db_session.commit()

    return book


def create_student(db_session, student_id):
    student = User(
        id=student_id,
        full_name=f"Student {student_id}",
        email=f"student{student_id}@example.com",
        role="student",
    )
    db_session.add(student)
    db_session.commit()
    return student


def test_student_can_save_reading_progress(client, db_session):
    book = create_book(db_session)
    create_student(db_session, 1)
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
    book = create_book(db_session)
    create_student(db_session, 1)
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
    book = create_book(db_session)
    create_student(db_session, 1)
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
    book = create_book(db_session)
    create_student(db_session, 1)
    create_student(db_session, 2)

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
    create_student(db_session, 1)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{uuid4()}",
        json={"page_no": 3, "time_spent_seconds": 45},
    )

    assert response.status_code == 404


def test_missing_progress_returns_404(client, db_session):
    book = create_book(db_session)
    create_student(db_session, 1)
    set_student(client, 1)

    response = client.get(f"/reading-progress/{book.id}")

    assert response.status_code == 404


def test_invalid_page_number_is_rejected(client, db_session):
    book = create_book(db_session)
    create_student(db_session, 1)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 0, "time_spent_seconds": 30},
    )

    assert response.status_code == 422


def test_negative_reading_time_is_rejected(client, db_session):
    book = create_book(db_session)
    create_student(db_session, 1)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 3, "time_spent_seconds": -1},
    )

    assert response.status_code == 422


def test_reading_time_defaults_to_zero(client, db_session):
    book = create_book(db_session)
    create_student(db_session, 1)
    set_student(client, 1)

    response = client.put(
        f"/reading-progress/{book.id}",
        json={"page_no": 3},
    )

    assert response.status_code == 200
    assert response.json()["time_spent_seconds"] == 0


def test_non_student_cannot_access_reading_progress(client, db_session):
    book = create_book(db_session)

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
