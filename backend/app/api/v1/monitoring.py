import asyncio
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.database import db_manager, get_database
from app.core.security import get_current_user, require_roles
from app.models.common import DataMode, parse_object_id, serialize_doc, utc_now
from app.models.monitoring import MetricSnapshotOut
from app.services.audit_service import log_security_event
from app.services.snmp_service import poll_live_device, simulate_demo_poll

router = APIRouter(prefix="/monitoring", tags=["Network Monitoring"])


async def _poll_and_store(db, device: Dict[str, Any]) -> Dict[str, Any]:
    if device.get("is_demo"):
        snap = simulate_demo_poll(device)
    else:
        snap = await poll_live_device(device)

    res = await db.metric_snapshots.insert_one(dict(snap))
    snap["id"] = str(res.inserted_id)

    await db.devices.update_one(
        {"_id": device["_id"]},
        {
            "$set": {
                "status": snap["status"],
                "last_checked_at": snap["recorded_at"],
                "last_latency_ms": snap.get("latency_ms"),
                "uptime_seconds": snap.get("uptime_seconds"),
                "updated_at": utc_now(),
            }
        },
    )

    if snap["status"] == "offline":
        await log_security_event(
            db,
            event_type="snmp_poll_offline",
            severity="high",
            device_hostname=device["hostname"],
            source_ip=device["ip_address"],
            actor="snmp-poller",
            message=snap.get("error_message") or f"Device {device['hostname']} unreachable during SNMP poll",
            is_demo=bool(device.get("is_demo", False)),
        )
    return snap


@router.post("/poll/{device_id}", response_model=MetricSnapshotOut)
async def poll_single_device(
    device_id: str,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> MetricSnapshotOut:
    db = get_database()
    oid = parse_object_id(device_id, "device_id")
    device = await db.devices.find_one({"_id": oid})
    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    snap = await _poll_and_store(db, device)
    await db_manager.persist_mock_snapshot()
    return MetricSnapshotOut(**snap)


@router.post("/poll-all")
async def poll_all_devices(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    is_demo = mode == DataMode.DEMO
    devices = await db.devices.find({"is_demo": is_demo}).to_list(length=500)
    if not devices:
        return {
            "data_mode": mode.value,
            "is_demo": is_demo,
            "polled_count": 0,
            "results": [],
            "message": f"No devices found in {mode.value.upper()} inventory to poll",
        }

    results = await asyncio.gather(*[_poll_and_store(db, d) for d in devices])
    await db_manager.persist_mock_snapshot()
    return {
        "data_mode": mode.value,
        "is_demo": is_demo,
        "polled_count": len(results),
        "results": [MetricSnapshotOut(**r) for r in results],
    }


@router.get("/latest")
async def get_latest_device_metrics(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    is_demo = mode == DataMode.DEMO
    snaps = (
        await db.metric_snapshots.find({"is_demo": is_demo})
        .sort("recorded_at", -1)
        .to_list(length=1000)
    )
    latest_map: Dict[str, Dict[str, Any]] = {}
    for s in snaps:
        did = s.get("device_id")
        if did and did not in latest_map:
            latest_map[did] = serialize_doc(s)

    return {
        "data_mode": mode.value,
        "is_demo": is_demo,
        "items": list(latest_map.values()),
    }


@router.get("/metrics")
async def get_metric_history(
    mode: DataMode = Query(default=DataMode.LIVE),
    device_id: Optional[str] = Query(default=None),
    limit: int = Query(default=60, ge=1, le=500),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    is_demo = mode == DataMode.DEMO
    query: Dict[str, Any] = {"is_demo": is_demo}
    if device_id:
        parse_object_id(device_id, "device_id")
        query["device_id"] = device_id

    docs = (
        await db.metric_snapshots.find(query)
        .sort("recorded_at", -1)
        .to_list(length=limit)
    )
    items = [serialize_doc(d) for d in reversed(docs)]
    return {
        "data_mode": mode.value,
        "is_demo": is_demo,
        "count": len(items),
        "items": items,
    }
