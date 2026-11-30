from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class BookmarkCreate(BaseModel):
    book_id: UUID
    page_no: int = Field(gt=0)


class BookmarkRead(BaseModel):
    id: UUID
    book_id: UUID
    page_no: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
