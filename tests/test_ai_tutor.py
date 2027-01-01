from datetime import date, datetime, timezone
from uuid import uuid4

import pytest

from app.dependencies.authentication import get_current_user
from app.models.curriculum import Grade
from app.models.family import FamilyLink, ParentProfile, StudentProfile
from app.models.user import User
from app.routers import ai_tutor as ai_tutor_router


class FakeStorage:
    def __init__(self):
        self.uploads = []
        self.deletions = []
        self.signed_urls = []

    def upload_file(self, file_bytes, object_key, content_type):
        self.uploads.append(
            {
                "file_bytes": file_bytes,
                "object_key": object_key,
                "content_type": content_type,
            }
        )

    def generate_signed_url(self, object_key, expires_seconds=None):
        self.signed_urls.append(object_key)
        return f"https://storage.example.com/{object_key}?signed=test"

    def delete_file(self, object_key):
        self.deletions.append(object_key)


def set_role(client, role, user_id=1):
    def override_current_user():
        return User(
            id=user_id,
            full_name="AI Tutor Test User",
            email=f"{role}-{user_id}@ai-tutor-test.example",
            role=role,
        )

    client.app.dependency_overrides[get_current_user] = override_current_user


@pytest.fixture
def fake_storage(monkeypatch):
    storage = FakeStorage()
    monkeypatch.setattr(ai_tutor_router, "get_storage", lambda: storage)
    return storage


def create_avatar(client):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/avatars",
        json={
            "name": "Tutor One",
            "persona": "A friendly learning assistant.",
            "gestures": {
                "smile": "gestures/smile.png",
                "thinking": "gestures/thinking.png",
            },
        },
    )

    assert response.status_code == 201, response.text
    return response.json()


def test_admin_can_create_list_get_update_and_delete_avatar(client):
    avatar = create_avatar(client)
    avatar_id = avatar["id"]

    response = client.get("/ai-tutor/admin/avatars")
    assert response.status_code == 200
    assert len(response.json()) == 1

    response = client.get(f"/ai-tutor/admin/avatars/{avatar_id}")
    assert response.status_code == 200
    assert response.json()["name"] == "Tutor One"

    response = client.patch(
        f"/ai-tutor/admin/avatars/{avatar_id}",
        json={"name": "Updated Tutor", "is_active": False},
    )
    assert response.status_code == 200
    assert response.json()["name"] == "Updated Tutor"
    assert response.json()["is_active"] is False

    response = client.delete(f"/ai-tutor/admin/avatars/{avatar_id}")
    assert response.status_code == 200

    response = client.get(f"/ai-tutor/admin/avatars/{avatar_id}")
    assert response.status_code == 404


@pytest.mark.parametrize("role", ["student", "parent"])
def test_non_admin_cannot_access_ai_tutor_admin_endpoints(client, role):
    set_role(client, role)

    responses = [
        client.get("/ai-tutor/admin/avatars"),
        client.post(
            "/ai-tutor/admin/avatars",
            json={
                "name": "Unauthorized",
                "persona": "Unauthorized",
                "gestures": {"smile": "smile.png"},
            },
        ),
        client.get("/ai-tutor/admin/models"),
        client.post(
            "/ai-tutor/admin/models",
            json={
                "provider": "Example",
                "model_name": "example-model",
                "model_type": "external",
                "endpoint_url": "https://example.com/api",
                "api_key_env": "OPENAI_API_KEY",
            },
        ),
    ]

    assert all(response.status_code == 403 for response in responses)


def test_avatar_creation_rejects_unsupported_gesture(client):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/avatars",
        json={
            "name": "Invalid Tutor",
            "persona": "Test persona",
            "gestures": {"dance": "dance.png"},
        },
    )

    assert response.status_code == 422


def test_avatar_creation_rejects_empty_gestures(client):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/avatars",
        json={
            "name": "Invalid Tutor",
            "persona": "Test persona",
            "gestures": {},
        },
    )

    assert response.status_code == 422


def test_admin_can_upload_avatar_asset(client, fake_storage):
    avatar = create_avatar(client)
    set_role(client, "admin")

    image_bytes = b"\x89PNG\r\n\x1a\n" + b"test-image-data"

    response = client.post(
        f"/ai-tutor/admin/avatars/{avatar['id']}/asset",
        files={
            "file": (
                "avatar.png",
                image_bytes,
                "image/png",
            )
        },
    )

    assert response.status_code == 200, response.text
    assert len(fake_storage.uploads) == 1
    assert fake_storage.uploads[0]["file_bytes"] == image_bytes
    assert fake_storage.uploads[0]["content_type"] == "image/png"


def test_avatar_upload_rejects_wrong_content_type(client, fake_storage):
    avatar = create_avatar(client)
    set_role(client, "admin")

    response = client.post(
        f"/ai-tutor/admin/avatars/{avatar['id']}/asset",
        files={
            "file": (
                "avatar.txt",
                b"plain text",
                "text/plain",
            )
        },
    )

    assert response.status_code == 415
    assert fake_storage.uploads == []


def test_avatar_upload_rejects_invalid_image_signature(client, fake_storage):
    avatar = create_avatar(client)
    set_role(client, "admin")

    response = client.post(
        f"/ai-tutor/admin/avatars/{avatar['id']}/asset",
        files={
            "file": (
                "avatar.png",
                b"not-a-png",
                "image/png",
            )
        },
    )

    assert response.status_code == 400
    assert fake_storage.uploads == []


def test_admin_can_get_avatar_signed_asset_url(client, fake_storage):
    avatar = create_avatar(client)
    set_role(client, "admin")

    image_bytes = b"\x89PNG\r\n\x1a\n" + b"test-image-data"

    upload_response = client.post(
        f"/ai-tutor/admin/avatars/{avatar['id']}/asset",
        files={
            "file": ("avatar.png", image_bytes, "image/png"),
        },
    )
    assert upload_response.status_code == 200

    response = client.get(f"/ai-tutor/admin/avatars/{avatar['id']}/asset")

    assert response.status_code == 200
    assert response.json()["url"].startswith("https://storage.example.com/")
    assert response.json()["expires_in"] > 0
    assert len(fake_storage.signed_urls) == 1


def test_admin_can_create_list_update_and_delete_external_model(client):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "ExampleProvider",
            "model_name": "example-model",
            "model_type": "external",
            "endpoint_url": "https://example.com/api",
            "api_key_env": "OPENAI_API_KEY",
        },
    )

    assert response.status_code == 201, response.text
    model = response.json()
    model_id = model["id"]

    assert model["api_key_env"] == "OPENAI_API_KEY"
    assert "api_key" not in model

    response = client.get("/ai-tutor/admin/models")
    assert response.status_code == 200
    assert len(response.json()) == 1

    response = client.get(f"/ai-tutor/admin/models/{model_id}")
    assert response.status_code == 200

    response = client.patch(
        f"/ai-tutor/admin/models/{model_id}",
        json={"model_name": "updated-model", "is_active": True},
    )

    assert response.status_code == 200
    assert response.json()["model_name"] == "updated-model"
    assert response.json()["is_active"] is True

    response = client.delete(f"/ai-tutor/admin/models/{model_id}")
    assert response.status_code == 200

    response = client.get(f"/ai-tutor/admin/models/{model_id}")
    assert response.status_code == 404


def test_admin_can_create_local_model_configuration(client):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "Local",
            "model_name": "local-tutor-model",
            "model_type": "local",
            "local_model_path": "/models/tutor",
            "download_status": "ready",
        },
    )

    assert response.status_code == 201, response.text
    assert response.json()["model_type"] == "local"
    assert response.json()["local_model_path"] == "/models/tutor"


@pytest.mark.parametrize(
    "payload",
    [
        {
            "provider": "Example",
            "model_name": "external-model",
            "model_type": "external",
            "api_key_env": "OPENAI_API_KEY",
        },
        {
            "provider": "Local",
            "model_name": "local-model",
            "model_type": "local",
            "endpoint_url": "https://example.com/api",
        },
        {
            "provider": "Example",
            "model_name": "external-model",
            "model_type": "external",
            "endpoint_url": "https://example.com/api",
            "api_key_env": "invalid-name",
        },
        {
            "provider": "Example",
            "model_name": "external-model",
            "model_type": "external",
            "endpoint_url": "https://example.com/api",
            "api_key_env": "DATABASE_PASSWORD",
        },
    ],
)
def test_model_configuration_rejects_invalid_fields(client, payload):
    set_role(client, "admin")

    response = client.post("/ai-tutor/admin/models", json=payload)

    assert response.status_code == 422


def test_model_configuration_rejects_empty_update(client):
    set_role(client, "admin")

    response = client.patch(
        f"/ai-tutor/admin/models/{uuid4()}",
        json={},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    "update_payload",
    [
        {"endpoint_url": None},
        {"api_key_env": None},
    ],
)
def test_external_model_rejects_invalid_update(client, update_payload):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "Example",
            "model_name": "external-model",
            "model_type": "external",
            "endpoint_url": "https://example.com/api",
            "api_key_env": "OPENAI_API_KEY",
        },
    )
    assert response.status_code == 201
    model_id = response.json()["id"]

    response = client.patch(
        f"/ai-tutor/admin/models/{model_id}",
        json=update_payload,
    )

    assert response.status_code == 422

    response = client.get(f"/ai-tutor/admin/models/{model_id}")
    assert response.status_code == 200
    assert response.json()["endpoint_url"] == "https://example.com/api"
    assert response.json()["api_key_env"] == "OPENAI_API_KEY"


def test_local_model_rejects_invalid_update(client):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "Local",
            "model_name": "local-model",
            "model_type": "local",
            "local_model_path": "/models/tutor",
        },
    )
    assert response.status_code == 201
    model_id = response.json()["id"]

    response = client.patch(
        f"/ai-tutor/admin/models/{model_id}",
        json={"local_model_path": None},
    )

    assert response.status_code == 422

    response = client.get(f"/ai-tutor/admin/models/{model_id}")
    assert response.status_code == 200
    assert response.json()["local_model_path"] == "/models/tutor"


def create_student_profile(
    db_session, user_id=1, language="Urdu", date_of_birth=date(2000, 1, 1)
):
    user = User(
        id=user_id,
        full_name="Test Student",
        email=f"student-{user_id}@example.com",
        password_hash=None,
        role="student",
    )
    grade = Grade(name=f"Test Grade {user_id}")

    db_session.add_all([user, grade])
    db_session.flush()

    profile = StudentProfile(
        user_id=user_id,
        name="Test Student",
        grade_id=grade.id,
        preferred_language=language,
        date_of_birth=date_of_birth,
    )

    db_session.add(profile)
    db_session.commit()


def test_student_can_only_see_active_avatars(client):
    active_avatar = create_avatar(client)
    inactive_avatar = create_avatar(client)

    set_role(client, "admin")
    response = client.patch(
        f"/ai-tutor/admin/avatars/{inactive_avatar['id']}",
        json={"is_active": False},
    )
    assert response.status_code == 200

    set_role(client, "student")
    response = client.get("/ai-tutor/avatars")

    assert response.status_code == 200
    avatars = response.json()

    assert len(avatars) == 1
    assert avatars[0]["id"] == active_avatar["id"]
    assert "asset_storage_key" not in avatars[0]


@pytest.mark.parametrize("role", ["parent", "admin"])
def test_non_students_cannot_access_student_tutor_endpoints(client, role):
    avatar = create_avatar(client)

    set_role(client, role)

    response = client.get("/ai-tutor/avatars")
    assert response.status_code == 403

    response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )
    assert response.status_code == 403


def test_student_session_uses_profile_language(client, db_session):
    avatar = create_avatar(client)
    create_student_profile(db_session, user_id=1, language="Urdu")
    grant_test_tutor_consent(db_session, 1)

    set_role(client, "student")

    response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )

    assert response.status_code == 201

    session = response.json()
    assert session["avatar_id"] == avatar["id"]
    assert session["language"] == "Urdu"
    assert session["ended_at"] is None

    assert set(session) == {
        "id",
        "avatar_id",
        "model_config_id",
        "language",
        "started_at",
        "ended_at",
    }


def test_explicit_session_language_overrides_profile(client, db_session):
    avatar = create_avatar(client)
    create_student_profile(db_session, user_id=1, language="Urdu")
    grant_test_tutor_consent(db_session, 1)

    set_role(client, "student")

    response = client.post(
        "/ai-tutor/sessions",
        json={
            "avatar_id": avatar["id"],
            "language": "English",
        },
    )

    assert response.status_code == 201
    assert response.json()["language"] == "English"


def test_student_cannot_end_another_students_session(client, db_session):
    avatar = create_avatar(client)
    create_student_profile(db_session, user_id=1)
    grant_test_tutor_consent(db_session, 1)

    set_role(client, "student", user_id=1)

    response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )
    assert response.status_code == 201

    session_id = response.json()["id"]

    set_role(client, "student", user_id=2)

    response = client.post(f"/ai-tutor/sessions/{session_id}/end")
    assert response.status_code == 404

    set_role(client, "student", user_id=1)

    response = client.post(f"/ai-tutor/sessions/{session_id}/end")
    assert response.status_code == 200

    ended_at = response.json()["ended_at"]
    assert ended_at is not None

    # Ending an already-ended session must remain safe.
    response = client.post(f"/ai-tutor/sessions/{session_id}/end")
    assert response.status_code == 200
    assert response.json()["ended_at"] == ended_at


def test_student_cannot_start_session_with_inactive_avatar(client):
    avatar = create_avatar(client)

    set_role(client, "admin")
    response = client.patch(
        f"/ai-tutor/admin/avatars/{avatar['id']}",
        json={"is_active": False},
    )
    assert response.status_code == 200

    set_role(client, "student")

    response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )

    assert response.status_code == 404


def grant_test_tutor_consent(db_session, user_id):
    profile = db_session.get(StudentProfile, user_id)
    if profile is None:
        raise AssertionError(f"Student profile {user_id} does not exist.")

    parent_id = profile.consent_parent_id
    parent = db_session.get(User, parent_id) if parent_id else None

    if parent is None:
        parent_id = 900000 + user_id
        parent = db_session.get(User, parent_id)

        if parent is None:
            parent = User(
                id=parent_id,
                full_name="Test Parent",
                email=f"parent-{user_id}@example.com",
                password_hash=None,
                role="parent",
            )
            db_session.add(parent)
            db_session.flush()

    if db_session.get(ParentProfile, parent_id) is None:
        db_session.add(ParentProfile(user_id=parent_id, name="Test Parent"))

    link = (
        db_session.query(FamilyLink)
        .filter_by(parent_id=parent_id, student_id=user_id)
        .first()
    )
    if link is None:
        db_session.add(FamilyLink(parent_id=parent_id, student_id=user_id))

    profile.parent_consent_given = True
    profile.parent_consent_date = datetime.now(timezone.utc)
    profile.consent_parent_id = parent_id
    db_session.commit()


def create_student_chat_session(client, db_session, user_id=1):
    avatar = create_avatar(client)
    if db_session.get(StudentProfile, user_id) is None:
        create_student_profile(
            db_session,
            user_id=user_id,
            language="Urdu",
            date_of_birth=date.today().replace(year=date.today().year - 12),
        )

    grant_test_tutor_consent(db_session, user_id)

    set_role(client, "admin")
    model_response = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "OpenAI",
            "model_name": "gpt-4.1-mini",
            "model_type": "external",
            "endpoint_url": "https://api.openai.com/v1",
            "api_key_env": "OPENAI_API_KEY",
            "is_active": True,
        },
    )
    assert model_response.status_code == 201, model_response.text

    set_role(client, "student", user_id=user_id)
    session_response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )
    assert session_response.status_code == 201, session_response.text

    return session_response.json()


def test_student_chat_returns_ai_response(client, db_session, monkeypatch):
    session = create_student_chat_session(client, db_session)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")

    def fake_generate(**kwargs):
        assert kwargs["api_key"] == "test-secret"
        assert kwargs["model_name"] == "gpt-4.1-mini"
        assert kwargs["language"] == "Urdu"
        assert kwargs["message"] == "Explain photosynthesis."
        return "پودے اپنی غذا خود بناتے ہیں۔"

    monkeypatch.setattr(
        ai_tutor_router,
        "generate_ai_response",
        fake_generate,
    )

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Explain photosynthesis."},
    )

    assert response.status_code == 200, response.text
    assert response.json()["answer"] == "پودے اپنی غذا خود بناتے ہیں۔"
    assert response.json()["language"] == "Urdu"
    assert response.json()["session_id"] == session["id"]


def test_student_chat_rejects_another_students_session(client, db_session, monkeypatch):
    session = create_student_chat_session(client, db_session, user_id=1)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")

    set_role(client, "student", user_id=2)

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Hello"},
    )

    assert response.status_code == 404


def test_student_chat_rejects_ended_session(client, db_session, monkeypatch):
    session = create_student_chat_session(client, db_session)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")

    client.post(f"/ai-tutor/sessions/{session['id']}/end")

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Hello"},
    )

    assert response.status_code == 409


def test_student_chat_requires_configured_api_key(client, db_session, monkeypatch):
    session = create_student_chat_session(client, db_session)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Hello"},
    )

    assert response.status_code == 503


def test_student_chat_rejects_empty_message(client, db_session):
    session = create_student_chat_session(client, db_session)

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "   "},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("role", ["parent", "admin"])
def test_non_students_cannot_use_chat_endpoint(client, db_session, role):
    session = create_student_chat_session(client, db_session)

    set_role(client, role)

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Hello"},
    )

    assert response.status_code == 403


def test_student_chat_persists_and_returns_conversation_history(
    client, db_session, monkeypatch
):
    session = create_student_chat_session(client, db_session)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")

    monkeypatch.setattr(
        ai_tutor_router,
        "generate_ai_response",
        lambda **kwargs: "Photosynthesis is how plants make food.",
    )

    chat_response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Explain photosynthesis."},
    )
    assert chat_response.status_code == 200, chat_response.text

    history_response = client.get(f"/ai-tutor/sessions/{session['id']}/messages")
    assert history_response.status_code == 200, history_response.text

    messages = history_response.json()
    assert len(messages) == 2
    assert [message["role"] for message in messages] == [
        "user",
        "assistant",
    ]
    assert messages[0]["content"] == "Explain photosynthesis."
    assert messages[1]["content"] == ("Photosynthesis is how plants make food.")


def test_student_cannot_access_another_students_chat_history(
    client, db_session, monkeypatch
):
    session = create_student_chat_session(client, db_session, user_id=1)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")

    monkeypatch.setattr(
        ai_tutor_router,
        "generate_ai_response",
        lambda **kwargs: "Test answer.",
    )

    chat_response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Hello"},
    )
    assert chat_response.status_code == 200, chat_response.text

    set_role(client, "student", user_id=2)

    response = client.get(f"/ai-tutor/sessions/{session['id']}/messages")
    assert response.status_code == 404


def test_student_session_history_only_contains_own_sessions(client, db_session):
    first_session = create_student_chat_session(client, db_session, user_id=1)
    second_session = create_student_chat_session(client, db_session, user_id=2)

    set_role(client, "student", user_id=1)

    response = client.get("/ai-tutor/sessions")
    assert response.status_code == 200, response.text

    sessions = response.json()
    session_ids = [item["id"] for item in sessions]

    assert first_session["id"] in session_ids
    assert second_session["id"] not in session_ids
    assert all(item["avatar_name"] for item in sessions)


def test_student_session_history_supports_pagination(client, db_session):
    created = [
        create_student_chat_session(client, db_session, user_id=1) for _ in range(5)
    ]

    set_role(client, "student", user_id=1)

    first = client.get("/ai-tutor/sessions?limit=3&offset=0")
    second = client.get("/ai-tutor/sessions?limit=3&offset=3")

    assert first.status_code == 200, first.text
    assert second.status_code == 200, second.text

    first_ids = {item["id"] for item in first.json()}
    second_ids = {item["id"] for item in second.json()}
    expected_ids = {item["id"] for item in created}

    assert len(first.json()) == 3
    assert len(second.json()) == 2
    assert first_ids.isdisjoint(second_ids)
    assert first_ids | second_ids == expected_ids


def test_minor_without_parental_consent_cannot_send_chat_message(
    client, db_session, monkeypatch
):
    session = create_student_chat_session(client, db_session)

    profile = db_session.get(StudentProfile, 1)
    profile.parent_consent_given = False
    profile.parent_consent_date = None
    profile.consent_parent_id = None
    db_session.commit()

    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")
    monkeypatch.setattr(
        ai_tutor_router,
        "generate_ai_response",
        lambda **kwargs: pytest.fail("AI provider must not be called"),
    )

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Explain photosynthesis."},
    )

    assert response.status_code == 403
    assert "Parent consent is required" in response.json()["detail"]


def test_adult_student_can_start_tutor_session_without_parental_consent(
    client, db_session
):
    avatar = create_avatar(client)
    create_student_profile(
        db_session,
        date_of_birth=date(2000, 1, 1),
    )

    set_role(client, "student")

    response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )

    assert response.status_code == 201, response.text
    profile = db_session.get(StudentProfile, 1)
    assert profile.parent_consent_given is False
    assert profile.parent_consent_date is None
    assert profile.consent_parent_id is None


def test_student_without_date_of_birth_cannot_start_tutor_session(client, db_session):
    avatar = create_avatar(client)
    create_student_profile(db_session, date_of_birth=None)

    set_role(client, "student")

    response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )

    assert response.status_code == 403
    assert "date of birth is required" in response.json()["detail"]


def test_minor_without_parental_consent_cannot_start_tutor_session(client, db_session):
    avatar = create_avatar(client)
    create_student_profile(
        db_session,
        date_of_birth=date.today().replace(year=date.today().year - 12),
    )
    set_role(client, "student")

    response = client.post(
        "/ai-tutor/sessions",
        json={"avatar_id": avatar["id"]},
    )

    assert response.status_code == 403
    assert "Parent consent is required" in response.json()["detail"]


def test_avatar_creation_rejects_null_name(client):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/avatars",
        json={
            "name": None,
            "persona": "A friendly learning assistant.",
            "gestures": {"smile": "gestures/smile.png"},
        },
    )

    assert response.status_code == 422


@pytest.mark.parametrize("name", ["", "   "])
def test_avatar_creation_rejects_empty_name(client, name):
    set_role(client, "admin")

    response = client.post(
        "/ai-tutor/admin/avatars",
        json={
            "name": name,
            "persona": "A friendly learning assistant.",
            "gestures": {"smile": "gestures/smile.png"},
        },
    )

    assert response.status_code == 422


@pytest.mark.parametrize("name", [None, "", "   "])
def test_avatar_update_rejects_invalid_name(client, name):
    avatar = create_avatar(client)
    set_role(client, "admin")

    response = client.patch(
        f"/ai-tutor/admin/avatars/{avatar['id']}",
        json={"name": name},
    )

    assert response.status_code == 422


def test_minor_without_parental_consent_cannot_read_chat_history(client, db_session):
    session = create_student_chat_session(client, db_session)

    profile = db_session.get(StudentProfile, 1)
    profile.parent_consent_given = False
    profile.parent_consent_date = None
    profile.consent_parent_id = None
    db_session.commit()

    set_role(client, "student")

    response = client.get(f"/ai-tutor/sessions/{session['id']}/messages")

    assert response.status_code == 403
    assert "Parent consent is required" in response.json()["detail"]


def test_student_chat_releases_database_transaction_before_ai_inference(
    client, db_session, monkeypatch
):
    session = create_student_chat_session(client, db_session)

    def fake_run_model(*args, **kwargs):
        assert not db_session.in_transaction(), (
            "Database transaction must be closed before AI inference."
        )
        return "Test tutor response."

    monkeypatch.setattr(ai_tutor_router, "run_model", fake_run_model)

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Explain photosynthesis."},
    )

    assert response.status_code == 200, response.text
    assert response.json()["answer"] == "Test tutor response."


def test_admin_model_test_releases_database_transaction_before_inference(
    client, db_session, monkeypatch
):
    set_role(client, "admin")

    create_response = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "OpenAI",
            "model_name": "gpt-4.1-mini",
            "model_type": "external",
            "endpoint_url": "https://api.openai.com/v1",
            "api_key_env": "OPENAI_API_KEY",
            "is_active": True,
        },
    )
    assert create_response.status_code == 201, create_response.text
    model_id = create_response.json()["id"]

    def fake_run_model(*args, **kwargs):
        assert not db_session.in_transaction(), (
            "Database transaction must be closed before AI inference."
        )
        return "Test model response."

    monkeypatch.setattr(ai_tutor_router, "run_model", fake_run_model)

    response = client.post(f"/ai-tutor/admin/models/{model_id}/test")

    assert response.status_code == 200, response.text
    assert response.json()["ok"] is True
    assert response.json()["answer"] == "Test model response."


def test_revoking_parental_consent_blocks_existing_tutor_session_access(
    client, db_session, monkeypatch
):
    session = create_student_chat_session(client, db_session)

    profile = db_session.get(StudentProfile, 1)
    parent_id = profile.consent_parent_id
    assert parent_id is not None

    set_role(client, "parent", user_id=parent_id)

    revoke_response = client.post("/family/children/1/consent/revoke")
    assert revoke_response.status_code == 200, revoke_response.text
    assert revoke_response.json()["consent_given"] is False

    monkeypatch.setattr(
        ai_tutor_router,
        "run_model",
        lambda *args, **kwargs: pytest.fail(
            "AI provider must not be called after consent revocation."
        ),
    )

    set_role(client, "student", user_id=1)

    list_response = client.get("/ai-tutor/sessions")
    history_response = client.get(f"/ai-tutor/sessions/{session['id']}/messages")
    chat_response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Explain photosynthesis."},
    )

    assert list_response.status_code == 403, list_response.text
    assert history_response.status_code == 403, history_response.text
    assert chat_response.status_code == 403, chat_response.text
