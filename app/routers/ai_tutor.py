import base64
import os
import uuid
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

from dotenv import dotenv_values
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.database import get_db
from app.dependencies.permissions import require_roles
from app.models.ai_tutor import AIModelConfig, Avatar, AvatarMessage, AvatarSession
from app.models.family import FamilyLink, StudentProfile
from app.models.user import User
from app.schemas.ai_tutor import (
    GESTURE_NAMES,
    AIModelConfigCreate,
    AIModelConfigRead,
    AIModelConfigUpdate,
    AvatarCreate,
    AvatarRead,
    AvatarSessionCreate,
    AvatarSessionRead,
    AvatarUpdate,
    GestureTestRequest,
    GestureTestResponse,
    ModelTestResponse,
    SpeechPreviewRequest,
    SpeechResponse,
    StudentAvatarRead,
    StudentChatMessageRead,
    StudentChatRequest,
    StudentChatResponse,
    StudentSessionHistoryRead,
)
from app.services import local_models, speech_synthesis
from app.services.ai_tutor_provider import (
    AIProviderError,
    generate_ai_response,
)
from app.services.avatar_emotion import resolve_emotion
from app.services.avatar_gestures import build_gesture_payload
from app.services.object_storage import ObjectStorage, ObjectStorageError

router = APIRouter(prefix="/ai-tutor/admin", tags=["AI Tutor Administration"])
student_router = APIRouter(prefix="/ai-tutor", tags=["AI Tutor"])
Student = Depends(require_roles("student"))
DB = Depends(get_db)
Admin = Depends(require_roles("admin"))

MAX_AVATAR_SIZE = 10 * 1024 * 1024

ALLOWED_AVATAR_IMAGES = {
    "image/jpeg": (".jpg", b"\xff\xd8\xff"),
    "image/png": (".png", b"\x89PNG\r\n\x1a\n"),
    "image/webp": (".webp", None),
}


def require_tutor_consent(db: Session, student_id: int) -> StudentProfile:
    profile = db.get(StudentProfile, student_id)
    if profile is None:
        raise HTTPException(status_code=403, detail="Student profile is required.")

    dob = profile.date_of_birth
    if dob is None:
        raise HTTPException(
            status_code=403,
            detail="Student date of birth is required before using the AI tutor.",
        )

    today = datetime.now(UTC).date()
    if dob > today:
        raise HTTPException(
            status_code=403,
            detail="Student date of birth cannot be in the future.",
        )

    age = today.year - dob.year
    if (today.month, today.day) < (dob.month, dob.day):
        age -= 1

    # Adults can use the AI tutor without parental consent.
    if age >= 18:
        return profile

    if (
        not profile.parent_consent_given
        or profile.parent_consent_date is None
        or profile.consent_parent_id is None
    ):
        raise HTTPException(
            status_code=403,
            detail="Parent consent is required before using the AI tutor.",
        )

    linked = db.scalar(
        select(FamilyLink).where(
            FamilyLink.parent_id == profile.consent_parent_id,
            FamilyLink.student_id == student_id,
        )
    )
    if linked is None:
        raise HTTPException(
            status_code=403,
            detail="Recorded consent is not associated with a currently linked parent.",
        )

    return profile


def get_storage() -> ObjectStorage:
    try:
        return ObjectStorage()
    except ObjectStorageError as exc:
        raise HTTPException(
            status_code=503,
            detail="Object storage is not configured.",
        ) from exc


def get_avatar_or_404(db: Session, avatar_id: uuid.UUID) -> Avatar:
    avatar = db.get(Avatar, avatar_id)
    if avatar is None:
        raise HTTPException(status_code=404, detail="Avatar not found.")
    return avatar


def get_model_or_404(db: Session, model_id: uuid.UUID) -> AIModelConfig:
    model = db.get(AIModelConfig, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="AI model configuration not found.")
    return model


def absolute_url(request: Request, signed_url: str) -> str:
    """Local storage returns relative links; make them absolute for clients."""
    if signed_url.startswith(("http://", "https://")):
        return signed_url
    return str(request.base_url).rstrip("/") + signed_url


def sign_asset_url(request: Request, storage: ObjectStorage, key: str) -> str:
    try:
        return absolute_url(request, storage.generate_signed_url(key))
    except ObjectStorageError as exc:
        raise HTTPException(
            status_code=503,
            detail="Could not generate avatar asset URL.",
        ) from exc


def read_validated_image(file: UploadFile) -> tuple[bytes, str, str]:
    """Read an uploaded avatar image and verify its type, size and signature.

    Returns ``(bytes, extension, content_type)``.
    """
    if file.content_type not in ALLOWED_AVATAR_IMAGES:
        raise HTTPException(
            status_code=415,
            detail="Only JPEG, PNG, and WebP avatar images are allowed.",
        )

    file_bytes = file.file.read(MAX_AVATAR_SIZE + 1)

    if len(file_bytes) > MAX_AVATAR_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Avatar image exceeds the 10 MB limit.",
        )

    extension, signature = ALLOWED_AVATAR_IMAGES[file.content_type]

    valid_signature = (
        file_bytes.startswith(signature)
        if signature is not None
        else (
            len(file_bytes) >= 12
            and file_bytes.startswith(b"RIFF")
            and file_bytes[8:12] == b"WEBP"
        )
    )

    if not valid_signature:
        raise HTTPException(
            status_code=400,
            detail="Image content does not match its declared type.",
        )

    return file_bytes, extension, file.content_type


def delete_storage_keys(storage: ObjectStorage, keys) -> None:
    """Best-effort cleanup; the database no longer references these files."""
    for key in keys:
        if not key:
            continue
        try:
            storage.delete_file(key)
        except ObjectStorageError:
            pass


def resolve_api_key(model_config: AIModelConfig) -> str | None:
    """Find the API key for an external model without ever storing it."""
    env_name = model_config.api_key_env or ""
    api_key = os.environ.get(env_name)

    if not api_key and env_name:
        env_file = Path(__file__).resolve().parents[2] / ".env"
        api_key = dotenv_values(env_file).get(env_name)

    if (
        not api_key
        and model_config.api_key_env == "OPENAI_API_KEY"
        and settings.openai_api_key is not None
    ):
        api_key = settings.openai_api_key.get_secret_value()

    return api_key


def run_model(
    model_config: AIModelConfig,
    *,
    persona: str,
    language: str,
    message: str,
    conversation_history: list[dict[str, str]] | None = None,
) -> str:
    """Generate a reply with whichever kind of model is configured."""
    if model_config.model_type == "external":
        api_key = resolve_api_key(model_config)

        if not api_key:
            raise HTTPException(
                status_code=503,
                detail="The configured AI API key is unavailable.",
            )

        try:
            return generate_ai_response(
                endpoint_url=model_config.endpoint_url,
                api_key=api_key,
                model_name=model_config.model_name,
                persona=persona,
                language=language,
                message=message,
                conversation_history=conversation_history,
            )
        except AIProviderError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    try:
        model_path = local_models.require_ready_model_file(model_config)
    except local_models.LocalModelError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    try:
        return local_models.generate_local_response(
            model_path=model_path,
            persona=persona,
            language=language,
            message=message,
            conversation_history=conversation_history,
        )
    except local_models.LocalInferenceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


def speech_response(text: str, language: str) -> SpeechResponse:
    """Synthesise ``text`` and shape it for the API."""
    try:
        result = speech_synthesis.synthesize(text, language)
    except speech_synthesis.SpeechUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except speech_synthesis.SpeechSynthesisError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return SpeechResponse(
        language=result.language,
        sample_rate=result.sample_rate,
        duration_ms=result.duration_ms,
        audio_base64=base64.b64encode(result.wav_bytes).decode("ascii"),
        visemes=result.visemes,
        energy_hop_ms=speech_synthesis.ENERGY_HOP_MS,
        energy=result.energy,
    )


def find_usable_model(db: Session) -> AIModelConfig | None:
    """Newest active model that can answer right now."""
    candidates = db.scalars(
        select(AIModelConfig)
        .where(AIModelConfig.is_active.is_(True))
        .order_by(AIModelConfig.created_at.desc())
    ).all()

    for candidate in candidates:
        if candidate.model_type == "external":
            return candidate
        if candidate.model_type == "local" and candidate.download_status == "ready":
            return candidate

    return None


# -------------------------------------------------------------------
# Avatar administration
# -------------------------------------------------------------------


@router.post("/avatars", response_model=AvatarRead, status_code=201)
def create_avatar(
    payload: AvatarCreate,
    db: Session = DB,
    admin: User = Admin,
):
    avatar = Avatar(**payload.model_dump())
    db.add(avatar)
    db.commit()
    db.refresh(avatar)
    return avatar


@router.get("/avatars", response_model=list[AvatarRead])
def list_avatars(
    db: Session = DB,
    admin: User = Admin,
):
    return db.scalars(select(Avatar).order_by(Avatar.created_at.desc())).all()


@router.get("/avatars/{avatar_id}", response_model=AvatarRead)
def get_avatar(
    avatar_id: uuid.UUID,
    db: Session = DB,
    admin: User = Admin,
):
    return get_avatar_or_404(db, avatar_id)


@router.patch("/avatars/{avatar_id}", response_model=AvatarRead)
def update_avatar(
    avatar_id: uuid.UUID,
    payload: AvatarUpdate,
    db: Session = DB,
    admin: User = Admin,
):
    avatar = get_avatar_or_404(db, avatar_id)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(avatar, field, value)

    db.commit()
    db.refresh(avatar)
    return avatar


@router.delete("/avatars/{avatar_id}")
def delete_avatar(
    avatar_id: uuid.UUID,
    db: Session = DB,
    admin: User = Admin,
):
    avatar = get_avatar_or_404(db, avatar_id)

    existing_session = db.scalar(
        select(AvatarSession.id).where(AvatarSession.avatar_id == avatar_id).limit(1)
    )
    if existing_session is not None:
        raise HTTPException(
            status_code=409,
            detail="Avatar cannot be deleted because it has learning sessions.",
        )

    old_keys = [avatar.asset_storage_key, *(avatar.gesture_asset_keys or {}).values()]
    db.delete(avatar)
    db.commit()

    if any(old_keys):
        try:
            delete_storage_keys(get_storage(), old_keys)
        except HTTPException:
            # The database reference is already removed.
            pass

    return {"message": "Avatar deleted successfully."}


@router.post("/avatars/{avatar_id}/asset")
def upload_avatar_asset(
    avatar_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = DB,
    admin: User = Admin,
):
    avatar = get_avatar_or_404(db, avatar_id)
    file_bytes, extension, content_type = read_validated_image(file)

    storage_key = f"avatars/{avatar.id}/{uuid.uuid4()}{extension}"
    storage = get_storage()

    try:
        storage.upload_file(
            file_bytes=file_bytes,
            object_key=storage_key,
            content_type=content_type,
        )
    except ObjectStorageError as exc:
        raise HTTPException(
            status_code=503,
            detail="Avatar asset upload failed.",
        ) from exc

    old_key = avatar.asset_storage_key
    avatar.asset_storage_key = storage_key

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
        "message": "Avatar asset uploaded successfully.",
        "avatar_id": str(avatar.id),
        "storage_key": storage_key,
    }


@router.get("/avatars/{avatar_id}/asset")
def get_avatar_asset_url(
    avatar_id: uuid.UUID,
    request: Request,
    db: Session = DB,
    admin: User = Admin,
):
    avatar = get_avatar_or_404(db, avatar_id)

    if not avatar.asset_storage_key:
        raise HTTPException(status_code=404, detail="Avatar asset not found.")

    try:
        signed_url = get_storage().generate_signed_url(avatar.asset_storage_key)
    except ObjectStorageError as exc:
        raise HTTPException(
            status_code=503,
            detail="Could not generate avatar asset URL.",
        ) from exc

    return {
        "avatar_id": str(avatar.id),
        "url": (
            signed_url
            if signed_url.startswith(("http://", "https://"))
            else str(request.base_url).rstrip("/") + signed_url
        ),
        "expires_in": settings.storage_signed_url_expire_seconds,
    }


@router.post("/avatars/{avatar_id}/gestures/{gesture}/asset")
def upload_gesture_asset(
    avatar_id: uuid.UUID,
    gesture: str,
    file: UploadFile = File(...),
    db: Session = DB,
    admin: User = Admin,
):
    """Upload the image shown for one gesture (smile, worry, ...)."""
    if gesture not in GESTURE_NAMES:
        raise HTTPException(status_code=404, detail="Unsupported gesture name.")

    avatar = get_avatar_or_404(db, avatar_id)
    file_bytes, extension, content_type = read_validated_image(file)

    storage_key = f"avatars/{avatar.id}/gestures/{gesture}-{uuid.uuid4()}{extension}"
    storage = get_storage()

    try:
        storage.upload_file(
            file_bytes=file_bytes,
            object_key=storage_key,
            content_type=content_type,
        )
    except ObjectStorageError as exc:
        raise HTTPException(
            status_code=503,
            detail="Gesture image upload failed.",
        ) from exc

    gesture_keys = dict(avatar.gesture_asset_keys or {})
    old_key = gesture_keys.get(gesture)
    gesture_keys[gesture] = storage_key
    avatar.gesture_asset_keys = gesture_keys

    try:
        db.commit()
    except Exception:
        db.rollback()
        delete_storage_keys(storage, [storage_key])
        raise

    delete_storage_keys(storage, [old_key])

    return {
        "message": "Gesture image uploaded successfully.",
        "avatar_id": str(avatar.id),
        "gesture": gesture,
        "storage_key": storage_key,
    }


@router.delete("/avatars/{avatar_id}/gestures/{gesture}/asset")
def delete_gesture_asset(
    avatar_id: uuid.UUID,
    gesture: str,
    db: Session = DB,
    admin: User = Admin,
):
    if gesture not in GESTURE_NAMES:
        raise HTTPException(status_code=404, detail="Unsupported gesture name.")

    avatar = get_avatar_or_404(db, avatar_id)
    gesture_keys = dict(avatar.gesture_asset_keys or {})
    old_key = gesture_keys.pop(gesture, None)

    if old_key is None:
        raise HTTPException(status_code=404, detail="Gesture image not found.")

    avatar.gesture_asset_keys = gesture_keys or None
    db.commit()

    delete_storage_keys(get_storage(), [old_key])

    return {"message": "Gesture image deleted successfully."}


@router.post(
    "/avatars/{avatar_id}/gestures/test",
    response_model=GestureTestResponse,
)
def test_avatar_gesture(
    avatar_id: uuid.UUID,
    payload: GestureTestRequest,
    request: Request,
    db: Session = DB,
    admin: User = Admin,
):
    """Return the exact payload a student's client receives for a gesture."""
    avatar = get_avatar_or_404(db, avatar_id)
    storage = get_storage()

    gesture = build_gesture_payload(
        avatar,
        payload.gesture,
        lambda key: sign_asset_url(request, storage, key),
    )

    return {"gesture": gesture, "speaking": payload.speaking}


@router.post("/speech/preview", response_model=SpeechResponse)
def preview_speech(
    payload: SpeechPreviewRequest,
    db: Session = DB,
    admin: User = Admin,
):
    """Speak sample text so an admin can check lip-sync for a language."""
    db.commit()  # the sign-in check used a connection; release it first
    return speech_response(payload.text, payload.language)


# -------------------------------------------------------------------
# AI model configuration administration
# -------------------------------------------------------------------


@router.post("/models", response_model=AIModelConfigRead, status_code=201)
def create_model_config(
    payload: AIModelConfigCreate,
    db: Session = DB,
    admin: User = Admin,
):
    model_config = AIModelConfig(**payload.model_dump())
    db.add(model_config)
    db.commit()
    db.refresh(model_config)
    return model_config


@router.get("/models", response_model=list[AIModelConfigRead])
def list_model_configs(
    db: Session = DB,
    admin: User = Admin,
):
    return db.scalars(
        select(AIModelConfig).order_by(AIModelConfig.created_at.desc())
    ).all()


@router.get("/models/{model_id}", response_model=AIModelConfigRead)
def get_model_config(
    model_id: uuid.UUID,
    db: Session = DB,
    admin: User = Admin,
):
    return get_model_or_404(db, model_id)


@router.patch("/models/{model_id}", response_model=AIModelConfigRead)
def update_model_config(
    model_id: uuid.UUID,
    payload: AIModelConfigUpdate,
    db: Session = DB,
    admin: User = Admin,
):
    model_config = get_model_or_404(db, model_id)

    update_data = payload.model_dump(exclude_unset=True)

    merged_config = {
        "provider": model_config.provider,
        "model_name": model_config.model_name,
        "model_type": model_config.model_type,
        "endpoint_url": model_config.endpoint_url,
        "api_key_env": model_config.api_key_env,
        "local_model_path": model_config.local_model_path,
        "download_url": model_config.download_url,
        "expected_sha256": model_config.expected_sha256,
        "download_status": model_config.download_status,
        "is_active": model_config.is_active,
    }
    merged_config.update(update_data)

    if local_models.is_download_running(model_config.id) and (
        {"local_model_path", "download_url", "expected_sha256"} & update_data.keys()
    ):
        raise HTTPException(
            status_code=409,
            detail="Cancel the running download before changing its settings.",
        )

    try:
        AIModelConfigCreate.model_validate(merged_config)
    except ValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    for field, value in update_data.items():
        setattr(model_config, field, value)

    db.commit()
    db.refresh(model_config)
    return model_config


@router.delete("/models/{model_id}")
def delete_model_config(
    model_id: uuid.UUID,
    db: Session = DB,
    admin: User = Admin,
):
    model_config = get_model_or_404(db, model_id)

    if local_models.is_download_running(model_config.id):
        raise HTTPException(
            status_code=409,
            detail="Cancel the running download before deleting this model.",
        )

    if model_config.model_type == "local":
        try:
            local_models.delete_model_files(model_config)
        except local_models.LocalModelError as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc

    db.delete(model_config)
    db.commit()
    return {"message": "AI model configuration deleted successfully."}


@router.post("/models/{model_id}/download", response_model=AIModelConfigRead)
def start_model_download(
    model_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: Session = DB,
    admin: User = Admin,
):
    """Start downloading a local model in the background."""
    model_config = get_model_or_404(db, model_id)

    if model_config.model_type != "local":
        raise HTTPException(
            status_code=422,
            detail="Only local models can be downloaded.",
        )

    if not model_config.download_url:
        raise HTTPException(
            status_code=422,
            detail="Set a download_url before starting a download.",
        )

    if local_models.is_download_running(model_config.id):
        raise HTTPException(status_code=409, detail="A download is already running.")

    try:
        local_models.validate_download_url(model_config.download_url)
        local_models.resolve_model_path(model_config.local_model_path)
    except local_models.LocalModelError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    model_config.download_status = "downloading"
    model_config.download_error = None
    model_config.downloaded_bytes = 0
    model_config.total_bytes = None
    db.commit()
    db.refresh(model_config)

    session_factory = sessionmaker(
        bind=db.get_bind(), autoflush=False, autocommit=False
    )
    background_tasks.add_task(
        local_models.run_download, model_config.id, session_factory
    )

    return model_config


@router.post("/models/{model_id}/download/cancel", response_model=AIModelConfigRead)
def cancel_model_download(
    model_id: uuid.UUID,
    db: Session = DB,
    admin: User = Admin,
):
    model_config = get_model_or_404(db, model_id)

    if not local_models.request_cancel(model_config.id):
        raise HTTPException(status_code=409, detail="No download is running.")

    return model_config


@router.delete("/models/{model_id}/files", response_model=AIModelConfigRead)
def delete_downloaded_model_files(
    model_id: uuid.UUID,
    db: Session = DB,
    admin: User = Admin,
):
    """Remove the downloaded file from the server but keep the configuration."""
    model_config = get_model_or_404(db, model_id)

    if model_config.model_type != "local":
        raise HTTPException(status_code=422, detail="Only local models have files.")

    if local_models.is_download_running(model_config.id):
        raise HTTPException(
            status_code=409,
            detail="Cancel the running download first.",
        )

    try:
        local_models.delete_model_files(model_config)
    except local_models.LocalModelError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    model_config.download_status = "pending" if model_config.download_url else "failed"
    model_config.download_error = (
        None if model_config.download_url else "Files removed."
    )
    model_config.downloaded_bytes = 0
    model_config.total_bytes = None
    model_config.is_active = False
    db.commit()
    db.refresh(model_config)

    return model_config


@router.post("/models/{model_id}/test", response_model=ModelTestResponse)
def test_model_configuration(
    model_id: uuid.UUID,
    db: Session = DB,
    admin: User = Admin,
):
    """Send a short prompt to confirm the model really answers."""
    model_config = get_model_or_404(db, model_id)

    model_snapshot = AIModelConfig(
        provider=model_config.provider,
        model_name=model_config.model_name,
        model_type=model_config.model_type,
        endpoint_url=model_config.endpoint_url,
        api_key_env=model_config.api_key_env,
        local_model_path=model_config.local_model_path,
        download_status=model_config.download_status,
        is_active=model_config.is_active,
    )

    db.commit()

    prompt = "Greet the student in one short, friendly sentence."
    answer = run_model(
        model_snapshot,
        persona="A warm, encouraging tutor.",
        language="English",
        message=prompt,
    )
    emotion, clean_answer = resolve_emotion(prompt, answer)

    return {"ok": True, "answer": clean_answer, "emotion": emotion}


# -------------------------------------------------------------------
# Student learning sessions
# -------------------------------------------------------------------


@student_router.get("/avatars", response_model=list[StudentAvatarRead])
def list_student_avatars(
    request: Request,
    db: Session = DB,
    student: User = Student,
):
    avatars = db.scalars(
        select(Avatar)
        .where(Avatar.is_active.is_(True))
        .order_by(Avatar.created_at.desc())
    ).all()

    results = []
    storage = None

    for avatar in avatars:
        image_url = None
        gesture_images = {}

        if avatar.asset_storage_key or avatar.gesture_asset_keys:
            storage = storage or get_storage()

            try:
                if avatar.asset_storage_key:
                    image_url = absolute_url(
                        request,
                        storage.generate_signed_url(avatar.asset_storage_key),
                    )

                for gesture, key in (avatar.gesture_asset_keys or {}).items():
                    gesture_images[gesture] = absolute_url(
                        request, storage.generate_signed_url(key)
                    )
            except ObjectStorageError as exc:
                raise HTTPException(
                    status_code=503,
                    detail="Could not load tutor avatar images.",
                ) from exc

        results.append(
            StudentAvatarRead(
                id=avatar.id,
                name=avatar.name,
                persona=avatar.persona,
                gestures=avatar.gestures,
                image_url=image_url,
                gesture_images=gesture_images,
                mouth_anchor=avatar.mouth_anchor,
            )
        )

    return results


@student_router.post(
    "/sessions",
    response_model=AvatarSessionRead,
    status_code=201,
)
def start_student_session(
    payload: AvatarSessionCreate,
    db: Session = DB,
    student: User = Student,
):
    avatar = db.scalar(
        select(Avatar).where(
            Avatar.id == payload.avatar_id,
            Avatar.is_active.is_(True),
        )
    )

    if avatar is None:
        raise HTTPException(status_code=404, detail="Active tutor avatar not found.")

    profile = require_tutor_consent(db, student.id)
    language = payload.language or (
        profile.preferred_language if profile else "English"
    )

    active_model = find_usable_model(db)

    session = AvatarSession(
        user_id=student.id,
        avatar_id=avatar.id,
        model_config_id=active_model.id if active_model else None,
        language=language,
    )

    db.add(session)
    db.commit()
    db.refresh(session)

    return session


@student_router.post(
    "/sessions/{session_id}/end",
    response_model=AvatarSessionRead,
)
def end_student_session(
    session_id: uuid.UUID,
    db: Session = DB,
    student: User = Student,
):
    session = db.scalar(
        select(AvatarSession).where(
            AvatarSession.id == session_id,
            AvatarSession.user_id == student.id,
        )
    )

    if session is None:
        raise HTTPException(status_code=404, detail="Learning session not found.")

    if session.ended_at is None:
        session.ended_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(session)

    return session


@student_router.get(
    "/sessions/{session_id}/messages",
    response_model=list[StudentChatMessageRead],
)
def get_student_chat_history(
    session_id: uuid.UUID,
    db: Session = DB,
    student: User = Student,
):
    session = db.scalar(
        select(AvatarSession).where(
            AvatarSession.id == session_id,
            AvatarSession.user_id == student.id,
        )
    )
    if session is None:
        raise HTTPException(status_code=404, detail="Learning session not found.")
    require_tutor_consent(db, student.id)
    return db.scalars(
        select(AvatarMessage)
        .where(AvatarMessage.session_id == session_id)
        .order_by(AvatarMessage.created_at.asc(), AvatarMessage.id.asc())
    ).all()


@student_router.post(
    "/sessions/{session_id}/chat",
    response_model=StudentChatResponse,
)
def student_chat(
    session_id: uuid.UUID,
    payload: StudentChatRequest,
    request: Request,
    db: Session = DB,
    student: User = Student,
):
    session = db.scalar(
        select(AvatarSession).where(
            AvatarSession.id == session_id,
            AvatarSession.user_id == student.id,
        )
    )

    if session is None:
        raise HTTPException(status_code=404, detail="Learning session not found.")

    if session.ended_at is not None:
        raise HTTPException(status_code=409, detail="Learning session has ended.")

    require_tutor_consent(db, student.id)

    if session.model_config_id is None:
        raise HTTPException(
            status_code=503,
            detail="No AI model is configured for this session.",
        )

    model_config = db.get(AIModelConfig, session.model_config_id)

    if model_config is None or not model_config.is_active:
        raise HTTPException(
            status_code=503,
            detail="The session's AI model is unavailable.",
        )

    avatar = db.get(Avatar, session.avatar_id)

    if avatar is None:
        raise HTTPException(status_code=404, detail="Tutor avatar not found.")

    history = db.scalars(
        select(AvatarMessage)
        .where(AvatarMessage.session_id == session.id)
        .order_by(AvatarMessage.created_at.desc(), AvatarMessage.id.desc())
        .limit(12)
    ).all()
    conversation_history = [
        {"role": item.role, "content": item.content} for item in reversed(history)
    ]

    # The page the student is reading is sent to the model with the question,
    # but only the question itself is stored in the conversation history.
    model_message = payload.message

    if payload.page_context is not None:
        context = payload.page_context
        model_message = (
            f"I am studying {context.book_title or 'my curriculum'}"
            f"{', chapter ' + context.chapter_title if context.chapter_title else ''}"
            f", page {context.page_no}.\n"
            f"Page content:\n{context.text}\n\n"
            f"Student question: {payload.message}"
        )

    # Snapshot provider inputs and release the SQLAlchemy connection before inference.
    session_id_value = session.id
    session_language = session.language
    model_snapshot = AIModelConfig(
        provider=model_config.provider,
        model_name=model_config.model_name,
        model_type=model_config.model_type,
        endpoint_url=model_config.endpoint_url,
        api_key_env=model_config.api_key_env,
        local_model_path=model_config.local_model_path,
        download_status=model_config.download_status,
        is_active=model_config.is_active,
    )
    persona_snapshot = avatar.persona
    db.commit()
    raw_answer = run_model(
        model_snapshot,
        persona=persona_snapshot,
        language=session_language,
        message=model_message,
        conversation_history=conversation_history,
    )
    emotion, answer = resolve_emotion(payload.message, raw_answer)

    message_time = datetime.now(UTC)

    assistant_message = AvatarMessage(
        session_id=session_id_value,
        role="assistant",
        content=answer,
        emotion=emotion,
        created_at=message_time + timedelta(microseconds=1),
    )
    db.add_all(
        [
            AvatarMessage(
                session_id=session_id_value,
                role="user",
                content=payload.message,
                created_at=message_time,
            ),
            assistant_message,
        ]
    )

    db.commit()

    storage = None
    if avatar.asset_storage_key or avatar.gesture_asset_keys:
        storage = get_storage()

    gesture = build_gesture_payload(
        avatar,
        emotion,
        lambda key: sign_asset_url(request, storage, key),
    )

    return StudentChatResponse(
        session_id=session_id_value,
        message_id=assistant_message.id,
        language=session_language,
        answer=answer,
        emotion=emotion,
        gesture=gesture,
    )


@student_router.post(
    "/sessions/{session_id}/messages/{message_id}/speech",
    response_model=SpeechResponse,
)
def speak_tutor_message(
    session_id: uuid.UUID,
    message_id: uuid.UUID,
    db: Session = DB,
    student: User = Student,
):
    """Audio and viseme timeline for one of the tutor's own replies.

    Only replies in the student's own sessions can be spoken, so this cannot
    be used as a general text-to-speech service or to read other students'
    conversations.
    """
    message = db.scalar(
        select(AvatarMessage)
        .join(AvatarSession, AvatarSession.id == AvatarMessage.session_id)
        .where(
            AvatarMessage.id == message_id,
            AvatarMessage.session_id == session_id,
            AvatarMessage.role == "assistant",
            AvatarSession.user_id == student.id,
        )
    )

    if message is None:
        raise HTTPException(status_code=404, detail="Tutor message not found.")
    require_tutor_consent(db, student.id)
    session = db.get(AvatarSession, session_id)
    content, language = message.content, session.language

    # Synthesis is slow; hand the database connection back before starting it.
    db.commit()

    return speech_response(content, language)


@student_router.get(
    "/sessions",
    response_model=list[StudentSessionHistoryRead],
)
def list_student_sessions(
    limit: int = Query(default=3, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    db: Session = DB,
    student: User = Student,
):
    require_tutor_consent(db, student.id)

    rows = db.execute(
        select(AvatarSession, Avatar.name)
        .join(Avatar, Avatar.id == AvatarSession.avatar_id)
        .where(AvatarSession.user_id == student.id)
        .order_by(AvatarSession.started_at.desc(), AvatarSession.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    return [
        {
            "id": session.id,
            "avatar_id": session.avatar_id,
            "avatar_name": avatar_name,
            "language": session.language,
            "started_at": session.started_at,
            "ended_at": session.ended_at,
        }
        for session, avatar_name in rows
    ]
