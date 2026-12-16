from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

GESTURE_NAMES = {"smile", "worry", "angry", "thinking", "listening"}


class AvatarCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    persona: str = Field(min_length=1)
    gestures: dict[str, str]

    @field_validator("gestures")
    @classmethod
    def validate_gestures(cls, value):
        if not value:
            raise ValueError("At least one gesture must be provided.")

        if set(value) - GESTURE_NAMES:
            raise ValueError("Unsupported gesture name.")

        if any(not asset.strip() for asset in value.values()):
            raise ValueError("Gesture values cannot be empty.")

        return value


class AvatarUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    persona: str | None = Field(default=None, min_length=1)
    gestures: dict[str, str] | None = None
    is_active: bool | None = None

    @field_validator("gestures")
    @classmethod
    def validate_gestures(cls, value):
        if value is None:
            return value
        if not value:
            raise ValueError("At least one gesture must be provided.")
        if set(value) - GESTURE_NAMES:
            raise ValueError("Unsupported gesture name.")
        if any(not asset.strip() for asset in value.values()):
            raise ValueError("Gesture values cannot be empty.")
        return value

    @model_validator(mode="after")
    def validate_non_empty(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class AvatarRead(BaseModel):
    id: UUID
    name: str
    persona: str
    gestures: dict[str, str]
    asset_storage_key: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AIModelConfigCreate(BaseModel):
    provider: str = Field(min_length=1, max_length=50)
    model_name: str = Field(min_length=1, max_length=150)
    model_type: Literal["external", "local"]
    endpoint_url: str | None = Field(default=None, max_length=2048)
    api_key_env: str | None = Field(default=None, max_length=100)
    local_model_path: str | None = Field(default=None, max_length=1024)
    download_status: Literal[
        "not_required", "pending", "downloading", "ready", "failed"
    ] = "not_required"
    is_active: bool = False

    @field_validator("api_key_env")
    @classmethod
    def validate_env_name(cls, value):
        allowed_names = {"OPENAI_API_KEY", "OPENROUTER_API_KEY"}
        if value is not None and value not in allowed_names:
            raise ValueError(
                "api_key_env must be OPENAI_API_KEY or OPENROUTER_API_KEY."
            )
        return value

    @model_validator(mode="after")
    def validate_model_fields(self):
        if self.model_type == "external":
            if not self.endpoint_url:
                raise ValueError("External models require endpoint_url.")
            if not self.api_key_env:
                raise ValueError("External models require api_key_env.")
            if self.local_model_path:
                raise ValueError("External models cannot use local_model_path.")
        else:
            if not self.local_model_path:
                raise ValueError("Local models require local_model_path.")
            if self.endpoint_url or self.api_key_env:
                raise ValueError("Local models cannot use endpoint_url or api_key_env.")
        return self


class AIModelConfigUpdate(BaseModel):
    provider: str | None = Field(default=None, min_length=1, max_length=50)
    model_name: str | None = Field(default=None, min_length=1, max_length=150)
    endpoint_url: str | None = Field(default=None, max_length=2048)
    api_key_env: str | None = Field(default=None, max_length=100)
    local_model_path: str | None = Field(default=None, max_length=1024)
    download_status: (
        Literal["not_required", "pending", "downloading", "ready", "failed"] | None
    ) = None
    is_active: bool | None = None

    @field_validator("api_key_env")
    @classmethod
    def validate_env_name(cls, value):
        allowed_names = {"OPENAI_API_KEY", "OPENROUTER_API_KEY"}
        if value is not None and value not in allowed_names:
            raise ValueError(
                "api_key_env must be OPENAI_API_KEY or OPENROUTER_API_KEY."
            )
        return value

    @model_validator(mode="after")
    def validate_non_empty(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class AIModelConfigRead(BaseModel):
    id: UUID
    provider: str
    model_name: str
    model_type: str
    endpoint_url: str | None
    api_key_env: str | None
    local_model_path: str | None
    download_status: str
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudentAvatarRead(BaseModel):
    id: UUID
    name: str
    persona: str
    gestures: dict[str, str]
    image_url: str | None = None


class AvatarSessionCreate(BaseModel):
    avatar_id: UUID
    language: Literal["English", "Urdu"] | None = None


class AvatarSessionRead(BaseModel):
    id: UUID
    avatar_id: UUID
    model_config_id: UUID | None
    language: Literal["English", "Urdu"]
    started_at: datetime
    ended_at: datetime | None

    model_config = ConfigDict(from_attributes=True)


class StudentChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("message")
    @classmethod
    def validate_message(cls, value):
        if not value.strip():
            raise ValueError("Message cannot be empty.")
        return value.strip()


class StudentChatResponse(BaseModel):
    session_id: UUID
    language: Literal["English", "Urdu"]
    answer: str


class StudentChatMessageRead(BaseModel):
    id: UUID
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudentSessionHistoryRead(BaseModel):
    id: UUID
    avatar_id: UUID
    avatar_name: str
    language: Literal["English", "Urdu"]
    started_at: datetime
    ended_at: datetime | None
