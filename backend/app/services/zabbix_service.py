from datetime import timedelta
from typing import Any, Dict, List, Optional

import httpx

from app.models.common import utc_now


class ZabbixAPIError(Exception):
    """Raised when the remote Zabbix JSON-RPC API returns an error or is unreachable."""


class ZabbixClient:
    """Async Zabbix JSON-RPC 2.0 client supporting API tokens and username/password login."""

    def __init__(
        self,
        url: str,
        api_token: Optional[str] = None,
        username: Optional[str] = None,
        password: Optional[str] = None,
        verify_ssl: bool = True,
    ) -> None:
        base = url.rstrip("/")
        self.rpc_url = base if base.endswith("api_jsonrpc.php") else f"{base}/api_jsonrpc.php"
        self.api_token = api_token
        self.username = username
        self.password = password
        self.verify_ssl = verify_ssl
        self._session_token: Optional[str] = None

    async def _rpc_call(self, method: str, params: Any, auth_required: bool = True) -> Any:
        headers = {"Content-Type": "application/json-rpc"}
        payload: Dict[str, Any] = {
            "jsonrpc": "2.0",
            "method": method,
            "params": params,
            "id": 1,
        }

        if auth_required:
            token = self.api_token or self._session_token
            if not token:
                token = await self.authenticate()
            headers["Authorization"] = f"Bearer {token}"

        try:
            async with httpx.AsyncClient(verify=self.verify_ssl, timeout=10.0) as client:
                resp = await client.post(self.rpc_url, json=payload, headers=headers)
                resp.raise_for_status()
                data = resp.json()
        except httpx.HTTPError as exc:
            raise ZabbixAPIError(f"HTTP error contacting Zabbix API ({self.rpc_url}): {exc}") from exc
        except ValueError as exc:
            raise ZabbixAPIError(f"Invalid JSON response from Zabbix API: {exc}") from exc

        if "error" in data:
            err = data["error"]
            raise ZabbixAPIError(f"Zabbix RPC error ({err.get('code')}): {err.get('message')} {err.get('data', '')}".strip())
        return data.get("result")

    async def authenticate(self) -> str:
        if self.api_token:
            return self.api_token
        if not (self.username and self.password):
            raise ZabbixAPIError("Zabbix credentials missing (no api_token or username/password)")
        token = await self._rpc_call(
            "user.login",
            {"username": self.username, "password": self.password},
            auth_required=False,
        )
        self._session_token = str(token)
        return self._session_token

    async def get_api_version(self) -> str:
        version = await self._rpc_call("apiinfo.version", [], auth_required=False)
        return str(version)

    async def test_connection(self) -> Dict[str, Any]:
        version = await self.get_api_version()
        await self.authenticate()
        hosts = await self._rpc_call("host.get", {"output": ["hostid"], "limit": 1})
        return {
            "ok": True,
            "zabbix_version": version,
            "sample_host_count": len(hosts) if isinstance(hosts, list) else 0,
            "message": f"Connected to Zabbix API v{version}",
        }

    async def get_hosts(self) -> List[Dict[str, Any]]:
        raw_hosts = await self._rpc_call(
            "host.get",
            {
                "output": ["hostid", "host", "name", "status", "available", "description"],
                "selectInterfaces": ["interfaceid", "ip", "dns", "port", "type", "available", "main"],
                "selectGroups": ["groupid", "name"],
            },
        )
        normalized: List[Dict[str, Any]] = []
        for h in raw_hosts or []:
            interfaces = h.get("interfaces") or []
            primary = next((i for i in interfaces if str(i.get("main")) == "1"), interfaces[0] if interfaces else {})
            avail_code = str(h.get("available", primary.get("available", "0")))
            status_str = "online" if avail_code == "1" else ("offline" if avail_code == "2" else "unknown")
            groups = [g.get("name", "") for g in (h.get("groups") or [])]
            normalized.append(
                {
                    "hostid": str(h.get("hostid")),
                    "host": h.get("host"),
                    "name": h.get("name") or h.get("host"),
                    "ip": primary.get("ip") or "0.0.0.0",
                    "port": int(primary.get("port") or 161),
                    "monitored": str(h.get("status", "0")) == "0",
                    "status": status_str,
                    "groups": groups,
                    "description": h.get("description", ""),
                    "is_demo": False,
                    "data_source": "live",
                }
            )
        return normalized

    async def get_problems(self, limit: int = 50) -> List[Dict[str, Any]]:
        raw_problems = await self._rpc_call(
            "problem.get",
            {
                "output": ["eventid", "objectid", "name", "severity", "clock", "acknowledged"],
                "selectAcknowledges": ["message", "clock"],
                "sortfield": ["eventid"],
                "sortorder": "DESC",
                "limit": limit,
            },
        )
        sev_map = {
            "0": "not_classified",
            "1": "information",
            "2": "warning",
            "3": "average",
            "4": "high",
            "5": "disaster",
        }
        return [
            {
                "eventid": str(p.get("eventid")),
                "name": p.get("name"),
                "severity": sev_map.get(str(p.get("severity", "0")), "warning"),
                "acknowledged": str(p.get("acknowledged", "0")) == "1",
                "clock": int(p.get("clock", 0)),
                "is_demo": False,
                "data_source": "live",
            }
            for p in (raw_problems or [])
        ]

    async def get_history(self, item_id: Optional[str] = None, limit: int = 30) -> List[Dict[str, Any]]:
        if not item_id:
            items = await self._rpc_call(
                "item.get",
                {
                    "output": ["itemid", "name", "key_", "value_type", "units"],
                    "search": {"key_": "system.cpu"},
                    "limit": 1,
                },
            )
            if not items:
                return []
            item_id = str(items[0]["itemid"])
            value_type = int(items[0].get("value_type", 0))
            item_name = items[0].get("name", "CPU Metric")
        else:
            value_type = 0
            item_name = f"Item {item_id}"

        raw_hist = await self._rpc_call(
            "history.get",
            {
                "output": "extend",
                "history": value_type,
                "itemids": [item_id],
                "sortfield": "clock",
                "sortorder": "DESC",
                "limit": limit,
            },
        )
        points = []
        for row in reversed(raw_hist or []):
            points.append(
                {
                    "itemid": item_id,
                    "item_name": item_name,
                    "clock": int(row.get("clock", 0)),
                    "value": float(row.get("value", 0)),
                    "is_demo": False,
                    "data_source": "live",
                }
            )
        return points


def get_demo_zabbix_hosts() -> List[Dict[str, Any]]:
    return [
        {
            "hostid": "demo-zbx-10101",
            "host": "core-rtr-01.enterprise.local",
            "name": "[DEMO] Core BGP Router 01",
            "ip": "10.0.0.1",
            "port": 161,
            "monitored": True,
            "status": "online",
            "groups": ["Core Routers", "VLAN-10-MGMT"],
            "description": "Simulated Zabbix SNMPv2c monitored core router",
            "is_demo": True,
            "data_source": "demo",
        },
        {
            "hostid": "demo-zbx-10102",
            "host": "edge-fw-01.enterprise.local",
            "name": "[DEMO] Perimeter Firewall 01",
            "ip": "10.0.1.1",
            "port": 161,
            "monitored": True,
            "status": "online",
            "groups": ["Security Perimeter", "DMZ"],
            "description": "Simulated Zabbix monitored NGFW cluster primary",
            "is_demo": True,
            "data_source": "demo",
        },
        {
            "hostid": "demo-zbx-10103",
            "host": "dist-sw-02.enterprise.local",
            "name": "[DEMO] Distribution Switch 02",
            "ip": "10.0.2.12",
            "port": 161,
            "monitored": True,
            "status": "degraded",
            "groups": ["Distribution Switches"],
            "description": "Simulated Zabbix monitored switch experiencing high CRC errors",
            "is_demo": True,
            "data_source": "demo",
        },
        {
            "hostid": "demo-zbx-10104",
            "host": "app-srv-03.enterprise.local",
            "name": "[DEMO] App Server 03",
            "ip": "10.0.20.43",
            "port": 10050,
            "monitored": True,
            "status": "offline",
            "groups": ["Production Servers"],
            "description": "Simulated Zabbix agent unreachable host",
            "is_demo": True,
            "data_source": "demo",
        },
    ]


def get_demo_zabbix_problems() -> List[Dict[str, Any]]:
    now = int(utc_now().timestamp())
    return [
        {
            "eventid": "demo-evt-9001",
            "name": "[DEMO] High packet loss (>2.5%) on dist-sw-02 Gi0/1",
            "severity": "high",
            "acknowledged": False,
            "clock": now - 420,
            "host": "dist-sw-02.enterprise.local",
            "is_demo": True,
            "data_source": "demo",
        },
        {
            "eventid": "demo-evt-9002",
            "name": "[DEMO] Zabbix agent unreachable on app-srv-03 for 15m",
            "severity": "disaster",
            "acknowledged": True,
            "clock": now - 900,
            "host": "app-srv-03.enterprise.local",
            "is_demo": True,
            "data_source": "demo",
        },
        {
            "eventid": "demo-evt-9003",
            "name": "[DEMO] BGP peer session flap detected on core-rtr-01",
            "severity": "average",
            "acknowledged": False,
            "clock": now - 1800,
            "host": "core-rtr-01.enterprise.local",
            "is_demo": True,
            "data_source": "demo",
        },
    ]


def get_demo_zabbix_history(points: int = 16) -> List[Dict[str, Any]]:
    now = utc_now()
    history = []
    values = [31.2, 33.8, 35.4, 39.1, 44.6, 52.0, 48.3, 45.9, 41.2, 38.7, 42.5, 47.1, 51.4, 49.0, 43.6, 40.8]
    for idx in range(min(points, len(values))):
        ts = int((now - timedelta(minutes=(points - idx) * 5)).timestamp())
        history.append(
            {
                "itemid": "demo-item-cpu",
                "item_name": "[DEMO] CPU Utilization (%)",
                "clock": ts,
                "value": values[idx],
                "is_demo": True,
                "data_source": "demo",
            }
        )
    return history
