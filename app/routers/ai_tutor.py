import os
import uuid
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

from dotenv import dotenv_values
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.dependencies.permissions import require_roles
from app.models.ai_tutor import AIModelConfig, Avatar, AvatarMessage, AvatarSession
from app.models.family import StudentProfile
from app.models.user import User
from app.schemas.ai_tutor import (
    AIModelConfigCreate,
    AIModelConfigRead,
    AIModelConfigUpdate,
    AvatarCreate,
    AvatarRead,
    AvatarSessionCreate,
    AvatarSessionRead,
    AvatarUpdate,
    StudentAvatarRead,
    StudentChatMessageRead,
    StudentChatRequest,
    StudentChatResponse,
    StudentSessionHistoryRead,
)
from app.services.ai_tutor_provider import (
    AIProviderError,
    generate_ai_response,
)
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

    old_key = avatar.asset_storage_key
    db.delete(avatar)
    db.commit()

    if old_key:
        try:
            get_storage().delete_file(old_key)
        except ObjectStorageError:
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

    storage_key = f"avatars/{avatar.id}/{uuid.uuid4()}{extension}"
    storage = get_storage()

    try:
        storage.upload_file(
            file_bytes=file_bytes,
            object_key=storage_key,
            content_type=file.content_type,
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
        "download_status": model_config.download_status,
        "is_active": model_config.is_active,
    }
    merged_config.update(update_data)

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
    db.delete(model_config)
    db.commit()
    return {"message": "AI model configuration deleted successfully."}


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

    for avatar in avatars:
        image_url = None

        if avatar.asset_storage_key:
            try:
                signed_url = get_storage().generate_signed_url(avatar.asset_storage_key)
            except ObjectStorageError as exc:
                raise HTTPException(
                    status_code=503,
                    detail="Could not load tutor avatar images.",
                ) from exc

            image_url = (
                signed_url
                if signed_url.startswith(("http://", "https://"))
                else str(request.base_url).rstrip("/") + signed_url
            )

        results.append(
            StudentAvatarRead(
                id=avatar.id,
                name=avatar.name,
                persona=avatar.persona,
                gestures=avatar.gestures,
                image_url=image_url,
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

    profile = db.get(StudentProfile, student.id)
    language = payload.language or (
        profile.preferred_language if profile else "English"
    )

    active_model = db.scalar(
        select(AIModelConfig)
        .where(
            AIModelConfig.is_active.is_(True),
            AIModelConfig.model_type == "external",
        )
        .order_by(AIModelConfig.created_at.desc())
        .limit(1)
    )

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

    if session.model_config_id is None:
        raise HTTPException(
            status_code=503,
            detail="No AI model is configured for this session.",
        )

    model_config = db.get(AIModelConfig, session.model_config_id)

    if (
        model_config is None
        or not model_config.is_active
        or model_config.model_type != "external"
    ):
        raise HTTPException(
            status_code=503,
            detail="The session's external AI model is unavailable.",
        )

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

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="The configured AI API key is unavailable.",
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

    try:
        answer = generate_ai_response(
            endpoint_url=model_config.endpoint_url,
            api_key=api_key,
            model_name=model_config.model_name,
            persona=avatar.persona,
            language=session.language,
            message=payload.message,
            conversation_history=conversation_history,
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    message_time = datetime.now(UTC)

    db.add_all(
        [
            AvatarMessage(
                session_id=session.id,
                role="user",
                content=payload.message,
                created_at=message_time,
            ),
            AvatarMessage(
                session_id=session.id,
                role="assistant",
                content=answer,
                created_at=message_time + timedelta(microseconds=1),
            ),
        ]
    )

    db.commit()

    return StudentChatResponse(
        session_id=session.id,
        language=session.language,
        answer=answer,
    )


@student_router.get(
    "/sessions",
    response_model=list[StudentSessionHistoryRead],
)
def list_student_sessions(
    db: Session = DB,
    student: User = Student,
):
    rows = db.execute(
        select(AvatarSession, Avatar.name)
        .join(Avatar, Avatar.id == AvatarSession.avatar_id)
        .where(AvatarSession.user_id == student.id)
        .order_by(AvatarSession.started_at.desc())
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
