from typing import Any, Dict, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.common import utc_now


async def log_security_event(
    db: AsyncIOMotorDatabase,
    *,
    event_type: str,
    severity: str,
    message: str,
    source_ip: Optional[str] = None,
    device_hostname: Optional[str] = None,
    actor: Optional[str] = None,
    is_demo: bool = False,
) -> Dict[str, Any]:
    doc = {
        "event_type": event_type,
        "severity": severity,
        "source_ip": source_ip,
        "device_hostname": device_hostname,
        "actor": actor,
        "message": message,
        "is_demo": is_demo,
        "data_source": "demo" if is_demo else "live",
        "timestamp": utc_now(),
    }
    res = await db.security_events.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)
    return doc
