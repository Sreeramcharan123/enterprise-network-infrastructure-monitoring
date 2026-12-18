from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.database import db_manager, get_database
from app.core.security import get_current_user, require_roles
from app.models.common import DataMode, parse_object_id, serialize_doc, utc_now
from app.models.topology import TopologyLinkCreate, TopologyLinkOut, TopologyPositionsBatch

router = APIRouter(prefix="/topology", tags=["Network Topology"])


@router.get("")
async def get_topology_graph(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    is_demo = mode == DataMode.DEMO

    devices = await db.devices.find({"is_demo": is_demo}).to_list(length=500)
    links = await db.topology_links.find({"is_demo": is_demo}).to_list(length=1000)

    # Fetch latest metrics per device to enrich node details
    latest_metrics: Dict[str, Dict[str, Any]] = {}
    snaps = (
        await db.metric_snapshots.find({"is_demo": is_demo})
        .sort("recorded_at", -1)
        .to_list(length=500)
    )
    for s in snaps:
        did = s.get("device_id")
        if did and did not in latest_metrics:
            latest_metrics[did] = s

    nodes = []
    vlans_seen = set()
    for idx, dev in enumerate(devices):
        d = serialize_doc(dev)
        dev_id = d["id"]
        metric = latest_metrics.get(dev_id, {})
        for v in d.get("vlan_ids", []):
            vlans_seen.add(v)
        nodes.append(
            {
                "id": dev_id,
                "type": "networkNode",
                "position": {
                    "x": float(d.get("position_x") if d.get("position_x") is not None else (140 + (idx % 4) * 230)),
                    "y": float(d.get("position_y") if d.get("position_y") is not None else (80 + (idx // 4) * 180)),
                },
                "data": {
                    "id": dev_id,
                    "hostname": d["hostname"],
                    "ip_address": d["ip_address"],
                    "device_type": d["device_type"],
                    "vendor": d.get("vendor"),
                    "model": d.get("model"),
                    "location": d.get("location"),
                    "status": d.get("status", "unknown"),
                    "vlan_ids": d.get("vlan_ids", []),
                    "last_latency_ms": d.get("last_latency_ms"),
                    "cpu_pct": metric.get("cpu_pct"),
                    "memory_pct": metric.get("memory_pct"),
                    "in_traffic_mbps": metric.get("in_traffic_mbps"),
                    "out_traffic_mbps": metric.get("out_traffic_mbps"),
                    "is_demo": is_demo,
                },
            }
        )

    device_ids = {n["id"] for n in nodes}
    edges = []
    for lnk in links:
        l = serialize_doc(lnk)
        if l["source_device_id"] in device_ids and l["target_device_id"] in device_ids:
            vlans_seen.add(l.get("vlan_id", 1))
            edges.append(
                {
                    "id": l["id"],
                    "source": l["source_device_id"],
                    "target": l["target_device_id"],
                    "source_interface": l.get("source_interface"),
                    "target_interface": l.get("target_interface"),
                    "link_type": l.get("link_type"),
                    "bandwidth_mbps": l.get("bandwidth_mbps"),
                    "vlan_id": l.get("vlan_id"),
                    "vlan_name": l.get("vlan_name"),
                    "status": l.get("status", "up"),
                    "is_demo": is_demo,
                }
            )

    return {
        "data_mode": mode.value,
        "is_demo": is_demo,
        "nodes": nodes,
        "edges": edges,
        "vlans": sorted(vlans_seen),
    }


@router.post("/links", response_model=TopologyLinkOut, status_code=status.HTTP_201_CREATED)
async def create_topology_link(
    payload: TopologyLinkCreate,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> TopologyLinkOut:
    db = get_database()
    src_oid = parse_object_id(payload.source_device_id, "source_device_id")
    tgt_oid = parse_object_id(payload.target_device_id, "target_device_id")

    src = await db.devices.find_one({"_id": src_oid})
    tgt = await db.devices.find_one({"_id": tgt_oid})
    if not src or not tgt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source or target device not found")

    if bool(src.get("is_demo")) != payload.is_demo or bool(tgt.get("is_demo")) != payload.is_demo:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot link devices across LIVE and DEMO modes",
        )

    doc = payload.model_dump()
    doc["link_type"] = payload.link_type.value
    doc["status"] = payload.status.value
    doc["created_at"] = utc_now()
    res = await db.topology_links.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc.pop("_id", None)
    await db_manager.persist_mock_snapshot()
    return TopologyLinkOut(**doc)


@router.delete("/links/{link_id}")
async def delete_topology_link(
    link_id: str,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    oid = parse_object_id(link_id, "link_id")
    res = await db.topology_links.delete_one({"_id": oid})
    if res.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topology link not found")
    await db_manager.persist_mock_snapshot()
    return {"deleted": True, "id": link_id}


@router.put("/positions")
async def save_node_positions(
    payload: TopologyPositionsBatch,
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    updated = 0
    for pos in payload.positions:
        oid = parse_object_id(pos.device_id, "device_id")
        res = await db.devices.update_one(
            {"_id": oid},
            {"$set": {"position_x": pos.x, "position_y": pos.y, "updated_at": utc_now()}},
        )
        updated += res.modified_count
    await db_manager.persist_mock_snapshot()
    return {"updated": updated}
