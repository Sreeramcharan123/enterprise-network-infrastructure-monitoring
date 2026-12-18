import asyncio
import hashlib
import math
import time
from typing import Any, Dict, List, Optional, Tuple

from pysnmp.hlapi.v3arch.asyncio import (
    CommunityData,
    ContextData,
    ObjectIdentity,
    ObjectType,
    SnmpEngine,
    UdpTransportTarget,
    UsmUserData,
    get_cmd,
    next_cmd,
    usmAesCfb128Protocol,
    usmDESPrivProtocol,
    usmHMACMD5AuthProtocol,
    usmHMACSHAAuthProtocol,
    usmHMAC192SHA256AuthProtocol,
    usmAesCfb256Protocol,
)

from app.core.config import get_settings
from app.models.common import utc_now

# Standard MIB-II & Host-Resources / UCD-SNMP OIDs
OID_SYS_DESCR = "1.3.6.1.2.1.1.1.0"
OID_SYS_UPTIME = "1.3.6.1.2.1.1.3.0"
OID_SYS_NAME = "1.3.6.1.2.1.1.5.0"
OID_IF_NUMBER = "1.3.6.1.2.1.2.1.0"
OID_IF_DESCR = "1.3.6.1.2.1.2.2.1.2"
OID_IF_SPEED = "1.3.6.1.2.1.2.2.1.5"
OID_IF_ADMIN_STATUS = "1.3.6.1.2.1.2.2.1.7"
OID_IF_OPER_STATUS = "1.3.6.1.2.1.2.2.1.8"
OID_IF_IN_OCTETS = "1.3.6.1.2.1.2.2.1.10"
OID_IF_OUT_OCTETS = "1.3.6.1.2.1.2.2.1.16"
OID_IF_IN_ERRORS = "1.3.6.1.2.1.2.2.1.14"
OID_HR_CPU_LOAD = "1.3.6.1.2.1.25.3.3.1.2"
OID_MEM_TOTAL_KB = "1.3.6.1.4.1.2021.4.5.0"
OID_MEM_AVAIL_KB = "1.3.6.1.4.1.2021.4.6.0"

AUTH_PROTOCOLS = {
    "MD5": usmHMACMD5AuthProtocol,
    "SHA": usmHMACSHAAuthProtocol,
    "SHA256": usmHMAC192SHA256AuthProtocol,
}

PRIV_PROTOCOLS = {
    "DES": usmDESPrivProtocol,
    "AES": usmAesCfb128Protocol,
    "AES256": usmAesCfb256Protocol,
}


async def check_tcp_reachability(ip_address: str, port: int, timeout: float = 2.0) -> Tuple[bool, Optional[float], Optional[str]]:
    """Checks real TCP reachability and measures round-trip connect latency in ms."""
    start = time.perf_counter()
    try:
        conn = asyncio.open_connection(ip_address, port)
        reader, writer = await asyncio.wait_for(conn, timeout=timeout)
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
        return True, elapsed_ms, None
    except asyncio.TimeoutError:
        return False, None, f"TCP connection to {ip_address}:{port} timed out after {timeout}s"
    except OSError as exc:
        return False, None, f"TCP connection to {ip_address}:{port} failed: {exc}"
    except Exception as exc:
        return False, None, str(exc)


def _build_snmp_auth(snmp_cfg: Dict[str, Any]):
    version = snmp_cfg.get("version", "v2c")
    if version == "v1":
        return CommunityData(snmp_cfg.get("community", "public"), mpModel=0)
    if version == "v2c":
        return CommunityData(snmp_cfg.get("community", "public"), mpModel=1)
    # SNMP v3
    username = snmp_cfg.get("v3_username") or "nocsnmp"
    auth_key = snmp_cfg.get("v3_auth_key")
    priv_key = snmp_cfg.get("v3_priv_key")
    auth_proto = AUTH_PROTOCOLS.get((snmp_cfg.get("v3_auth_protocol") or "SHA").upper(), usmHMACSHAAuthProtocol)
    priv_proto = PRIV_PROTOCOLS.get((snmp_cfg.get("v3_priv_protocol") or "AES").upper(), usmAesCfb128Protocol)

    if auth_key and priv_key:
        return UsmUserData(username, auth_key, priv_key, authProtocol=auth_proto, privProtocol=priv_proto)
    if auth_key:
        return UsmUserData(username, auth_key, authProtocol=auth_proto)
    return UsmUserData(username)


async def _snmp_get_scalars(
    snmp_engine: SnmpEngine,
    auth_data: Any,
    target: UdpTransportTarget,
    oids: List[str],
) -> Tuple[Dict[str, Any], Optional[str]]:
    obj_types = [ObjectType(ObjectIdentity(oid)) for oid in oids]
    error_indication, error_status, error_index, var_binds = await get_cmd(
        snmp_engine, auth_data, target, ContextData(), *obj_types
    )
    if error_indication:
        return {}, str(error_indication)
    if error_status:
        return {}, f"{error_status.prettyPrint()} at index {error_index}"
    values: Dict[str, Any] = {}
    for oid_obj, val_obj in var_binds:
        values[str(oid_obj)] = val_obj
    return values, None


async def _snmp_walk_column(
    snmp_engine: SnmpEngine,
    auth_data: Any,
    target: UdpTransportTarget,
    base_oid: str,
    max_rows: int = 16,
) -> Dict[str, Any]:
    rows: Dict[str, Any] = {}
    current_oid = ObjectType(ObjectIdentity(base_oid))
    for _ in range(max_rows):
        error_indication, error_status, _, var_binds = await next_cmd(
            snmp_engine, auth_data, target, ContextData(), current_oid, lexicographicMode=False
        )
        if error_indication or error_status or not var_binds:
            break
        oid_obj, val_obj = var_binds[0]
        oid_str = str(oid_obj)
        if not oid_str.startswith(base_oid + "."):
            break
        index = oid_str[len(base_oid) + 1 :]
        rows[index] = val_obj
        current_oid = ObjectType(ObjectIdentity(oid_str))
    return rows


async def poll_live_device(device: Dict[str, Any]) -> Dict[str, Any]:
    """
    Executes a REAL live poll (SNMP + TCP reachability) against a device.
    NEVER fabricates CPU, memory, or traffic figures when unreachable or unsupported.
    """
    settings = get_settings()
    ip_address = device["ip_address"]
    mgmt_port = int(device.get("management_port", 22))
    snmp_cfg = device.get("snmp") or {}
    snmp_enabled = bool(snmp_cfg.get("enabled", True))
    now = utc_now()

    tcp_ok, tcp_latency_ms, tcp_err = await check_tcp_reachability(
        ip_address, mgmt_port, timeout=settings.SNMP_TIMEOUT_SECONDS
    )

    if not snmp_enabled:
        return {
            "device_id": str(device.get("_id") or device.get("id")),
            "hostname": device["hostname"],
            "ip_address": ip_address,
            "device_type": device["device_type"],
            "status": "online" if tcp_ok else "offline",
            "cpu_pct": None,
            "memory_pct": None,
            "in_traffic_mbps": None,
            "out_traffic_mbps": None,
            "packet_loss_pct": 0.0 if tcp_ok else 100.0,
            "latency_ms": tcp_latency_ms,
            "sys_descr": None,
            "uptime_seconds": None,
            "interfaces": [],
            "poll_method": "tcp_availability",
            "poll_success": tcp_ok,
            "error_message": tcp_err,
            "is_demo": False,
            "data_source": "live",
            "recorded_at": now,
        }

    snmp_port = int(snmp_cfg.get("port", 161))
    snmp_engine = SnmpEngine()
    start = time.perf_counter()
    try:
        auth_data = _build_snmp_auth(snmp_cfg)
        target = await UdpTransportTarget.create(
            (ip_address, snmp_port),
            timeout=settings.SNMP_TIMEOUT_SECONDS,
            retries=settings.SNMP_RETRIES,
        )
        scalars, snmp_err = await _snmp_get_scalars(
            snmp_engine,
            auth_data,
            target,
            [OID_SYS_DESCR, OID_SYS_UPTIME, OID_SYS_NAME, OID_MEM_TOTAL_KB, OID_MEM_AVAIL_KB],
        )
        snmp_latency_ms = round((time.perf_counter() - start) * 1000.0, 2)

        if snmp_err:
            # Real error: do NOT fake metrics
            derived_status = "degraded" if tcp_ok else "offline"
            return {
                "device_id": str(device.get("_id") or device.get("id")),
                "hostname": device["hostname"],
                "ip_address": ip_address,
                "device_type": device["device_type"],
                "status": derived_status,
                "cpu_pct": None,
                "memory_pct": None,
                "in_traffic_mbps": None,
                "out_traffic_mbps": None,
                "packet_loss_pct": 0.0 if tcp_ok else 100.0,
                "latency_ms": tcp_latency_ms,
                "sys_descr": None,
                "uptime_seconds": None,
                "interfaces": [],
                "poll_method": f"snmp_{snmp_cfg.get('version', 'v2c')}",
                "poll_success": False,
                "error_message": f"SNMP poll failed: {snmp_err}",
                "is_demo": False,
                "data_source": "live",
                "recorded_at": now,
            }

        sys_descr = str(scalars.get(OID_SYS_DESCR, "")) or None
        uptime_ticks_raw = scalars.get(OID_SYS_UPTIME)
        uptime_seconds: Optional[int] = None
        if uptime_ticks_raw is not None:
            try:
                uptime_seconds = int(int(uptime_ticks_raw) / 100)
            except Exception:
                uptime_seconds = None

        mem_pct: Optional[float] = None
        try:
            mem_total = int(scalars.get(OID_MEM_TOTAL_KB, 0))
            mem_avail = int(scalars.get(OID_MEM_AVAIL_KB, 0))
            if mem_total > 0:
                mem_pct = round(((mem_total - mem_avail) / mem_total) * 100.0, 2)
        except Exception:
            mem_pct = None

        cpu_rows = await _snmp_walk_column(snmp_engine, auth_data, target, OID_HR_CPU_LOAD, max_rows=16)
        cpu_pct: Optional[float] = None
        if cpu_rows:
            loads = []
            for v in cpu_rows.values():
                try:
                    loads.append(float(int(v)))
                except Exception:
                    pass
            if loads:
                cpu_pct = round(sum(loads) / len(loads), 2)

        if_descr = await _snmp_walk_column(snmp_engine, auth_data, target, OID_IF_DESCR, max_rows=12)
        if_oper = await _snmp_walk_column(snmp_engine, auth_data, target, OID_IF_OPER_STATUS, max_rows=12)
        if_admin = await _snmp_walk_column(snmp_engine, auth_data, target, OID_IF_ADMIN_STATUS, max_rows=12)
        if_speed = await _snmp_walk_column(snmp_engine, auth_data, target, OID_IF_SPEED, max_rows=12)
        if_in_oct = await _snmp_walk_column(snmp_engine, auth_data, target, OID_IF_IN_OCTETS, max_rows=12)
        if_out_oct = await _snmp_walk_column(snmp_engine, auth_data, target, OID_IF_OUT_OCTETS, max_rows=12)
        if_err = await _snmp_walk_column(snmp_engine, auth_data, target, OID_IF_IN_ERRORS, max_rows=12)

        interfaces: List[Dict[str, Any]] = []
        for idx, descr_val in if_descr.items():
            oper_code = int(if_oper.get(idx, 2)) if idx in if_oper else 2
            admin_code = int(if_admin.get(idx, 1)) if idx in if_admin else 1
            speed_bps = int(if_speed.get(idx, 0)) if idx in if_speed else 0
            in_bytes = int(if_in_oct.get(idx, 0)) if idx in if_in_oct else 0
            out_bytes = int(if_out_oct.get(idx, 0)) if idx in if_out_oct else 0
            errs = int(if_err.get(idx, 0)) if idx in if_err else 0
            interfaces.append(
                {
                    "name": str(descr_val),
                    "admin_status": "up" if admin_code == 1 else "down",
                    "oper_status": "up" if oper_code == 1 else "down",
                    "speed_mbps": int(speed_bps / 1_000_000) if speed_bps > 0 else 0,
                    "in_mbps": round((in_bytes * 8) / 1_000_000, 3),
                    "out_mbps": round((out_bytes * 8) / 1_000_000, 3),
                    "errors": errs,
                }
            )

        return {
            "device_id": str(device.get("_id") or device.get("id")),
            "hostname": device["hostname"],
            "ip_address": ip_address,
            "device_type": device["device_type"],
            "status": "online",
            "cpu_pct": cpu_pct,
            "memory_pct": mem_pct,
            "in_traffic_mbps": None,  # Single-sample counter cannot yield delta Mbps without prior sample
            "out_traffic_mbps": None,
            "packet_loss_pct": 0.0,
            "latency_ms": snmp_latency_ms,
            "sys_descr": sys_descr,
            "uptime_seconds": uptime_seconds,
            "interfaces": interfaces,
            "poll_method": f"snmp_{snmp_cfg.get('version', 'v2c')}",
            "poll_success": True,
            "error_message": None,
            "is_demo": False,
            "data_source": "live",
            "recorded_at": now,
        }
    except Exception as exc:
        derived_status = "degraded" if tcp_ok else "offline"
        return {
            "device_id": str(device.get("_id") or device.get("id")),
            "hostname": device["hostname"],
            "ip_address": ip_address,
            "device_type": device["device_type"],
            "status": derived_status,
            "cpu_pct": None,
            "memory_pct": None,
            "in_traffic_mbps": None,
            "out_traffic_mbps": None,
            "packet_loss_pct": 0.0 if tcp_ok else 100.0,
            "latency_ms": tcp_latency_ms,
            "sys_descr": None,
            "uptime_seconds": None,
            "interfaces": [],
            "poll_method": f"snmp_{snmp_cfg.get('version', 'v2c')}",
            "poll_success": False,
            "error_message": f"SNMP poll error: {exc}",
            "is_demo": False,
            "data_source": "live",
            "recorded_at": now,
        }
    finally:
        try:
            snmp_engine.close_dispatcher()
        except Exception:
            pass


def simulate_demo_poll(device: Dict[str, Any]) -> Dict[str, Any]:
    """
    Generates an explicitly labeled DEMO telemetry snapshot for a demo device.
    Never invoked in live mode or for live devices.
    """
    now = utc_now()
    seed_bytes = hashlib.sha256(device["hostname"].encode("utf-8")).digest()
    base = seed_bytes[0]
    phase = (now.timestamp() / 30.0) + (base / 17.0)
    wave = (math.sin(phase) + 1.0) / 2.0  # 0..1

    status = device.get("status", "online")
    if status == "offline":
        return {
            "device_id": str(device.get("_id") or device.get("id")),
            "hostname": device["hostname"],
            "ip_address": device["ip_address"],
            "device_type": device["device_type"],
            "status": "offline",
            "cpu_pct": 0.0,
            "memory_pct": 0.0,
            "in_traffic_mbps": 0.0,
            "out_traffic_mbps": 0.0,
            "packet_loss_pct": 100.0,
            "latency_ms": None,
            "sys_descr": f"[DEMO] {device.get('vendor', 'Enterprise')} {device.get('model', 'Node')} (Simulated Offline)",
            "uptime_seconds": 0,
            "interfaces": [
                {
                    "name": "Gi0/0",
                    "admin_status": "up",
                    "oper_status": "down",
                    "speed_mbps": 1000,
                    "in_mbps": 0.0,
                    "out_mbps": 0.0,
                    "errors": 14,
                }
            ],
            "poll_method": "snmp_demo_simulator",
            "poll_success": False,
            "error_message": "[DEMO] Simulated link-down / SNMP timeout",
            "is_demo": True,
            "data_source": "demo",
            "recorded_at": now,
        }

    degraded = status == "degraded"
    cpu_base = 76.0 if degraded else 28.0 + (base % 30)
    cpu_pct = round(min(97.0, cpu_base + wave * 14.0), 1)
    mem_pct = round(min(94.0, (44.0 + (base % 25)) + wave * 8.0), 1)
    in_mbps = round(140.0 + (base % 180) + wave * 95.0, 2)
    out_mbps = round(in_mbps * (0.68 + (seed_bytes[1] % 25) / 100.0), 2)
    pkt_loss = round(2.4 + wave * 1.8, 2) if degraded else round((seed_bytes[2] % 3) * 0.05, 2)
    latency = round(18.5 + wave * 12.0, 2) if degraded else round(1.8 + (seed_bytes[3] % 7) + wave * 2.1, 2)

    interfaces = [
        {
            "name": "Gi0/0 (Uplink)",
            "admin_status": "up",
            "oper_status": "up",
            "speed_mbps": 10000,
            "in_mbps": round(in_mbps * 0.65, 2),
            "out_mbps": round(out_mbps * 0.62, 2),
            "errors": 3 if degraded else 0,
        },
        {
            "name": "Gi0/1 (Trunk)",
            "admin_status": "up",
            "oper_status": "up",
            "speed_mbps": 1000,
            "in_mbps": round(in_mbps * 0.35, 2),
            "out_mbps": round(out_mbps * 0.38, 2),
            "errors": 1 if degraded else 0,
        },
    ]

    return {
        "device_id": str(device.get("_id") or device.get("id")),
        "hostname": device["hostname"],
        "ip_address": device["ip_address"],
        "device_type": device["device_type"],
        "status": status,
        "cpu_pct": cpu_pct,
        "memory_pct": mem_pct,
        "in_traffic_mbps": in_mbps,
        "out_traffic_mbps": out_mbps,
        "packet_loss_pct": pkt_loss,
        "latency_ms": latency,
        "sys_descr": f"[DEMO] {device.get('vendor', 'Enterprise')} {device.get('model', 'Node')} NOS 17.9",
        "uptime_seconds": 864000 + (base * 3600),
        "interfaces": interfaces,
        "poll_method": "snmp_demo_simulator",
        "poll_success": True,
        "error_message": None,
        "is_demo": True,
        "data_source": "demo",
        "recorded_at": now,
    }
