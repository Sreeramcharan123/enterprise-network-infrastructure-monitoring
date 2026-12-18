from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.database import db_manager, get_database
from app.core.security import get_current_user, require_roles
from app.models.common import DataMode, parse_object_id, serialize_doc, utc_now
from app.models.incident import (
    IncidentCreate,
    IncidentNoteCreate,
    IncidentResolveRequest,
    IncidentStatus,
    IncidentUpdate,
)
from app.services.audit_service import log_security_event

router = APIRouter(prefix="/incidents", tags=["Incident Management"])


@router.get("")
async def list_incidents(
    mode: DataMode = Query(default=DataMode.LIVE),
    incident_status: Optional[str] = Query(default=None, alias="status"),
    severity: Optional[str] = Query(default=None),
    _: Dict[str, Any] = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    db = get_database()
    query: Dict[str, Any] = {"is_demo": mode == DataMode.DEMO}
    if incident_status:
        query["status"] = incident_status
    if severity:
        query["severity"] = severity
    docs = await db.incidents.find(query).sort("created_at", -1).to_list(length=300)
    return [serialize_doc(d) for d in docs]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_incident(
    payload: IncidentCreate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    now = utc_now()
    device_hostname = payload.device_hostname
    if payload.device_id and not device_hostname:
        oid = parse_object_id(payload.device_id, "device_id")
        dev = await db.devices.find_one({"_id": oid})
        if dev:
            device_hostname = dev["hostname"]

    doc = {
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "severity": payload.severity.value,
        "status": IncidentStatus.OPEN.value,
        "device_id": payload.device_id,
        "device_hostname": device_hostname,
        "assigned_to": payload.assigned_to or current_user["username"],
        "category": payload.category,
        "notes": [],
        "resolution_summary": None,
        "root_cause": None,
        "is_demo": payload.is_demo,
        "data_source": "demo" if payload.is_demo else "live",
        "created_at": now,
        "updated_at": now,
        "resolved_at": None,
    }
    res = await db.incidents.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)

    await log_security_event(
        db,
        event_type="incident_created",
        severity=doc["severity"],
        device_hostname=device_hostname,
        actor=current_user["username"],
        message=f"Incident created: {doc['title']} [{doc['severity'].upper()}]",
        is_demo=payload.is_demo,
    )
    await db_manager.persist_mock_snapshot()
    return doc


@router.get("/{incident_id}")
async def get_incident(
    incident_id: str,
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(incident_id, "incident_id")
    doc = await db.incidents.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    return serialize_doc(doc)


@router.patch("/{incident_id}")
async def update_incident(
    incident_id: str,
    payload: IncidentUpdate,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(incident_id, "incident_id")
    existing = await db.incidents.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    updates = payload.model_dump(exclude_unset=True)
    if "severity" in updates and updates["severity"] is not None:
        updates["severity"] = updates["severity"].value
    if "status" in updates and updates["status"] is not None:
        updates["status"] = updates["status"].value
        if updates["status"] in ("resolved", "closed") and not existing.get("resolved_at"):
            updates["resolved_at"] = utc_now()
    updates["updated_at"] = utc_now()

    await db.incidents.update_one({"_id": oid}, {"$set": updates})
    updated = await db.incidents.find_one({"_id": oid})
    await db_manager.persist_mock_snapshot()
    return serialize_doc(updated)


@router.post("/{incident_id}/notes")
async def add_troubleshooting_note(
    incident_id: str,
    payload: IncidentNoteCreate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(incident_id, "incident_id")
    existing = await db.incidents.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    now = utc_now()
    note_entry = {
        "author": current_user["username"],
        "note": payload.note.strip(),
        "created_at": now,
    }
    next_status = existing["status"]
    if existing["status"] == "open":
        next_status = "investigating"

    await db.incidents.update_one(
        {"_id": oid},
        {
            "$push": {"notes": note_entry},
            "$set": {"status": next_status, "updated_at": now},
        },
    )
    updated = await db.incidents.find_one({"_id": oid})
    await db_manager.persist_mock_snapshot()
    return serialize_doc(updated)


@router.post("/{incident_id}/resolve")
async def resolve_incident(
    incident_id: str,
    payload: IncidentResolveRequest,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(incident_id, "incident_id")
    existing = await db.incidents.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    now = utc_now()
    note_entry = {
        "author": current_user["username"],
        "note": f"RESOLVED: {payload.resolution_summary.strip()}",
        "created_at": now,
    }
    await db.incidents.update_one(
        {"_id": oid},
        {
            "$push": {"notes": note_entry},
            "$set": {
                "status": IncidentStatus.RESOLVED.value,
                "resolution_summary": payload.resolution_summary.strip(),
                "root_cause": payload.root_cause.strip() if payload.root_cause else None,
                "resolved_at": now,
                "updated_at": now,
            },
        },
    )
    updated = await db.incidents.find_one({"_id": oid})
    await log_security_event(
        db,
        event_type="incident_resolved",
        severity="low",
        device_hostname=updated.get("device_hostname"),
        actor=current_user["username"],
        message=f"Incident resolved: {updated['title']}",
        is_demo=updated.get("is_demo", False),
    )
    await db_manager.persist_mock_snapshot()
    return serialize_doc(updated)


@router.delete("/{incident_id}")
async def delete_incident(
    incident_id: str,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(incident_id, "incident_id")
    res = await db.incidents.delete_one({"_id": oid})
    if res.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    await db_manager.persist_mock_snapshot()
    return {"deleted": True, "id": incident_id}
