from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict

from bson import ObjectId
from fastapi import HTTPException, status


class DataMode(str, Enum):
    LIVE = "live"
    DEMO = "demo"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def parse_object_id(value: str, field_name: str = "id") -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid ObjectId format for {field_name}: '{value}'",
        )
    return ObjectId(value)


def serialize_doc(doc: Dict[str, Any]) -> Dict[str, Any]:
    if not doc:
        return doc
    result = dict(doc)
    if "_id" in result:
        result["id"] = str(result.pop("_id"))
    for key, val in list(result.items()):
        if isinstance(val, ObjectId):
            result[key] = str(val)
    return result
