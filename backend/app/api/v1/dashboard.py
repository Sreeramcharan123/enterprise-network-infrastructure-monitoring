from collections import defaultdict
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, Query

from app.core.database import get_database
from app.core.security import get_current_user
from app.models.common import DataMode, serialize_doc

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary")
async def get_dashboard_summary(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    is_demo = mode == DataMode.DEMO
    query_filter = {"is_demo": is_demo}

    devices = await db.devices.find(query_filter).to_list(length=1000)
    total_devices = len(devices)
    online_devices = sum(1 for d in devices if d.get("status") == "online")
    offline_devices = sum(1 for d in devices if d.get("status") == "offline")
    degraded_devices = sum(1 for d in devices if d.get("status") == "degraded")
    unknown_devices = sum(1 for d in devices if d.get("status") == "unknown")

    availability_pct = (
        round((online_devices / total_devices) * 100.0, 2) if total_devices > 0 else None
    )

    # Fetch recent metric snapshots for this mode
    snapshots = (
        await db.metric_snapshots.find(query_filter)
        .sort("recorded_at", -1)
        .to_list(length=500)
    )

    latest_by_device: Dict[str, Dict[str, Any]] = {}
    for snap in snapshots:
        dev_id = snap.get("device_id")
        if dev_id and dev_id not in latest_by_device:
            latest_by_device[dev_id] = snap

    cpu_values = [s["cpu_pct"] for s in latest_by_device.values() if s.get("cpu_pct") is not None]
    mem_values = [s["memory_pct"] for s in latest_by_device.values() if s.get("memory_pct") is not None]
    avg_cpu_pct = round(sum(cpu_values) / len(cpu_values), 2) if cpu_values else None
    avg_memory_pct = round(sum(mem_values) / len(mem_values), 2) if mem_values else None

    in_vals = [s["in_traffic_mbps"] for s in latest_by_device.values() if s.get("in_traffic_mbps") is not None]
    out_vals = [s["out_traffic_mbps"] for s in latest_by_device.values() if s.get("out_traffic_mbps") is not None]
    total_in_mbps = round(sum(in_vals), 2) if in_vals else None
    total_out_mbps = round(sum(out_vals), 2) if out_vals else None

    # Build aggregated time-series for Dashboard charts (grouped by minute)
    buckets: Dict[str, Dict[str, List[float]]] = defaultdict(
        lambda: {"cpu": [], "memory": [], "in_mbps": [], "out_mbps": []}
    )
    for snap in reversed(snapshots[:240]):
        rec_at = snap.get("recorded_at")
        if not rec_at:
            continue
        label = rec_at.strftime("%H:%M")
        if snap.get("cpu_pct") is not None:
            buckets[label]["cpu"].append(float(snap["cpu_pct"]))
        if snap.get("memory_pct") is not None:
            buckets[label]["memory"].append(float(snap["memory_pct"]))
        if snap.get("in_traffic_mbps") is not None:
            buckets[label]["in_mbps"].append(float(snap["in_traffic_mbps"]))
        if snap.get("out_traffic_mbps") is not None:
            buckets[label]["out_mbps"].append(float(snap["out_traffic_mbps"]))

    traffic_series = []
    resource_series = []
    for label, vals in list(buckets.items())[-16:]:
        traffic_series.append(
            {
                "time": label,
                "inbound_mbps": round(sum(vals["in_mbps"]), 2) if vals["in_mbps"] else 0.0,
                "outbound_mbps": round(sum(vals["out_mbps"]), 2) if vals["out_mbps"] else 0.0,
            }
        )
        resource_series.append(
            {
                "time": label,
                "cpu_pct": round(sum(vals["cpu"]) / len(vals["cpu"]), 2) if vals["cpu"] else 0.0,
                "memory_pct": round(sum(vals["memory"]) / len(vals["memory"]), 2) if vals["memory"] else 0.0,
            }
        )

    # Active incidents
    active_incidents_raw = (
        await db.incidents.find(
            {"is_demo": is_demo, "status": {"$in": ["open", "investigating", "mitigated"]}}
        )
        .sort("created_at", -1)
        .to_list(length=50)
    )
    active_incidents = [serialize_doc(i) for i in active_incidents_raw]

    # Recent alerts (combine security events + active/failed polls + open security incidents)
    recent_events = (
        await db.security_events.find(query_filter)
        .sort("timestamp", -1)
        .to_list(length=10)
    )
    recent_alerts: List[Dict[str, Any]] = []
    for inc in active_incidents[:5]:
        recent_alerts.append(
            {
                "id": inc["id"],
                "source": "incident",
                "title": inc["title"],
                "severity": inc["severity"],
                "target": inc.get("device_hostname") or "Infrastructure",
                "timestamp": inc["created_at"],
                "is_demo": is_demo,
            }
        )
    for ev in recent_events[:6]:
        ev_s = serialize_doc(ev)
        recent_alerts.append(
            {
                "id": ev_s["id"],
                "source": ev_s.get("event_type", "security"),
                "title": ev_s["message"],
                "severity": ev_s.get("severity", "medium"),
                "target": ev_s.get("device_hostname") or ev_s.get("source_ip") or "NOC",
                "timestamp": ev_s["timestamp"],
                "is_demo": is_demo,
            }
        )
    recent_alerts.sort(key=lambda item: str(item.get("timestamp", "")), reverse=True)

    type_breakdown = {
        "router": sum(1 for d in devices if d.get("device_type") == "router"),
        "switch": sum(1 for d in devices if d.get("device_type") == "switch"),
        "firewall": sum(1 for d in devices if d.get("device_type") == "firewall"),
        "server": sum(1 for d in devices if d.get("device_type") == "server"),
    }

    return {
        "data_mode": mode.value,
        "is_demo": is_demo,
        "kpis": {
            "total_devices": total_devices,
            "online_devices": online_devices,
            "offline_devices": offline_devices,
            "degraded_devices": degraded_devices,
            "unknown_devices": unknown_devices,
            "availability_pct": availability_pct,
            "avg_cpu_pct": avg_cpu_pct,
            "avg_memory_pct": avg_memory_pct,
            "total_in_mbps": total_in_mbps,
            "total_out_mbps": total_out_mbps,
            "active_incidents_count": len(active_incidents),
        },
        "device_type_breakdown": type_breakdown,
        "traffic_series": traffic_series,
        "resource_series": resource_series,
        "active_incidents": active_incidents[:8],
        "recent_alerts": recent_alerts[:10],
    }
