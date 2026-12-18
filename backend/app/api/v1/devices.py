from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.database import db_manager, get_database
from app.core.security import get_current_user, require_roles
from app.models.common import DataMode, parse_object_id, serialize_doc, utc_now
from app.models.device import DeviceCreate, DeviceOut, DeviceStatus, DeviceType, DeviceUpdate
from app.services.audit_service import log_security_event
from app.services.snmp_service import check_tcp_reachability, poll_live_device, simulate_demo_poll

router = APIRouter(prefix="/devices", tags=["Device Management"])


@router.get("", response_model=List[DeviceOut])
async def list_devices(
    mode: DataMode = Query(default=DataMode.LIVE),
    device_type: Optional[DeviceType] = Query(default=None),
    device_status: Optional[DeviceStatus] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    _: Dict[str, Any] = Depends(get_current_user),
) -> List[DeviceOut]:
    db = get_database()
    query: Dict[str, Any] = {"is_demo": mode == DataMode.DEMO}
    if device_type:
        query["device_type"] = device_type.value
    if device_status:
        query["status"] = device_status.value
    if search:
        rx = {"$regex": search.strip(), "$options": "i"}
        query["$or"] = [{"hostname": rx}, {"ip_address": rx}, {"location": rx}, {"vendor": rx}]

    docs = await db.devices.find(query).sort("hostname", 1).to_list(length=500)
    return [DeviceOut(**serialize_doc(d)) for d in docs]


@router.post("", response_model=DeviceOut, status_code=status.HTTP_201_CREATED)
async def create_device(
    payload: DeviceCreate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> DeviceOut:
    db = get_database()
    existing = await db.devices.find_one(
        {"ip_address": payload.ip_address, "is_demo": payload.is_demo}
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Device with IP {payload.ip_address} already exists in {'DEMO' if payload.is_demo else 'LIVE'} inventory",
        )

    now = utc_now()
    existing_count = await db.devices.count_documents({"is_demo": payload.is_demo})
    pos_x = payload.position_x if payload.position_x is not None else float(140 + (existing_count % 4) * 220)
    pos_y = payload.position_y if payload.position_y is not None else float(80 + (existing_count // 4) * 160)

    doc = payload.model_dump()
    doc["device_type"] = payload.device_type.value
    doc["snmp"] = payload.snmp.model_dump()
    doc["snmp"]["version"] = payload.snmp.version.value
    doc["status"] = DeviceStatus.UNKNOWN.value
    doc["data_source"] = "demo" if payload.is_demo else "live"
    doc["last_checked_at"] = None
    doc["last_latency_ms"] = None
    doc["uptime_seconds"] = None
    doc["zabbix_host_id"] = None
    doc["position_x"] = pos_x
    doc["position_y"] = pos_y
    doc["created_at"] = now
    doc["updated_at"] = now

    res = await db.devices.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)

    await log_security_event(
        db,
        event_type="device_created",
        severity="low",
        device_hostname=doc["hostname"],
        source_ip=doc["ip_address"],
        actor=current_user["username"],
        message=f"Added {doc['device_type']} '{doc['hostname']}' ({doc['ip_address']}) [{doc['data_source'].upper()}]",
        is_demo=payload.is_demo,
    )
    await db_manager.persist_mock_snapshot()
    return DeviceOut(**doc)


@router.get("/{device_id}", response_model=DeviceOut)
async def get_device(
    device_id: str,
    _: Dict[str, Any] = Depends(get_current_user),
) -> DeviceOut:
    db = get_database()
    oid = parse_object_id(device_id, "device_id")
    doc = await db.devices.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    return DeviceOut(**serialize_doc(doc))


@router.put("/{device_id}", response_model=DeviceOut)
async def update_device(
    device_id: str,
    payload: DeviceUpdate,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> DeviceOut:
    db = get_database()
    oid = parse_object_id(device_id, "device_id")
    existing = await db.devices.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return DeviceOut(**serialize_doc(existing))

    if "ip_address" in updates and updates["ip_address"] != existing["ip_address"]:
        dup = await db.devices.find_one(
            {
                "ip_address": updates["ip_address"],
                "is_demo": existing.get("is_demo", False),
                "_id": {"$ne": oid},
            }
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Another device already uses IP {updates['ip_address']}",
            )

    if "device_type" in updates and updates["device_type"] is not None:
        updates["device_type"] = updates["device_type"].value
    if "status" in updates and updates["status"] is not None:
        updates["status"] = updates["status"].value
    if "snmp" in updates and updates["snmp"] is not None:
        updates["snmp"]["version"] = payload.snmp.version.value

    updates["updated_at"] = utc_now()
    await db.devices.update_one({"_id": oid}, {"$set": updates})
    updated = await db.devices.find_one({"_id": oid})

    await log_security_event(
        db,
        event_type="device_updated",
        severity="low",
        device_hostname=updated["hostname"],
        source_ip=updated["ip_address"],
        actor=current_user["username"],
        message=f"Updated configuration for '{updated['hostname']}'",
        is_demo=updated.get("is_demo", False),
    )
    await db_manager.persist_mock_snapshot()
    return DeviceOut(**serialize_doc(updated))


@router.delete("/{device_id}", status_code=status.HTTP_200_OK)
async def delete_device(
    device_id: str,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(device_id, "device_id")
    existing = await db.devices.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    await db.devices.delete_one({"_id": oid})
    await db.topology_links.delete_many(
        {"$or": [{"source_device_id": device_id}, {"target_device_id": device_id}]}
    )
    await log_security_event(
        db,
        event_type="device_deleted",
        severity="medium",
        device_hostname=existing["hostname"],
        source_ip=existing["ip_address"],
        actor=current_user["username"],
        message=f"Removed device '{existing['hostname']}' ({existing['ip_address']})",
        is_demo=existing.get("is_demo", False),
    )
    await db_manager.persist_mock_snapshot()
    return {"deleted": True, "id": device_id}


@router.post("/{device_id}/check-availability")
async def check_device_availability(
    device_id: str,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(device_id, "device_id")
    device = await db.devices.find_one({"_id": oid})
    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    now = utc_now()
    if device.get("is_demo"):
        snap = simulate_demo_poll(device)
        new_status = snap["status"]
        latency = snap["latency_ms"]
        message = snap["error_message"] or "[DEMO] Simulated availability check succeeded"
    else:
        tcp_ok, tcp_latency, tcp_err = await check_tcp_reachability(
            device["ip_address"], int(device.get("management_port", 22))
        )
        if tcp_ok:
            new_status = "online"
            latency = tcp_latency
            message = f"TCP port {device.get('management_port', 22)} reachable in {tcp_latency} ms"
        elif device.get("snmp", {}).get("enabled"):
            snap = await poll_live_device(device)
            new_status = snap["status"]
            latency = snap["latency_ms"]
            message = snap["error_message"] or "SNMP poll completed"
        else:
            new_status = "offline"
            latency = None
            message = tcp_err or "Host unreachable"

    await db.devices.update_one(
        {"_id": oid},
        {
            "$set": {
                "status": new_status,
                "last_checked_at": now,
                "last_latency_ms": latency,
                "updated_at": now,
            }
        },
    )
    updated = await db.devices.find_one({"_id": oid})
    await db_manager.persist_mock_snapshot()
    return {
        "device": DeviceOut(**serialize_doc(updated)),
        "reachable": new_status == "online",
        "latency_ms": latency,
        "message": message,
        "is_demo": bool(device.get("is_demo", False)),
    }
