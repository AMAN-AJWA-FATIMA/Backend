from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ReadingProgressSave(BaseModel):
    page_no: int = Field(gt=0)
    time_spent_seconds: int = Field(default=0, ge=0, le=86400)


class ReadingProgressRead(BaseModel):
    book_id: UUID
    page_no: int
    time_spent_seconds: int
    last_read_at: datetime

    model_config = ConfigDict(from_attributes=True)
