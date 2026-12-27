"""Gesture payloads, emotions, role guards, local models and expiring links."""

import hashlib
import io
import sys
import types
from uuid import UUID

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select
from test_ai_tutor import (
    FakeStorage,
    create_avatar,
    create_student_chat_session,
    create_student_profile,
    grant_test_tutor_consent,
    set_role,
)

from app.core.config import settings
from app.models.ai_tutor import AIModelConfig, AvatarMessage
from app.routers import ai_tutor as ai_tutor_router
from app.services import local_models
from app.services.avatar_emotion import infer_emotion, resolve_emotion
from app.services.object_storage import ObjectStorage


@pytest.fixture
def fake_storage(monkeypatch):
    storage = FakeStorage()
    monkeypatch.setattr(ai_tutor_router, "get_storage", lambda: storage)
    return storage


PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32
GGUF = b"GGUF" + b"\x03\x00\x00\x00" + b"model-bytes" * 50


def upload_png(client, path):
    return client.post(path, files={"file": ("face.png", io.BytesIO(PNG), "image/png")})


# ---------------------------------------------------------------------------
# Emotion selection
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "emotion", "clean"),
    [
        (
            "[[emotion:worry]] Don't panic, we can fix it.",
            "worry",
            "Don't panic, we can fix it.",
        ),
        (
            "[[ emotion : ANGRY ]]Please be respectful.",
            "angry",
            "Please be respectful.",
        ),
        ("[[emotion:listening]] What do you think?", "listening", "What do you think?"),
    ],
)
def test_emotion_tag_is_parsed_and_removed(raw, emotion, clean):
    assert resolve_emotion("hello", raw) == (emotion, clean)


def test_invalid_tag_is_removed_and_falls_back_to_inference():
    emotion, clean = resolve_emotion("hi", "[[emotion:sleepy]] Great job, well done!")
    assert clean == "Great job, well done!"
    assert emotion == "smile"


@pytest.mark.parametrize(
    ("student", "answer", "expected"),
    [
        ("I don't understand this at all", "Let's go slowly.", "worry"),
        ("mujhe samajh nahi aya", "Koi baat nahi.", "worry"),
        ("مجھے سمجھ نہیں آیا", "چلیں دوبارہ دیکھتے ہیں۔", "worry"),
        ("you are stupid", "Let's stay kind.", "angry"),
        ("can you cheat for me", "No.", "angry"),
        ("ok", "Excellent! That is correct!", "smile"),
        ("ok", "Let me think about that step by step.", "thinking"),
        ("ok", "What do you think happens next?", "listening"),
        ("ok", "اب آپ بتائیں، کیا ہوگا؟", "listening"),
        ("ok", "Plants make food.", "smile"),
    ],
)
def test_emotion_inference_without_a_tag(student, answer, expected):
    assert infer_emotion(student, answer) == expected


# ---------------------------------------------------------------------------
# Gesture payloads and uploads
# ---------------------------------------------------------------------------


def test_gesture_test_returns_identifier_without_images(client, fake_storage):
    avatar = create_avatar(client)

    response = client.post(
        f"/ai-tutor/admin/avatars/{avatar['id']}/gestures/test",
        json={"gesture": "smile", "speaking": True},
    )

    assert response.status_code == 200, response.text
    assert response.json() == {
        "gesture": {
            "name": "smile",
            "identifier": "gestures/smile.png",
            "image_url": None,
        },
        "speaking": True,
    }


def test_gesture_specific_image_wins_over_base_image(client, fake_storage):
    avatar = create_avatar(client)
    base = f"/ai-tutor/admin/avatars/{avatar['id']}"

    assert upload_png(client, f"{base}/asset").status_code == 200
    assert upload_png(client, f"{base}/gestures/worry/asset").status_code == 200

    worry = client.post(f"{base}/gestures/test", json={"gesture": "worry"}).json()
    smile = client.post(f"{base}/gestures/test", json={"gesture": "smile"}).json()

    assert "/gestures/worry-" in worry["gesture"]["image_url"]
    assert "/gestures/" not in smile["gesture"]["image_url"]  # base image
    assert worry["gesture"]["identifier"] == ""  # gesture not configured by name


def test_replacing_a_gesture_image_deletes_the_old_file(client, fake_storage):
    avatar = create_avatar(client)
    path = f"/ai-tutor/admin/avatars/{avatar['id']}/gestures/smile/asset"

    first = upload_png(client, path).json()["storage_key"]
    second = upload_png(client, path).json()["storage_key"]

    assert first != second
    assert first in fake_storage.deletions

    removed = client.delete(path)
    assert removed.status_code == 200
    assert second in fake_storage.deletions
    assert client.delete(path).status_code == 404


def test_gesture_upload_validation(client, fake_storage):
    avatar = create_avatar(client)
    base = f"/ai-tutor/admin/avatars/{avatar['id']}"

    assert upload_png(client, f"{base}/gestures/laughing/asset").status_code == 404

    wrong_type = client.post(
        f"{base}/gestures/smile/asset",
        files={"file": ("x.txt", io.BytesIO(b"hello"), "text/plain")},
    )
    assert wrong_type.status_code == 415

    fake_png = client.post(
        f"{base}/gestures/smile/asset",
        files={"file": ("x.png", io.BytesIO(b"not a png at all"), "image/png")},
    )
    assert fake_png.status_code == 400
    assert fake_storage.uploads == []


def test_gesture_test_rejects_unknown_gesture(client):
    avatar = create_avatar(client)
    response = client.post(
        f"/ai-tutor/admin/avatars/{avatar['id']}/gestures/test",
        json={"gesture": "laughing"},
    )
    assert response.status_code == 422


def test_deleting_an_avatar_removes_its_gesture_images(client, fake_storage):
    avatar = create_avatar(client)
    base = f"/ai-tutor/admin/avatars/{avatar['id']}"
    key = upload_png(client, f"{base}/gestures/angry/asset").json()["storage_key"]

    assert client.delete(base).status_code == 200
    assert key in fake_storage.deletions


def test_mouth_anchor_is_validated_and_returned_to_students(
    client, db_session, fake_storage
):
    set_role(client, "admin")
    created = client.post(
        "/ai-tutor/admin/avatars",
        json={
            "name": "Anchor",
            "persona": "Helpful.",
            "gestures": {"smile": "smile"},
            "mouth_anchor": {"x": 0.5, "y": 0.72, "width": 0.2},
        },
    )
    assert created.status_code == 201, created.text

    bad = client.post(
        "/ai-tutor/admin/avatars",
        json={
            "name": "Bad",
            "persona": "Helpful.",
            "gestures": {"smile": "smile"},
            "mouth_anchor": {"x": 1.5, "y": 0.5, "width": 0.2},
        },
    )
    assert bad.status_code == 422

    create_student_profile(db_session, user_id=1)
    set_role(client, "student")
    listing = client.get("/ai-tutor/avatars").json()
    assert listing[0]["mouth_anchor"] == {"x": 0.5, "y": 0.72, "width": 0.2}
    assert listing[0]["gesture_images"] == {}


# ---------------------------------------------------------------------------
# Role guards on every new admin route
# ---------------------------------------------------------------------------

ADMIN_ROUTES = [
    ("POST", "/ai-tutor/admin/avatars/{avatar}/gestures/test", {"gesture": "smile"}),
    ("POST", "/ai-tutor/admin/avatars/{avatar}/gestures/smile/asset", None),
    ("DELETE", "/ai-tutor/admin/avatars/{avatar}/gestures/smile/asset", None),
    ("POST", "/ai-tutor/admin/speech/preview", {"text": "Hi", "language": "English"}),
    ("POST", "/ai-tutor/admin/models/{model}/download", None),
    ("POST", "/ai-tutor/admin/models/{model}/download/cancel", None),
    ("DELETE", "/ai-tutor/admin/models/{model}/files", None),
    ("POST", "/ai-tutor/admin/models/{model}/test", None),
]


@pytest.mark.parametrize("role", ["student", "parent"])
@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ROUTES)
def test_new_admin_routes_return_403_for_non_admins(client, role, method, path, body):
    avatar = create_avatar(client)
    set_role(client, "admin")
    model = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "Local",
            "model_name": "tiny",
            "model_type": "local",
            "local_model_path": "tiny.gguf",
            "download_url": "https://huggingface.co/x/tiny.gguf",
        },
    ).json()

    set_role(client, role)
    url = path.format(avatar=avatar["id"], model=model["id"])
    kwargs = {"json": body} if body is not None else {}
    response = client.request(method, url, **kwargs)

    assert response.status_code == 403


# ---------------------------------------------------------------------------
# Chat: emotion, gesture payload and page context
# ---------------------------------------------------------------------------


def test_chat_returns_emotion_gesture_and_stores_it(client, db_session, monkeypatch):
    session = create_student_chat_session(client, db_session)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")
    monkeypatch.setattr(
        ai_tutor_router,
        "generate_ai_response",
        lambda **kwargs: "[[emotion:worry]] Take a breath, we will do it together.",
    )

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "This is too hard."},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["emotion"] == "worry"
    assert "[[" not in body["answer"]
    assert body["gesture"]["name"] == "worry"
    assert body["gesture"]["identifier"] == ""

    stored = db_session.scalar(
        select(AvatarMessage).where(AvatarMessage.id == UUID(body["message_id"]))
    )
    assert stored.emotion == "worry"
    assert stored.content == body["answer"]


def test_page_context_reaches_the_model_but_not_the_stored_question(
    client, db_session, monkeypatch
):
    session = create_student_chat_session(client, db_session)
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")
    seen = {}

    def fake_generate(**kwargs):
        seen.update(kwargs)
        return "Plants use sunlight."

    monkeypatch.setattr(ai_tutor_router, "generate_ai_response", fake_generate)

    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={
            "message": "What is this page about?",
            "page_context": {
                "book_title": "Science 5",
                "chapter_title": "Plants",
                "page_no": 12,
                "text": "Photosynthesis uses light.",
            },
        },
    )

    assert response.status_code == 200, response.text
    assert "Photosynthesis uses light." in seen["message"]
    assert "page 12" in seen["message"]
    assert "\\n" not in seen["message"]  # real newlines, never a literal \n

    user_message = db_session.scalar(
        select(AvatarMessage).where(
            AvatarMessage.session_id == UUID(session["id"]),
            AvatarMessage.role == "user",
        )
    )
    assert user_message.content == "What is this page about?"


def test_chat_rejects_invalid_page_context(client, db_session, monkeypatch):
    session = create_student_chat_session(client, db_session)
    response = client.post(
        f"/ai-tutor/sessions/{session['id']}/chat",
        json={"message": "Hi", "page_context": {"page_no": 0}},
    )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Expiring avatar links (real local storage)
# ---------------------------------------------------------------------------


def test_avatar_image_link_works_then_expires(
    client, db_session, tmp_path, monkeypatch
):
    import app.services.object_storage as storage_module

    monkeypatch.setattr(settings, "storage_provider", "local")
    monkeypatch.setattr(settings, "files_directory", str(tmp_path))
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("test-secret"))
    monkeypatch.setattr(ai_tutor_router, "get_storage", lambda: ObjectStorage())
    monkeypatch.setattr(storage_module.time, "time", lambda: 1000)

    avatar = create_avatar(client)
    assert (
        upload_png(client, f"/ai-tutor/admin/avatars/{avatar['id']}/asset").status_code
        == 200
    )

    create_student_profile(db_session, user_id=1)
    set_role(client, "student")
    image_url = client.get("/ai-tutor/avatars").json()[0]["image_url"]
    assert image_url.startswith("http://testserver/storage/files/")

    fresh = client.get(image_url.replace("http://testserver", ""))
    assert fresh.status_code == 200
    assert fresh.content == PNG

    monkeypatch.setattr(
        storage_module.time,
        "time",
        lambda: 1000 + settings.storage_signed_url_expire_seconds + 5,
    )
    expired = client.get(image_url.replace("http://testserver", ""))
    assert expired.status_code == 410
    assert expired.content != PNG


# ---------------------------------------------------------------------------
# Local models: download lifecycle
# ---------------------------------------------------------------------------


@pytest.fixture
def models_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "local_models_directory", str(tmp_path / "models"))
    monkeypatch.setattr(local_models, "validate_download_url", lambda url: None)
    yield tmp_path / "models"
    local_models.unload_model()


def serve(monkeypatch, handler):
    """Make downloads use an in-process HTTP server instead of the network."""
    real_client = httpx.Client
    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kwargs: real_client(transport=httpx.MockTransport(handler)),
    )


def create_local_model(client, **overrides):
    set_role(client, "admin")
    payload = {
        "provider": "Local",
        "model_name": "tiny-tutor",
        "model_type": "local",
        "local_model_path": "tiny.gguf",
        "download_url": "https://huggingface.co/org/tiny/resolve/main/tiny.gguf",
    }
    payload.update(overrides)
    response = client.post("/ai-tutor/admin/models", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_local_model_with_url_starts_pending(client):
    model = create_local_model(client)
    assert model["download_status"] == "pending"
    assert model["download_progress"] is None


def test_download_completes_and_verifies_checksum(client, models_dir, monkeypatch):
    serve(monkeypatch, lambda request: httpx.Response(200, content=GGUF))
    model = create_local_model(
        client, expected_sha256=hashlib.sha256(GGUF).hexdigest().upper()
    )

    response = client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    assert response.status_code == 200, response.text

    final = client.get(f"/ai-tutor/admin/models/{model['id']}").json()
    assert final["download_status"] == "ready", final
    assert final["downloaded_bytes"] == len(GGUF)
    assert final["download_progress"] == 1.0
    assert (models_dir / "tiny.gguf").read_bytes() == GGUF
    assert not (models_dir / "tiny.gguf.part").exists()


def test_download_rejects_wrong_checksum(client, models_dir, monkeypatch):
    serve(monkeypatch, lambda request: httpx.Response(200, content=GGUF))
    model = create_local_model(client, expected_sha256="0" * 64)

    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    final = client.get(f"/ai-tutor/admin/models/{model['id']}").json()

    assert final["download_status"] == "failed"
    assert "checksum" in final["download_error"]
    assert not (models_dir / "tiny.gguf").exists()
    assert not (models_dir / "tiny.gguf.part").exists()


def test_download_rejects_files_that_are_not_gguf(client, models_dir, monkeypatch):
    serve(
        monkeypatch, lambda request: httpx.Response(200, content=b"<html>nope</html>")
    )
    model = create_local_model(client)

    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    final = client.get(f"/ai-tutor/admin/models/{model['id']}").json()

    assert final["download_status"] == "failed"
    assert "GGUF" in final["download_error"]
    assert not (models_dir / "tiny.gguf").exists()


def test_download_reports_http_errors(client, models_dir, monkeypatch):
    serve(monkeypatch, lambda request: httpx.Response(404))
    model = create_local_model(client)

    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    final = client.get(f"/ai-tutor/admin/models/{model['id']}").json()

    assert final["download_status"] == "failed"
    assert "404" in final["download_error"]


def test_download_enforces_the_size_limit(client, models_dir, monkeypatch):
    monkeypatch.setattr(settings, "local_model_max_bytes", 64)
    serve(monkeypatch, lambda request: httpx.Response(200, content=GGUF))
    model = create_local_model(client)

    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    final = client.get(f"/ai-tutor/admin/models/{model['id']}").json()

    assert final["download_status"] == "failed"
    assert "LOCAL_MODEL_MAX_BYTES" in final["download_error"]
    assert not (models_dir / "tiny.gguf.part").exists()


def test_download_follows_redirects_only_to_validated_hosts(
    client, models_dir, monkeypatch
):
    def validate(url):
        if "evil.example" in url:
            raise local_models.LocalModelError("The download host is not allowed.")

    monkeypatch.setattr(local_models, "validate_download_url", validate)

    def handler(request):
        if request.url.host == "huggingface.co":
            return httpx.Response(302, headers={"location": "https://evil.example/x"})
        return httpx.Response(200, content=GGUF)

    serve(monkeypatch, handler)
    model = create_local_model(client)

    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    final = client.get(f"/ai-tutor/admin/models/{model['id']}").json()

    assert final["download_status"] == "failed"
    assert "not allowed" in final["download_error"]


def test_download_can_be_cancelled(client, db_session, models_dir, monkeypatch):
    model = create_local_model(client)
    model_id = UUID(model["id"])

    class CancellingStream(httpx.SyncByteStream):
        def __iter__(self):
            yield GGUF[:20]
            assert local_models.request_cancel(model_id) is True
            yield GGUF[20:]

    serve(
        monkeypatch,
        lambda request: httpx.Response(200, stream=CancellingStream()),
    )

    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    final = client.get(f"/ai-tutor/admin/models/{model['id']}").json()

    assert final["download_status"] == "failed"
    assert "cancelled" in final["download_error"]
    assert not (models_dir / "tiny.gguf").exists()
    assert not local_models.is_download_running(model_id)


def test_cancel_without_a_running_download_is_a_conflict(client):
    model = create_local_model(client)
    response = client.post(f"/ai-tutor/admin/models/{model['id']}/download/cancel")
    assert response.status_code == 409


def test_download_requires_a_local_model_with_a_url(client):
    set_role(client, "admin")
    external = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "OpenAI",
            "model_name": "gpt",
            "model_type": "external",
            "endpoint_url": "https://api.openai.com/v1",
            "api_key_env": "OPENAI_API_KEY",
        },
    ).json()
    assert (
        client.post(f"/ai-tutor/admin/models/{external['id']}/download").status_code
        == 422
    )

    no_url = create_local_model(client, download_url=None, model_name="manual")
    assert (
        client.post(f"/ai-tutor/admin/models/{no_url['id']}/download").status_code
        == 422
    )


def test_download_url_must_be_https_and_external_models_cannot_have_one(client):
    set_role(client, "admin")
    http_url = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "Local",
            "model_name": "x",
            "model_type": "local",
            "local_model_path": "x.gguf",
            "download_url": "http://huggingface.co/x.gguf",
        },
    )
    assert http_url.status_code == 422

    external = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "OpenAI",
            "model_name": "gpt",
            "model_type": "external",
            "endpoint_url": "https://api.openai.com/v1",
            "api_key_env": "OPENAI_API_KEY",
            "download_url": "https://huggingface.co/x.gguf",
        },
    )
    assert external.status_code == 422


def test_path_traversal_is_blocked_before_downloading(client, models_dir):
    model = create_local_model(client, local_model_path="../escape.gguf")
    response = client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    assert response.status_code == 422
    assert not (models_dir.parent / "escape.gguf").exists()


def test_downloaded_files_can_be_removed_without_deleting_the_config(
    client, models_dir, monkeypatch
):
    serve(monkeypatch, lambda request: httpx.Response(200, content=GGUF))
    model = create_local_model(client)
    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    assert (models_dir / "tiny.gguf").exists()

    response = client.delete(f"/ai-tutor/admin/models/{model['id']}/files")

    assert response.status_code == 200
    assert response.json()["download_status"] == "pending"
    assert response.json()["is_active"] is False
    assert not (models_dir / "tiny.gguf").exists()
    assert client.get(f"/ai-tutor/admin/models/{model['id']}").status_code == 200


def test_deleting_a_local_model_removes_its_file(client, models_dir, monkeypatch):
    serve(monkeypatch, lambda request: httpx.Response(200, content=GGUF))
    model = create_local_model(client)
    client.post(f"/ai-tutor/admin/models/{model['id']}/download")

    assert client.delete(f"/ai-tutor/admin/models/{model['id']}").status_code == 200
    assert not (models_dir / "tiny.gguf").exists()


@pytest.mark.parametrize(
    "url",
    [
        "http://huggingface.co/x.gguf",
        "https://user:pw@huggingface.co/x.gguf",
        "https://not-allowed.example/x.gguf",
    ],
)
def test_url_validation_blocks_unsafe_downloads(url):
    with pytest.raises(local_models.LocalModelError):
        local_models.validate_download_url(url)


def test_url_validation_blocks_private_addresses(monkeypatch):
    monkeypatch.setattr(settings, "local_model_allowed_hosts", "internal.example")
    monkeypatch.setattr(
        local_models.socket,
        "getaddrinfo",
        lambda *args, **kwargs: [(2, 1, 6, "", ("10.0.0.5", 443))],
    )
    with pytest.raises(local_models.LocalModelError, match="private"):
        local_models.validate_download_url("https://internal.example/x.gguf")


def test_url_validation_accepts_allowed_public_hosts(monkeypatch):
    monkeypatch.setattr(
        local_models.socket,
        "getaddrinfo",
        lambda *args, **kwargs: [(2, 1, 6, "", ("93.184.216.34", 443))],
    )
    local_models.validate_download_url("https://cdn.huggingface.co/x.gguf")


def test_model_paths_must_stay_inside_the_models_directory(models_dir):
    assert (
        local_models.resolve_model_path("a/b.gguf")
        == (models_dir / "a/b.gguf").resolve()
    )

    for bad in ("../x.gguf", "/etc/passwd", "a\\b.gguf", "", "."):
        with pytest.raises(local_models.LocalModelError):
            local_models.resolve_model_path(bad)


# ---------------------------------------------------------------------------
# Local models: inference
# ---------------------------------------------------------------------------


class FakeLlama:
    """Stands in for llama_cpp.Llama so inference can be tested without a model."""

    instances = []

    def __init__(self, **kwargs):
        self.kwargs = kwargs
        self.calls = []
        FakeLlama.instances.append(self)

    def create_chat_completion(self, messages, **kwargs):
        self.calls.append(messages)
        return {
            "choices": [{"message": {"content": "[[emotion:smile]] Hello learner!"}}]
        }


@pytest.fixture
def fake_llama(monkeypatch):
    FakeLlama.instances = []
    monkeypatch.setitem(
        sys.modules, "llama_cpp", types.SimpleNamespace(Llama=FakeLlama)
    )
    local_models.unload_model()
    yield FakeLlama
    local_models.unload_model()


def test_local_inference_builds_the_tutor_prompt_and_caches_the_model(
    models_dir, fake_llama
):
    models_dir.mkdir(parents=True)
    path = models_dir / "tiny.gguf"
    path.write_bytes(GGUF)

    for _ in range(2):
        answer = local_models.generate_local_response(
            model_path=path,
            persona="A kind teacher.",
            language="Urdu",
            message="Hello",
            conversation_history=[{"role": "user", "content": "Earlier"}],
        )

    assert answer == "[[emotion:smile]] Hello learner!"
    assert len(fake_llama.instances) == 1  # loaded once, reused

    messages = fake_llama.instances[0].calls[0]
    assert "A kind teacher." in messages[0]["content"]
    assert "Urdu" in messages[0]["content"]
    assert "[[emotion:" in messages[0]["content"]
    assert messages[-1] == {"role": "user", "content": "Hello"}


def test_local_inference_explains_a_missing_runtime(models_dir, monkeypatch):
    monkeypatch.setitem(sys.modules, "llama_cpp", None)  # makes import fail
    local_models.unload_model()
    models_dir.mkdir(parents=True)
    path = models_dir / "tiny.gguf"
    path.write_bytes(GGUF)

    with pytest.raises(local_models.LocalInferenceError, match="llama-cpp-python"):
        local_models.generate_local_response(
            model_path=path, persona="p", language="English", message="hi"
        )


def test_student_chats_through_a_downloaded_local_model(
    client, db_session, models_dir, fake_llama, monkeypatch
):
    serve(monkeypatch, lambda request: httpx.Response(200, content=GGUF))
    avatar = create_avatar(client)
    create_student_profile(db_session, user_id=1, language="English")
    grant_test_tutor_consent(db_session, 1)

    model = create_local_model(client, is_active=False)
    client.post(f"/ai-tutor/admin/models/{model['id']}/download")
    activated = client.patch(
        f"/ai-tutor/admin/models/{model['id']}", json={"is_active": True}
    )
    assert activated.status_code == 200, activated.text

    set_role(client, "student")
    session = client.post("/ai-tutor/sessions", json={"avatar_id": avatar["id"]})
    assert session.status_code == 201, session.text
    assert session.json()["model_config_id"] == model["id"]

    reply = client.post(
        f"/ai-tutor/sessions/{session.json()['id']}/chat",
        json={"message": "Hello"},
    )

    assert reply.status_code == 200, reply.text
    assert reply.json()["answer"] == "Hello learner!"
    assert reply.json()["emotion"] == "smile"


def test_session_ignores_a_local_model_that_is_not_ready(
    client, db_session, models_dir
):
    avatar = create_avatar(client)
    create_student_profile(db_session, user_id=1)
    grant_test_tutor_consent(db_session, 1)
    create_local_model(client, is_active=True)  # status stays "pending"

    set_role(client, "student")
    session = client.post("/ai-tutor/sessions", json={"avatar_id": avatar["id"]})

    assert session.status_code == 201
    assert session.json()["model_config_id"] is None


def test_admin_can_test_an_external_model(client, monkeypatch):
    set_role(client, "admin")
    model = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "OpenAI",
            "model_name": "gpt-4.1-mini",
            "model_type": "external",
            "endpoint_url": "https://api.openai.com/v1",
            "api_key_env": "OPENAI_API_KEY",
        },
    ).json()
    monkeypatch.setenv("OPENAI_API_KEY", "test-secret")
    monkeypatch.setattr(
        ai_tutor_router,
        "generate_ai_response",
        lambda **kwargs: "[[emotion:smile]] Welcome back!",
    )

    response = client.post(f"/ai-tutor/admin/models/{model['id']}/test")

    assert response.status_code == 200, response.text
    assert response.json() == {
        "ok": True,
        "answer": "Welcome back!",
        "emotion": "smile",
    }


def test_testing_a_model_without_an_api_key_reports_503(client, monkeypatch):
    set_role(client, "admin")
    model = client.post(
        "/ai-tutor/admin/models",
        json={
            "provider": "OpenAI",
            "model_name": "gpt",
            "model_type": "external",
            "endpoint_url": "https://api.openai.com/v1",
            "api_key_env": "OPENROUTER_API_KEY",
        },
    ).json()
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.setattr(ai_tutor_router, "dotenv_values", lambda *_: {})

    response = client.post(f"/ai-tutor/admin/models/{model['id']}/test")

    assert response.status_code == 503


def test_model_config_rows_expose_download_columns(client, db_session):
    create_local_model(client)
    row = db_session.scalar(select(AIModelConfig))
    assert row.downloaded_bytes == 0
    assert row.total_bytes is None
    assert row.download_error is None
