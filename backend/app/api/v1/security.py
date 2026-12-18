from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.database import db_manager, get_database
from app.core.security import get_current_user, require_roles
from app.models.common import DataMode, parse_object_id, serialize_doc, utc_now
from app.models.security import (
    FirewallRuleAuditCreate,
    FirewallRuleAuditUpdate,
    SecurityEventCreate,
    SecurityIncidentCreate,
    SecurityIncidentUpdate,
)
from app.services.audit_service import log_security_event

router = APIRouter(prefix="/security", tags=["Security Monitoring"])


@router.get("/firewalls")
async def list_firewalls(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    db = get_database()
    docs = (
        await db.devices.find({"is_demo": mode == DataMode.DEMO, "device_type": "firewall"})
        .sort("hostname", 1)
        .to_list(length=200)
    )
    return [serialize_doc(d) for d in docs]


@router.get("/incidents")
async def list_security_incidents(
    mode: DataMode = Query(default=DataMode.LIVE),
    severity: Optional[str] = Query(default=None),
    _: Dict[str, Any] = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    db = get_database()
    query: Dict[str, Any] = {"is_demo": mode == DataMode.DEMO}
    if severity:
        query["severity"] = severity
    docs = await db.security_incidents.find(query).sort("created_at", -1).to_list(length=200)
    return [serialize_doc(d) for d in docs]


@router.post("/incidents", status_code=status.HTTP_201_CREATED)
async def create_security_incident(
    payload: SecurityIncidentCreate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    now = utc_now()
    doc = payload.model_dump()
    doc["severity"] = payload.severity.value
    doc["status"] = "open"
    doc["remediation_notes"] = ""
    doc["data_source"] = "demo" if payload.is_demo else "live"
    doc["created_at"] = now
    doc["updated_at"] = now
    res = await db.security_incidents.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)

    await log_security_event(
        db,
        event_type="security_incident_created",
        severity=doc["severity"],
        source_ip=doc["source_ip"],
        device_hostname=doc.get("target_hostname"),
        actor=current_user["username"],
        message=f"Security incident opened: {doc['title']} (src {doc['source_ip']})",
        is_demo=payload.is_demo,
    )
    await db_manager.persist_mock_snapshot()
    return doc


@router.patch("/incidents/{incident_id}")
async def update_security_incident(
    incident_id: str,
    payload: SecurityIncidentUpdate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(incident_id, "incident_id")
    existing = await db.security_incidents.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Security incident not found")

    updates = payload.model_dump(exclude_unset=True)
    if "status" in updates and updates["status"] is not None:
        updates["status"] = updates["status"].value
    if "severity" in updates and updates["severity"] is not None:
        updates["severity"] = updates["severity"].value
    updates["updated_at"] = utc_now()

    await db.security_incidents.update_one({"_id": oid}, {"$set": updates})
    updated = await db.security_incidents.find_one({"_id": oid})

    await log_security_event(
        db,
        event_type="security_incident_updated",
        severity=updated["severity"],
        source_ip=updated.get("source_ip"),
        device_hostname=updated.get("target_hostname"),
        actor=current_user["username"],
        message=f"Security incident '{updated['title']}' updated to status '{updated['status']}'",
        is_demo=updated.get("is_demo", False),
    )
    await db_manager.persist_mock_snapshot()
    return serialize_doc(updated)


@router.get("/rules")
async def list_firewall_rules(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    db = get_database()
    docs = (
        await db.firewall_rules.find({"is_demo": mode == DataMode.DEMO})
        .sort("audited_at", -1)
        .to_list(length=300)
    )
    return [serialize_doc(d) for d in docs]


@router.post("/rules", status_code=status.HTTP_201_CREATED)
async def create_firewall_rule_audit(
    payload: FirewallRuleAuditCreate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    now = utc_now()
    doc = payload.model_dump()
    doc["data_source"] = "demo" if payload.is_demo else "live"
    doc["audited_at"] = now
    res = await db.firewall_rules.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)

    await log_security_event(
        db,
        event_type="firewall_rule_audit",
        severity="high" if payload.compliance_status == "non_compliant" else "low",
        device_hostname=payload.firewall_hostname,
        actor=current_user["username"],
        message=f"Rule '{payload.rule_name}' on {payload.firewall_hostname} audited as {payload.compliance_status}",
        is_demo=payload.is_demo,
    )
    await db_manager.persist_mock_snapshot()
    return doc


@router.patch("/rules/{rule_id}")
async def update_firewall_rule_audit(
    rule_id: str,
    payload: FirewallRuleAuditUpdate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(rule_id, "rule_id")
    existing = await db.firewall_rules.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Firewall rule audit record not found")

    updates = payload.model_dump(exclude_unset=True)
    updates["audited_at"] = utc_now()
    await db.firewall_rules.update_one({"_id": oid}, {"$set": updates})
    updated = await db.firewall_rules.find_one({"_id": oid})
    await log_security_event(
        db,
        event_type="firewall_rule_audit",
        severity="medium",
        device_hostname=updated["firewall_hostname"],
        actor=current_user["username"],
        message=f"Updated audit for rule '{updated['rule_name']}' -> {updated['compliance_status']}",
        is_demo=updated.get("is_demo", False),
    )
    await db_manager.persist_mock_snapshot()
    return serialize_doc(updated)


@router.delete("/rules/{rule_id}")
async def delete_firewall_rule_audit(
    rule_id: str,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(rule_id, "rule_id")
    res = await db.firewall_rules.delete_one({"_id": oid})
    if res.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Firewall rule audit record not found")
    await db_manager.persist_mock_snapshot()
    return {"deleted": True, "id": rule_id}


@router.get("/events")
async def list_security_events(
    mode: DataMode = Query(default=DataMode.LIVE),
    severity: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    _: Dict[str, Any] = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    db = get_database()
    query: Dict[str, Any] = {"is_demo": mode == DataMode.DEMO}
    if severity:
        query["severity"] = severity
    docs = await db.security_events.find(query).sort("timestamp", -1).to_list(length=limit)
    return [serialize_doc(d) for d in docs]


@router.post("/events", status_code=status.HTTP_201_CREATED)
async def create_security_event(
    payload: SecurityEventCreate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    doc = await log_security_event(
        db,
        event_type=payload.event_type,
        severity=payload.severity.value,
        source_ip=payload.source_ip,
        device_hostname=payload.device_hostname,
        actor=current_user["username"],
        message=payload.message,
        is_demo=payload.is_demo,
    )
    await db_manager.persist_mock_snapshot()
    return doc
