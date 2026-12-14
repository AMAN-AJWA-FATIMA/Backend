from uuid import uuid4

import pytest

from app.dependencies.authentication import get_current_user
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


def set_role(client, role):
    def override_current_user():
        return User(
            id=1,
            full_name="AI Tutor Test User",
            email=f"{role}@ai-tutor-test.example",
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
                "api_key_env": "EXAMPLE_API_KEY",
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
            "api_key_env": "EXAMPLE_API_KEY",
        },
    )

    assert response.status_code == 201, response.text
    model = response.json()
    model_id = model["id"]

    assert model["api_key_env"] == "EXAMPLE_API_KEY"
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
            "api_key_env": "EXAMPLE_API_KEY",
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
            "api_key_env": "EXAMPLE_API_KEY",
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
    assert response.json()["api_key_env"] == "EXAMPLE_API_KEY"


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
