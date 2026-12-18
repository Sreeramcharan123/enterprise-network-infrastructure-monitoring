from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import get_settings
from app.core.database import db_manager, get_database
from app.core.security import get_current_user, require_roles
from app.models.common import DataMode, utc_now
from app.models.zabbix import ZabbixConfigIn, ZabbixConfigOut, ZabbixImportRequest
from app.services.audit_service import log_security_event
from app.services.zabbix_service import (
    ZabbixAPIError,
    ZabbixClient,
    get_demo_zabbix_history,
    get_demo_zabbix_hosts,
    get_demo_zabbix_problems,
)

router = APIRouter(prefix="/zabbix", tags=["Zabbix Integration"])


async def _get_effective_zabbix_config(db) -> Optional[Dict[str, Any]]:
    stored = await db.zabbix_configs.find_one({"key": "primary"})
    if stored:
        return stored
    settings = get_settings()
    if settings.ZABBIX_URL and (settings.ZABBIX_API_TOKEN or (settings.ZABBIX_USERNAME and settings.ZABBIX_PASSWORD)):
        return {
            "key": "primary",
            "url": settings.ZABBIX_URL,
            "api_token": settings.ZABBIX_API_TOKEN or None,
            "username": settings.ZABBIX_USERNAME or None,
            "password": settings.ZABBIX_PASSWORD or None,
            "verify_ssl": settings.ZABBIX_VERIFY_SSL,
        }
    return None


def _build_client(cfg: Dict[str, Any]) -> ZabbixClient:
    return ZabbixClient(
        url=cfg["url"],
        api_token=cfg.get("api_token"),
        username=cfg.get("username"),
        password=cfg.get("password"),
        verify_ssl=bool(cfg.get("verify_ssl", True)),
    )


@router.get("/config", response_model=ZabbixConfigOut)
async def get_zabbix_config(
    _: Dict[str, Any] = Depends(get_current_user),
) -> ZabbixConfigOut:
    db = get_database()
    cfg = await _get_effective_zabbix_config(db)
    if not cfg:
        return ZabbixConfigOut(configured=False)
    return ZabbixConfigOut(
        configured=True,
        url=cfg["url"],
        auth_method="token" if cfg.get("api_token") else "credentials",
        has_token=bool(cfg.get("api_token")),
        username=cfg.get("username"),
        verify_ssl=bool(cfg.get("verify_ssl", True)),
        last_tested_at=cfg.get("last_tested_at"),
        last_test_ok=cfg.get("last_test_ok"),
        last_test_message=cfg.get("last_test_message"),
        zabbix_version=cfg.get("zabbix_version"),
    )


@router.put("/config", response_model=ZabbixConfigOut)
async def save_zabbix_config(
    payload: ZabbixConfigIn,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> ZabbixConfigOut:
    db = get_database()
    now = utc_now()
    doc = {
        "key": "primary",
        "url": payload.url,
        "api_token": payload.api_token,
        "username": payload.username,
        "password": payload.password,
        "verify_ssl": payload.verify_ssl,
        "updated_at": now,
        "updated_by": current_user["username"],
    }
    await db.zabbix_configs.update_one({"key": "primary"}, {"$set": doc}, upsert=True)
    await log_security_event(
        db,
        event_type="zabbix_config_updated",
        severity="low",
        actor=current_user["username"],
        message=f"Updated Zabbix API connection settings ({payload.url})",
        is_demo=False,
    )
    await db_manager.persist_mock_snapshot()
    saved = await db.zabbix_configs.find_one({"key": "primary"})
    return ZabbixConfigOut(
        configured=True,
        url=saved["url"],
        auth_method="token" if saved.get("api_token") else "credentials",
        has_token=bool(saved.get("api_token")),
        username=saved.get("username"),
        verify_ssl=bool(saved.get("verify_ssl", True)),
        last_tested_at=saved.get("last_tested_at"),
        last_test_ok=saved.get("last_test_ok"),
        last_test_message=saved.get("last_test_message"),
        zabbix_version=saved.get("zabbix_version"),
    )


@router.post("/test")
async def test_zabbix_connection(
    _: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    cfg = await _get_effective_zabbix_config(db)
    if not cfg:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Zabbix API is not configured. Save connection settings first.",
        )

    client = _build_client(cfg)
    now = utc_now()
    try:
        res = await client.test_connection()
        await db.zabbix_configs.update_one(
            {"key": "primary"},
            {
                "$set": {
                    "last_tested_at": now,
                    "last_test_ok": True,
                    "last_test_message": res["message"],
                    "zabbix_version": res["zabbix_version"],
                }
            },
            upsert=True,
        )
        await db_manager.persist_mock_snapshot()
        return res
    except ZabbixAPIError as exc:
        await db.zabbix_configs.update_one(
            {"key": "primary"},
            {
                "$set": {
                    "last_tested_at": now,
                    "last_test_ok": False,
                    "last_test_message": str(exc),
                }
            },
            upsert=True,
        )
        await db_manager.persist_mock_snapshot()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.get("/hosts")
async def list_zabbix_hosts(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    if mode == DataMode.DEMO:
        hosts = get_demo_zabbix_hosts()
        return {"data_mode": "demo", "is_demo": True, "configured": True, "hosts": hosts}

    db = get_database()
    cfg = await _get_effective_zabbix_config(db)
    if not cfg:
        return {
            "data_mode": "live",
            "is_demo": False,
            "configured": False,
            "hosts": [],
            "message": "Zabbix API is not configured. Configure a Zabbix endpoint above or switch to DEMO mode.",
        }

    client = _build_client(cfg)
    try:
        hosts = await client.get_hosts()
        return {"data_mode": "live", "is_demo": False, "configured": True, "hosts": hosts}
    except ZabbixAPIError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/import")
async def import_zabbix_hosts(
    payload: ZabbixImportRequest,
    current_user: Dict[str, Any] = Depends(require_roles("admin", "operator")),
) -> Dict[str, Any]:
    db = get_database()
    is_demo = payload.mode == "demo"

    if is_demo:
        available = get_demo_zabbix_hosts()
    else:
        cfg = await _get_effective_zabbix_config(db)
        if not cfg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Zabbix API is not configured for live host import",
            )
        try:
            available = await _build_client(cfg).get_hosts()
        except ZabbixAPIError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    by_id = {h["hostid"]: h for h in available}
    imported: List[str] = []
    skipped: List[str] = []
    now = utc_now()

    for hid in payload.host_ids:
        host = by_id.get(hid)
        if not host:
            skipped.append(hid)
            continue

        ip = host.get("ip") or "0.0.0.0"
        existing = await db.devices.find_one({"ip_address": ip, "is_demo": is_demo})
        if existing:
            await db.devices.update_one(
                {"_id": existing["_id"]},
                {"$set": {"zabbix_host_id": hid, "status": host["status"], "updated_at": now}},
            )
            skipped.append(f"{host['host']} (updated existing)")
            continue

        groups_joined = " ".join(host.get("groups", [])).lower()
        dev_type = "server"
        if "router" in groups_joined:
            dev_type = "router"
        elif "switch" in groups_joined:
            dev_type = "switch"
        elif "firewall" in groups_joined or "security" in groups_joined:
            dev_type = "firewall"

        clean_hostname = str(host["host"]).replace(" ", "-")[:120]
        await db.devices.insert_one(
            {
                "hostname": clean_hostname,
                "ip_address": ip,
                "device_type": dev_type,
                "vendor": "Zabbix-Imported",
                "model": "Managed-Host",
                "location": ", ".join(host.get("groups", [])) or "Zabbix",
                "vlan_ids": [1],
                "management_port": int(host.get("port") or 161),
                "availability_check_enabled": True,
                "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "public"},
                "description": host.get("description") or f"Imported from Zabbix hostid {hid}",
                "status": host["status"],
                "is_demo": is_demo,
                "data_source": "demo" if is_demo else "live",
                "zabbix_host_id": hid,
                "last_checked_at": now,
                "last_latency_ms": None,
                "uptime_seconds": None,
                "position_x": 200.0 + len(imported) * 180.0,
                "position_y": 240.0,
                "created_at": now,
                "updated_at": now,
            }
        )
        imported.append(clean_hostname)

    await log_security_event(
        db,
        event_type="zabbix_host_import",
        severity="low",
        actor=current_user["username"],
        message=f"Imported {len(imported)} Zabbix host(s) into {'DEMO' if is_demo else 'LIVE'} inventory",
        is_demo=is_demo,
    )
    await db_manager.persist_mock_snapshot()
    return {
        "imported_count": len(imported),
        "imported": imported,
        "skipped": skipped,
        "is_demo": is_demo,
    }


@router.get("/problems")
async def list_zabbix_problems(
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    if mode == DataMode.DEMO:
        return {"data_mode": "demo", "is_demo": True, "configured": True, "problems": get_demo_zabbix_problems()}

    db = get_database()
    cfg = await _get_effective_zabbix_config(db)
    if not cfg:
        return {"data_mode": "live", "is_demo": False, "configured": False, "problems": []}
    try:
        problems = await _build_client(cfg).get_problems()
        return {"data_mode": "live", "is_demo": False, "configured": True, "problems": problems}
    except ZabbixAPIError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.get("/history")
async def list_zabbix_history(
    mode: DataMode = Query(default=DataMode.LIVE),
    item_id: Optional[str] = Query(default=None),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    if mode == DataMode.DEMO:
        return {"data_mode": "demo", "is_demo": True, "configured": True, "history": get_demo_zabbix_history()}

    db = get_database()
    cfg = await _get_effective_zabbix_config(db)
    if not cfg:
        return {"data_mode": "live", "is_demo": False, "configured": False, "history": []}
    try:
        history = await _build_client(cfg).get_history(item_id=item_id)
        return {"data_mode": "live", "is_demo": False, "configured": True, "history": history}
    except ZabbixAPIError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
