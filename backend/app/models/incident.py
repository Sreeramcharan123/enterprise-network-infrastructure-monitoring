from datetime import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field


class IncidentSeverity(str, Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class IncidentStatus(str, Enum):
    OPEN = "open"
    INVESTIGATING = "investigating"
    MITIGATED = "mitigated"
    RESOLVED = "resolved"
    CLOSED = "closed"


class IncidentNote(BaseModel):
    author: str
    note: str
    created_at: datetime


class IncidentCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=180)
    description: str = Field(..., min_length=5, max_length=3000)
    severity: IncidentSeverity = IncidentSeverity.MEDIUM
    device_id: Optional[str] = None
    device_hostname: Optional[str] = Field(default=None, max_length=128)
    assigned_to: Optional[str] = Field(default="noc-tier1", max_length=80)
    category: str = Field(default="network", min_length=2, max_length=64)
    is_demo: bool = False


class IncidentUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=180)
    description: Optional[str] = Field(default=None, min_length=5, max_length=3000)
    severity: Optional[IncidentSeverity] = None
    status: Optional[IncidentStatus] = None
    assigned_to: Optional[str] = Field(default=None, max_length=80)


class IncidentNoteCreate(BaseModel):
    note: str = Field(..., min_length=2, max_length=2000)


class IncidentResolveRequest(BaseModel):
    resolution_summary: str = Field(..., min_length=5, max_length=2000)
    root_cause: Optional[str] = Field(default=None, max_length=1000)
