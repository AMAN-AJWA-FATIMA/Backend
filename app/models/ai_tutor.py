from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Avatar(Base):
    __tablename__ = "avatars"
    __table_args__ = (Index("ix_avatars_is_active", "is_active"),)

    id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid4
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    persona: Mapped[str] = mapped_column(Text, nullable=False)
    gestures: Mapped[dict] = mapped_column(JSON, nullable=False)
    asset_storage_key: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    # Optional per-gesture images: {"smile": "<storage key>", ...}
    gesture_asset_keys: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Where the animated mouth sits on a custom image, as fractions of the
    # image size: {"x": 0.5, "y": 0.7, "width": 0.2}
    mouth_anchor: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class AIModelConfig(Base):
    __tablename__ = "ai_model_configs"
    __table_args__ = (Index("ix_ai_model_configs_is_active", "is_active"),)

    id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid4
    )
    provider: Mapped[str] = mapped_column(String(50), nullable=False)
    model_name: Mapped[str] = mapped_column(String(150), nullable=False)
    model_type: Mapped[str] = mapped_column(String(20), nullable=False)
    endpoint_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    api_key_env: Mapped[str | None] = mapped_column(String(100), nullable=True)
    local_model_path: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    download_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="not_required",
        server_default="not_required",
    )
    # Local model download management
    download_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    expected_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    downloaded_bytes: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0, server_default="0"
    )
    total_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    download_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class AvatarSession(Base):
    __tablename__ = "avatar_sessions"

    id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid4
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    avatar_id: Mapped[UUID] = mapped_column(
        ForeignKey("avatars.id", ondelete="RESTRICT"), nullable=False
    )
    model_config_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ai_model_configs.id", ondelete="SET NULL"), nullable=True
    )
    language: Mapped[str] = mapped_column(
        String(20), nullable=False, default="English", server_default="English"
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    ended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    __table_args__ = (
        Index("ix_avatar_sessions_user_id", "user_id"),
        Index("ix_avatar_sessions_avatar_id", "avatar_id"),
        Index("ix_avatar_sessions_model_config_id", "model_config_id"),
    )


class AvatarMessage(Base):
    __tablename__ = "avatar_messages"

    id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid4
    )
    session_id: Mapped[UUID] = mapped_column(
        ForeignKey("avatar_sessions.id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # Gesture the tutor used for an assistant message (replayed from history)
    emotion: Mapped[str | None] = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_avatar_messages_session_created", "session_id", "created_at"),
    )
