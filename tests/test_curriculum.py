from uuid import UUID, uuid4

import pytest

from app.dependencies.authentication import get_current_user, get_optional_current_user
from app.models.curriculum import Grade
from app.models.family import FamilyLink, StudentProfile
from app.models.user import User


def set_role(client, role):
    def override_current_user():
        return User(
            id=1,
            full_name="Curriculum Test User",
            email=f"{role}@example.com",
            role=role,
        )

    client.app.dependency_overrides[get_current_user] = override_current_user
    client.app.dependency_overrides[get_optional_current_user] = override_current_user


def create_record(client, resource, payload):
    response = client.post(
        f"/curriculum/admin/{resource}",
        json=payload,
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_hierarchy(client, published=True):
    """Create a complete grade-to-page hierarchy for tests."""
    set_role(client, "admin")

    grade = create_record(
        client,
        "grades",
        {"name": f"Grade {uuid4()}"},
    )

    subject = create_record(
        client,
        "subjects",
        {
            "grade_id": grade["id"],
            "name": f"Subject {uuid4()}",
        },
    )

    book = create_record(
        client,
        "books",
        {
            "subject_id": subject["id"],
            "title": f"Book {uuid4()}",
            "published": published,
        },
    )

    chapter = create_record(
        client,
        "chapters",
        {
            "book_id": book["id"],
            "chapter_no": 1,
            "title": "Test Chapter",
        },
    )

    page = create_record(
        client,
        "pages",
        {
            "book_id": book["id"],
            "chapter_id": chapter["id"],
            "page_no": 1,
            "text": "Test page content",
        },
    )

    return {
        "grade": grade,
        "subject": subject,
        "book": book,
        "chapter": chapter,
        "page": page,
    }


def test_student_can_list_only_assigned_grade(client, db_session):
    hierarchy = create_hierarchy(client, published=True)
    other_grade = create_record(client, "grades", {"name": f"Other Grade {uuid4()}"})
    db_session.add(
        StudentProfile(
            user_id=1,
            name="Test Student",
            grade_id=UUID(hierarchy["grade"]["id"]),
        )
    )
    db_session.commit()
    set_role(client, "student")

    response = client.get("/curriculum/grades")

    assert response.status_code == 200
    assert [item["id"] for item in response.json()["items"]] == [
        hierarchy["grade"]["id"]
    ]
    assert other_grade["id"] not in [item["id"] for item in response.json()["items"]]
    assert set(response.json()) == {
        "items",
        "total",
        "page",
        "page_size",
        "pages",
    }


def test_student_hierarchy_endpoints_use_same_pagination_format(client, db_session):
    records = create_hierarchy(client, published=True)
    grade = records["grade"]
    subject = records["subject"]
    book = records["book"]
    chapter = records["chapter"]

    db_session.add(
        StudentProfile(
            user_id=1,
            name="Test Student",
            grade_id=UUID(grade["id"]),
        )
    )
    db_session.commit()
    set_role(client, "student")

    endpoints = [
        "/curriculum/grades",
        f"/curriculum/grades/{grade['id']}/subjects",
        f"/curriculum/subjects/{subject['id']}/books",
        f"/curriculum/books/{book['id']}/chapters",
        f"/curriculum/chapters/{chapter['id']}/pages",
    ]

    expected_keys = {
        "items",
        "total",
        "page",
        "page_size",
        "pages",
    }

    for endpoint in endpoints:
        response = client.get(endpoint)

        assert response.status_code == 200, response.text
        assert set(response.json()) == expected_keys
        assert response.json()["page"] == 1
        assert response.json()["page_size"] == 20


def test_student_pagination_parameters_are_validated(client, db_session):
    hierarchy = create_hierarchy(client)
    db_session.add(
        StudentProfile(
            user_id=1,
            name="Test Student",
            grade_id=UUID(hierarchy["grade"]["id"]),
        )
    )
    db_session.commit()
    set_role(client, "student")
    invalid_page = client.get("/curriculum/grades?page=0")
    invalid_page_size = client.get("/curriculum/grades?page_size=101")

    assert invalid_page.status_code == 422
    assert invalid_page_size.status_code == 422


def test_student_cannot_access_admin_crud_operations(client):
    set_role(client, "student")
    record_id = str(uuid4())

    for resource in (
        "grades",
        "subjects",
        "books",
        "chapters",
        "pages",
        "topics",
    ):
        create_response = client.post(
            f"/curriculum/admin/{resource}",
            json={},
        )
        update_response = client.patch(
            f"/curriculum/admin/{resource}/{record_id}",
            json={"name": "Unauthorized"},
        )
        delete_response = client.delete(f"/curriculum/admin/{resource}/{record_id}")

        assert create_response.status_code == 403
        assert update_response.status_code == 403
        assert delete_response.status_code == 403


@pytest.mark.parametrize(
    ("resource", "payload_factory", "update_payload"),
    [
        (
            "grades",
            lambda h: {"name": f"New Grade {uuid4()}"},
            {"name": "Updated Grade"},
        ),
        (
            "subjects",
            lambda h: {
                "grade_id": h["grade"]["id"],
                "name": f"New Subject {uuid4()}",
            },
            {"name": "Updated Subject"},
        ),
        (
            "books",
            lambda h: {
                "subject_id": h["subject"]["id"],
                "title": f"New Book {uuid4()}",
                "published": False,
            },
            {"title": "Updated Book"},
        ),
        (
            "chapters",
            lambda h: {
                "book_id": h["book"]["id"],
                "chapter_no": 99,
                "title": "New Chapter",
            },
            {"title": "Updated Chapter"},
        ),
        (
            "pages",
            lambda h: {
                "book_id": h["book"]["id"],
                "chapter_id": h["chapter"]["id"],
                "page_no": 99,
                "text": "Original page text",
            },
            {"text": "Updated page text"},
        ),
        (
            "topics",
            lambda h: {
                "chapter_id": h["chapter"]["id"],
                "tag": "original-tag",
            },
            {"tag": "updated-tag"},
        ),
    ],
)
def test_admin_can_create_update_and_delete_all_resources(
    client,
    resource,
    payload_factory,
    update_payload,
):
    hierarchy = create_hierarchy(client)

    set_role(client, "admin")
    record = create_record(
        client,
        resource,
        payload_factory(hierarchy),
    )

    record_id = record["id"]

    update_response = client.patch(
        f"/curriculum/admin/{resource}/{record_id}",
        json=update_payload,
    )

    assert update_response.status_code == 200, update_response.text

    for field, expected_value in update_payload.items():
        assert update_response.json()[field] == expected_value

    delete_response = client.delete(f"/curriculum/admin/{resource}/{record_id}")

    assert delete_response.status_code == 204


@pytest.mark.parametrize(
    ("resource", "field"),
    [
        ("grades", "name"),
        ("subjects", "grade_id"),
        ("books", "subject_id"),
        ("chapters", "book_id"),
        ("pages", "chapter_id"),
        ("topics", "chapter_id"),
    ],
)
def test_patch_rejects_null_required_fields(client, resource, field):
    hierarchy = create_hierarchy(client)

    set_role(client, "admin")

    payloads = {
        "grades": {"name": f"Patch Grade {uuid4()}"},
        "subjects": {
            "grade_id": hierarchy["grade"]["id"],
            "name": f"Patch Subject {uuid4()}",
        },
        "books": {
            "subject_id": hierarchy["subject"]["id"],
            "title": f"Patch Book {uuid4()}",
            "published": False,
        },
        "chapters": {
            "book_id": hierarchy["book"]["id"],
            "chapter_no": 99,
            "title": "Patch Chapter",
        },
        "pages": {
            "book_id": hierarchy["book"]["id"],
            "chapter_id": hierarchy["chapter"]["id"],
            "page_no": 99,
            "text": "Patch page",
        },
        "topics": {
            "chapter_id": hierarchy["chapter"]["id"],
            "tag": "patch-tag",
        },
    }

    record = create_record(client, resource, payloads[resource])

    response = client.patch(
        f"/curriculum/admin/{resource}/{record['id']}",
        json={field: None},
    )

    assert response.status_code == 422


def test_student_cannot_access_another_grades_curriculum(client, db_session):
    own = create_hierarchy(client, published=True)
    other = create_hierarchy(client, published=True)
    db_session.add(
        StudentProfile(
            user_id=1,
            name="Test Student",
            grade_id=UUID(own["grade"]["id"]),
        )
    )
    db_session.commit()
    set_role(client, "student")

    assert (
        client.get(f"/curriculum/grades/{other['grade']['id']}/subjects").status_code
        == 404
    )
    assert (
        client.get(f"/curriculum/subjects/{other['subject']['id']}/books").status_code
        == 404
    )
    assert (
        client.get(f"/curriculum/books/{other['book']['id']}/chapters").status_code
        == 404
    )
    assert (
        client.get(f"/curriculum/chapters/{other['chapter']['id']}/pages").status_code
        == 404
    )


def test_admin_can_list_published_and_unpublished_books(client):
    published = create_hierarchy(client, published=True)
    unpublished = create_hierarchy(client, published=False)
    set_role(client, "admin")

    response = client.get("/curriculum/admin/books")

    assert response.status_code == 200, response.text
    books = {item["id"]: item for item in response.json()["items"]}
    assert books[published["book"]["id"]]["published"] is True
    assert books[unpublished["book"]["id"]]["published"] is False
    assert "grade_name" in books[published["book"]["id"]]


def test_student_cannot_access_admin_book_listing(client):
    set_role(client, "student")
    response = client.get("/curriculum/admin/books")
    assert response.status_code == 403


def test_unpublished_books_are_hidden_from_public_book_listing(client, db_session):
    hierarchy = create_hierarchy(client, published=False)
    db_session.add(
        StudentProfile(
            user_id=1,
            name="Test Student",
            grade_id=UUID(hierarchy["grade"]["id"]),
        )
    )
    db_session.commit()
    set_role(client, "student")

    response = client.get(f"/curriculum/subjects/{hierarchy['subject']['id']}/books")

    assert response.status_code == 200
    assert response.json()["total"] == 0
    assert response.json()["items"] == []


def test_unpublished_books_hide_chapters_and_pages(client, db_session):
    hierarchy = create_hierarchy(client, published=False)
    db_session.add(
        StudentProfile(
            user_id=1,
            name="Test Student",
            grade_id=UUID(hierarchy["grade"]["id"]),
        )
    )
    db_session.commit()
    set_role(client, "student")

    chapters_response = client.get(
        f"/curriculum/books/{hierarchy['book']['id']}/chapters"
    )

    pages_response = client.get(
        f"/curriculum/chapters/{hierarchy['chapter']['id']}/pages"
    )

    assert chapters_response.status_code == 404
    assert pages_response.status_code == 404


def test_admin_cannot_create_subject_with_invalid_grade(client):
    set_role(client, "admin")

    response = client.post(
        "/curriculum/admin/subjects",
        json={
            "grade_id": str(uuid4()),
            "name": "Invalid Subject",
        },
    )

    assert response.status_code == 404


def test_admin_cannot_create_page_with_mismatched_book_and_chapter(client):
    hierarchy = create_hierarchy(client, published=True)

    set_role(client, "admin")

    other_book = create_record(
        client,
        "books",
        {
            "subject_id": hierarchy["subject"]["id"],
            "title": f"Other Book {uuid4()}",
            "published": True,
        },
    )

    response = client.post(
        "/curriculum/admin/pages",
        json={
            "book_id": other_book["id"],
            "chapter_id": hierarchy["chapter"]["id"],
            "page_no": 50,
            "text": "Invalid relationship",
        },
    )

    assert response.status_code == 422


def test_admin_cannot_update_page_to_mismatched_book_and_chapter(client):
    hierarchy = create_hierarchy(client, published=True)

    set_role(client, "admin")

    other_book = create_record(
        client,
        "books",
        {
            "subject_id": hierarchy["subject"]["id"],
            "title": f"Other Book {uuid4()}",
            "published": True,
        },
    )

    response = client.patch(
        f"/curriculum/admin/pages/{hierarchy['page']['id']}",
        json={"book_id": other_book["id"]},
    )

    assert response.status_code == 422


def test_admin_can_list_unpublished_book_chapters_and_pages(client):
    hierarchy = create_hierarchy(client, published=False)
    set_role(client, "admin")

    chapters = client.get(f"/curriculum/admin/books/{hierarchy['book']['id']}/chapters")
    pages = client.get(f"/curriculum/admin/chapters/{hierarchy['chapter']['id']}/pages")

    assert chapters.status_code == 200, chapters.text
    assert pages.status_code == 200, pages.text
    assert chapters.json()["total"] == 1
    assert pages.json()["total"] == 1


def test_parent_can_only_view_linked_students_grade(client, db_session):
    hierarchy = create_hierarchy(client, published=True)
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

    allowed = client.get("/curriculum/grades?student_id=2")
    denied = client.get("/curriculum/grades?student_id=3")

    assert allowed.status_code == 200, allowed.text
    assert allowed.json()["items"][0]["id"] == hierarchy["grade"]["id"]
    assert denied.status_code == 403


def test_admin_hierarchy_endpoints_include_unpublished_books(client):
    hierarchy = create_hierarchy(client, published=False)
    set_role(client, "admin")

    books = client.get(f"/curriculum/subjects/{hierarchy['subject']['id']}/books")
    chapters = client.get(f"/curriculum/books/{hierarchy['book']['id']}/chapters")
    pages = client.get(f"/curriculum/chapters/{hierarchy['chapter']['id']}/pages")

    assert books.status_code == 200, books.text
    assert chapters.status_code == 200, chapters.text
    assert pages.status_code == 200, pages.text
    assert books.json()["items"][0]["published"] is False


def test_admin_can_list_all_curriculum_resources_for_name_based_selectors(client):
    hierarchy = create_hierarchy(client, published=False)
    set_role(client, "admin")

    expected = {
        "grades": hierarchy["grade"]["id"],
        "subjects": hierarchy["subject"]["id"],
        "books": hierarchy["book"]["id"],
        "chapters": hierarchy["chapter"]["id"],
        "pages": hierarchy["page"]["id"],
    }
    for resource, record_id in expected.items():
        response = client.get(f"/curriculum/admin/{resource}")
        assert response.status_code == 200, response.text
        assert record_id in {item["id"] for item in response.json()["items"]}

    topics = create_record(
        client,
        "topics",
        {"chapter_id": hierarchy["chapter"]["id"], "tag": "fractions"},
    )
    response = client.get("/curriculum/admin/topics")
    assert response.status_code == 200, response.text
    assert topics["id"] in {item["id"] for item in response.json()["items"]}


def test_non_admin_cannot_list_admin_curriculum_records(client):
    set_role(client, "student")
    for resource in ("grades", "subjects", "books", "chapters", "pages", "topics"):
        response = client.get(f"/curriculum/admin/{resource}")
        assert response.status_code == 403


def test_parent_can_browse_only_linked_child_curriculum(client, db_session):
    linked = create_hierarchy(client, published=True)
    unrelated = create_hierarchy(client, published=True)
    db_session.add(
        StudentProfile(
            user_id=2,
            name="Linked Student",
            grade_id=UUID(linked["grade"]["id"]),
        )
    )
    db_session.add(
        StudentProfile(
            user_id=3,
            name="Unlinked Student",
            grade_id=UUID(unrelated["grade"]["id"]),
        )
    )
    db_session.add(FamilyLink(parent_id=1, student_id=2))
    db_session.commit()
    set_role(client, "parent")

    allowed = client.get(
        f"/curriculum/grades/{linked['grade']['id']}/subjects?student_id=2"
    )
    denied = client.get(
        f"/curriculum/grades/{unrelated['grade']['id']}/subjects?student_id=3"
    )

    assert allowed.status_code == 200, allowed.text
    assert denied.status_code == 403


def test_duplicate_grade_creation_returns_conflict(client):
    set_role(client, "admin")
    name = f"Duplicate Grade {uuid4()}"

    create_record(client, "grades", {"name": name})

    response = client.post(
        "/curriculum/admin/grades",
        json={"name": name},
    )

    assert response.status_code == 409


def test_duplicate_page_creation_returns_conflict(client):
    hierarchy = create_hierarchy(client)

    response = client.post(
        "/curriculum/admin/pages",
        json={
            "book_id": hierarchy["book"]["id"],
            "chapter_id": hierarchy["chapter"]["id"],
            "page_no": hierarchy["page"]["page_no"],
            "text": "Duplicate page",
        },
    )

    assert response.status_code == 409


def test_grade_deletion_returns_conflict_when_subjects_exist(client):
    hierarchy = create_hierarchy(client)

    response = client.delete(f"/curriculum/admin/grades/{hierarchy['grade']['id']}")

    assert response.status_code == 409


def test_grade_deletion_returns_conflict_when_student_is_assigned(client, db_session):
    set_role(client, "admin")
    grade = create_record(
        client,
        "grades",
        {"name": f"Assigned Grade {uuid4()}"},
    )

    db_session.add(
        StudentProfile(
            user_id=1,
            name="Assigned Student",
            grade_id=UUID(grade["id"]),
        )
    )
    db_session.commit()

    response = client.delete(f"/curriculum/admin/grades/{grade['id']}")

    assert response.status_code == 409


def test_anonymous_user_can_list_grades_for_registration(client):
    hierarchy = create_hierarchy(client, published=True)

    client.app.dependency_overrides.pop(get_current_user, None)
    client.app.dependency_overrides.pop(get_optional_current_user, None)

    response = client.get("/curriculum/grades")

    assert response.status_code == 200, response.text
    assert response.json()["total"] >= 1
    assert hierarchy["grade"]["id"] in [item["id"] for item in response.json()["items"]]


def test_anonymous_user_cannot_access_protected_curriculum_endpoints(client):
    hierarchy = create_hierarchy(client, published=True)

    client.app.dependency_overrides.pop(get_current_user, None)
    client.app.dependency_overrides.pop(get_optional_current_user, None)

    response = client.get(f"/curriculum/grades/{hierarchy['grade']['id']}/subjects")

    assert response.status_code == 401


def test_invalid_bearer_token_cannot_access_public_grade_list(client):
    response = client.get(
        "/curriculum/grades",
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401


def test_anonymous_registration_lists_only_admin_enabled_grades(client, db_session):
    set_role(client, "admin")
    enabled_grade = create_record(client, "grades", {"name": f"Admin Grade {uuid4()}"})

    hidden_grade = Grade(name=f"Hidden Grade {uuid4()}")
    db_session.add(hidden_grade)
    db_session.commit()
    hidden_grade_id = str(hidden_grade.id)

    client.app.dependency_overrides.pop(get_current_user, None)
    client.app.dependency_overrides.pop(get_optional_current_user, None)

    response = client.get("/curriculum/grades")

    assert response.status_code == 200, response.text
    listed_ids = [item["id"] for item in response.json()["items"]]
    assert enabled_grade["id"] in listed_ids
    assert hidden_grade_id not in listed_ids


def test_admin_can_disable_and_reenable_grade_registration_visibility(client):
    set_role(client, "admin")
    grade = create_record(client, "grades", {"name": f"Visibility Grade {uuid4()}"})
    assert grade["available_for_registration"] is True

    disabled = client.patch(
        f"/curriculum/admin/grades/{grade['id']}",
        json={"available_for_registration": False},
    )
    assert disabled.status_code == 200, disabled.text
    assert disabled.json()["available_for_registration"] is False

    enabled = client.patch(
        f"/curriculum/admin/grades/{grade['id']}",
        json={"available_for_registration": True},
    )
    assert enabled.status_code == 200, enabled.text
    assert enabled.json()["available_for_registration"] is True
