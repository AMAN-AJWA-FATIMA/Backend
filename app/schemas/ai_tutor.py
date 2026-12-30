import re
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

GESTURE_NAMES = {"smile", "worry", "angry", "thinking", "listening"}
GestureName = Literal["smile", "worry", "angry", "thinking", "listening"]
SHA256_PATTERN = re.compile(r"^[0-9a-fA-F]{64}$")


def check_download_url(value: str | None) -> str | None:
    if value is None:
        return value
    parts = urlsplit(value)
    if parts.scheme != "https" or not parts.hostname or parts.username:
        raise ValueError("download_url must be an https URL without credentials.")
    return value


def check_sha256(value: str | None) -> str | None:
    if value is None:
        return value
    if not SHA256_PATTERN.match(value):
        raise ValueError("expected_sha256 must be 64 hexadecimal characters.")
    return value.lower()


class MouthAnchor(BaseModel):
    """Position of the animated mouth on a custom image (fractions of size)."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(ge=0.02, le=0.6)


class AvatarCreate(BaseModel):
    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Avatar name cannot be empty.")
        return value

    name: str = Field(min_length=1, max_length=100)
    persona: str = Field(min_length=1)
    gestures: dict[str, str]
    mouth_anchor: MouthAnchor | None = None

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
    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, value):
        if value is None:
            raise ValueError("Avatar name cannot be null.")
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("Avatar name cannot be empty.")
        return value

    name: str | None = Field(default=None, min_length=1, max_length=100)
    persona: str | None = Field(default=None, min_length=1)
    gestures: dict[str, str] | None = None
    mouth_anchor: MouthAnchor | None = None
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
    gesture_asset_keys: dict[str, str] | None = None
    mouth_anchor: MouthAnchor | None = None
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
    download_url: str | None = Field(default=None, max_length=2048)
    expected_sha256: str | None = Field(default=None, max_length=64)
    download_status: Literal[
        "not_required", "pending", "downloading", "ready", "failed"
    ] = "not_required"
    is_active: bool = False

    @field_validator("download_url")
    @classmethod
    def validate_download_url(cls, value):
        return check_download_url(value)

    @field_validator("expected_sha256")
    @classmethod
    def validate_sha256(cls, value):
        return check_sha256(value)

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
            if self.download_url or self.expected_sha256:
                raise ValueError("External models cannot use download settings.")
        else:
            if not self.local_model_path:
                raise ValueError("Local models require local_model_path.")
            if self.endpoint_url or self.api_key_env:
                raise ValueError("Local models cannot use endpoint_url or api_key_env.")
            if self.expected_sha256 and not self.download_url:
                raise ValueError("expected_sha256 requires download_url.")
            if self.download_url and self.download_status == "not_required":
                self.download_status = "pending"
        return self


class AIModelConfigUpdate(BaseModel):
    provider: str | None = Field(default=None, min_length=1, max_length=50)
    model_name: str | None = Field(default=None, min_length=1, max_length=150)
    endpoint_url: str | None = Field(default=None, max_length=2048)
    api_key_env: str | None = Field(default=None, max_length=100)
    local_model_path: str | None = Field(default=None, max_length=1024)
    download_url: str | None = Field(default=None, max_length=2048)
    expected_sha256: str | None = Field(default=None, max_length=64)
    download_status: (
        Literal["not_required", "pending", "downloading", "ready", "failed"] | None
    ) = None
    is_active: bool | None = None

    @field_validator("download_url")
    @classmethod
    def validate_download_url(cls, value):
        return check_download_url(value)

    @field_validator("expected_sha256")
    @classmethod
    def validate_sha256(cls, value):
        return check_sha256(value)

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
    download_url: str | None = None
    expected_sha256: str | None = None
    download_status: str
    downloaded_bytes: int = 0
    total_bytes: int | None = None
    download_error: str | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @computed_field
    @property
    def download_progress(self) -> float | None:
        """Download completion between 0 and 1, when the size is known."""
        if not self.total_bytes:
            return None
        return min(1.0, self.downloaded_bytes / self.total_bytes)


VisemeName = Literal[
    "REST",
    "MBP",
    "FV",
    "TH",
    "AA",
    "EH",
    "IH",
    "OH",
    "UW",
    "SH",
    "SZ",
    "TDN",
    "KG",
    "NEUT",
]


class VisemeSegment(BaseModel):
    """One mouth shape held from ``start_ms`` to ``end_ms`` of the audio."""

    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)
    viseme: VisemeName
    phoneme: str


class SpeechResponse(BaseModel):
    """Spoken audio plus the data a client needs to lip-sync it."""

    language: Literal["English", "Urdu"]
    engine: str = "espeak-ng"
    sample_rate: int
    duration_ms: int
    audio_mime: str = "audio/wav"
    audio_base64: str
    visemes: list[VisemeSegment]
    energy_hop_ms: int
    energy: list[int]


class SpeechPreviewRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    language: Literal["English", "Urdu"] = "English"

    @field_validator("text")
    @classmethod
    def strip_text(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Text cannot be blank.")
        return value


class GesturePayload(BaseModel):
    """Everything a client needs to render one tutor gesture."""

    name: GestureName
    identifier: str = ""
    image_url: str | None = None


class GestureTestRequest(BaseModel):
    gesture: GestureName
    speaking: bool = False


class GestureTestResponse(BaseModel):
    gesture: GesturePayload
    speaking: bool


class ModelTestResponse(BaseModel):
    ok: bool
    answer: str
    emotion: GestureName


class StudentAvatarRead(BaseModel):
    id: UUID
    name: str
    persona: str
    gestures: dict[str, str]
    image_url: str | None = None
    gesture_images: dict[str, str] = Field(default_factory=dict)
    mouth_anchor: MouthAnchor | None = None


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


class PageContext(BaseModel):
    """Curriculum page the student is reading while asking a question."""

    book_title: str = Field(default="", max_length=200)
    chapter_title: str = Field(default="", max_length=200)
    page_no: int = Field(gt=0)
    text: str = Field(default="", max_length=6000)


class StudentChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    page_context: PageContext | None = None

    @field_validator("message")
    @classmethod
    def validate_message(cls, value):
        if not value.strip():
            raise ValueError("Message cannot be empty.")
        return value.strip()


class StudentChatResponse(BaseModel):
    session_id: UUID
    message_id: UUID | None = None
    language: Literal["English", "Urdu"]
    answer: str
    emotion: GestureName = "smile"
    gesture: GesturePayload | None = None


class StudentChatMessageRead(BaseModel):
    id: UUID
    role: Literal["user", "assistant"]
    content: str
    emotion: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudentSessionHistoryRead(BaseModel):
    id: UUID
    avatar_id: UUID
    avatar_name: str
    language: Literal["English", "Urdu"]
    started_at: datetime
    ended_at: datetime | None
