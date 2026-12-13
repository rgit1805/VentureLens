
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    startup_id: UUID
    filename: str
    file_type: str
    processing_status: str
    processing_error: str | None
    created_at: datetime
    updated_at: datetime
