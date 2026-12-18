import logging
from datetime import timedelta
from typing import Dict

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.common import utc_now

logger = logging.getLogger(__name__)


async def seed_initial_data(db: AsyncIOMotorDatabase) -> None:
    """Seeds default admin user and (when DEMO_MODE_ENABLED) explicitly labeled DEMO NOC records."""
    settings = get_settings()
    now = utc_now()

    # 1. Seed initial admin user only if users collection is empty
    user_count = await db.users.count_documents({})
    if user_count == 0:
        await db.users.insert_one(
            {
                "username": settings.DEFAULT_ADMIN_USERNAME.lower(),
                "email": settings.DEFAULT_ADMIN_EMAIL,
                "full_name": "NOC Principal Administrator",
                "role": "admin",
                "is_active": True,
                "hashed_password": hash_password(settings.DEFAULT_ADMIN_PASSWORD),
                "created_at": now,
            }
        )
        logger.info("Seeded default admin user '%s'", settings.DEFAULT_ADMIN_USERNAME)

    if not settings.DEMO_MODE_ENABLED:
        return

    # 2. Seed DEMO devices if none exist (strictly tagged is_demo=True, data_source="demo")
    demo_dev_count = await db.devices.count_documents({"is_demo": True})
    if demo_dev_count > 0:
        return

    demo_devices = [
        {
            "hostname": "core-rtr-01",
            "ip_address": "10.10.0.1",
            "device_type": "router",
            "vendor": "Cisco",
            "model": "ASR-1001-X",
            "location": "DC1-Core-Rack-A1",
            "vlan_ids": [1, 10, 20, 100],
            "management_port": 22,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "noc-demo-ro"},
            "description": "[DEMO] Primary BGP/MPLS core router",
            "status": "online",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=1),
            "last_latency_ms": 2.4,
            "uptime_seconds": 4120800,
            "position_x": 420.0,
            "position_y": 40.0,
            "created_at": now - timedelta(days=14),
            "updated_at": now,
        },
        {
            "hostname": "edge-fw-01",
            "ip_address": "10.10.1.1",
            "device_type": "firewall",
            "vendor": "Palo Alto",
            "model": "PA-3220",
            "location": "DC1-Perimeter-A2",
            "vlan_ids": [10, 99, 200],
            "management_port": 443,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v3", "port": 161, "community": "demo", "v3_username": "nocv3", "v3_auth_protocol": "SHA", "v3_priv_protocol": "AES"},
            "description": "[DEMO] Perimeter Next-Gen Firewall (Active)",
            "status": "online",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=1),
            "last_latency_ms": 3.1,
            "uptime_seconds": 2980400,
            "position_x": 160.0,
            "position_y": 190.0,
            "created_at": now - timedelta(days=14),
            "updated_at": now,
        },
        {
            "hostname": "edge-fw-02",
            "ip_address": "10.10.1.2",
            "device_type": "firewall",
            "vendor": "Fortinet",
            "model": "FortiGate-200F",
            "location": "DC2-Perimeter-B1",
            "vlan_ids": [10, 99, 200],
            "management_port": 443,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "noc-demo-ro"},
            "description": "[DEMO] Secondary DMZ Firewall (HA Standby)",
            "status": "online",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=1),
            "last_latency_ms": 4.2,
            "uptime_seconds": 1920100,
            "position_x": 680.0,
            "position_y": 190.0,
            "created_at": now - timedelta(days=12),
            "updated_at": now,
        },
        {
            "hostname": "dist-sw-01",
            "ip_address": "10.10.2.11",
            "device_type": "switch",
            "vendor": "Arista",
            "model": "7050SX3",
            "location": "DC1-Row-B-Rack-03",
            "vlan_ids": [10, 20, 30],
            "management_port": 22,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "noc-demo-ro"},
            "description": "[DEMO] Aggregation Layer-3 Switch 01",
            "status": "online",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=1),
            "last_latency_ms": 1.9,
            "uptime_seconds": 5210000,
            "position_x": 280.0,
            "position_y": 350.0,
            "created_at": now - timedelta(days=14),
            "updated_at": now,
        },
        {
            "hostname": "dist-sw-02",
            "ip_address": "10.10.2.12",
            "device_type": "switch",
            "vendor": "Cisco",
            "model": "Catalyst-9300",
            "location": "DC1-Row-C-Rack-02",
            "vlan_ids": [10, 30, 40],
            "management_port": 22,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "noc-demo-ro"},
            "description": "[DEMO] Distribution Switch 02 (Elevated CRC errors)",
            "status": "degraded",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=1),
            "last_latency_ms": 21.8,
            "uptime_seconds": 864200,
            "position_x": 560.0,
            "position_y": 350.0,
            "created_at": now - timedelta(days=10),
            "updated_at": now,
        },
        {
            "hostname": "app-srv-01",
            "ip_address": "10.10.20.21",
            "device_type": "server",
            "vendor": "Dell",
            "model": "PowerEdge R750",
            "location": "DC1-Compute-Rack-04",
            "vlan_ids": [20],
            "management_port": 22,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "noc-demo-ro"},
            "description": "[DEMO] Core ERP Application Node",
            "status": "online",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=1),
            "last_latency_ms": 2.1,
            "uptime_seconds": 1728400,
            "position_x": 160.0,
            "position_y": 520.0,
            "created_at": now - timedelta(days=10),
            "updated_at": now,
        },
        {
            "hostname": "db-srv-01",
            "ip_address": "10.10.30.31",
            "device_type": "server",
            "vendor": "HPE",
            "model": "ProLiant DL380",
            "location": "DC1-Storage-Rack-01",
            "vlan_ids": [30],
            "management_port": 22,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "noc-demo-ro"},
            "description": "[DEMO] Primary Telemetry Database Node",
            "status": "online",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=1),
            "last_latency_ms": 2.7,
            "uptime_seconds": 2592000,
            "position_x": 420.0,
            "position_y": 520.0,
            "created_at": now - timedelta(days=9),
            "updated_at": now,
        },
        {
            "hostname": "app-srv-03",
            "ip_address": "10.10.20.43",
            "device_type": "server",
            "vendor": "Dell",
            "model": "PowerEdge R650",
            "location": "DC1-Compute-Rack-07",
            "vlan_ids": [20, 40],
            "management_port": 22,
            "availability_check_enabled": True,
            "snmp": {"enabled": True, "version": "v2c", "port": 161, "community": "noc-demo-ro"},
            "description": "[DEMO] Payment Gateway Worker (Simulated Offline)",
            "status": "offline",
            "is_demo": True,
            "data_source": "demo",
            "last_checked_at": now - timedelta(minutes=2),
            "last_latency_ms": None,
            "uptime_seconds": 0,
            "position_x": 680.0,
            "position_y": 520.0,
            "created_at": now - timedelta(days=7),
            "updated_at": now,
        },
    ]

    result = await db.devices.insert_many(demo_devices)
    hostname_to_id: Dict[str, str] = {}
    for doc, oid in zip(demo_devices, result.inserted_ids):
        hostname_to_id[doc["hostname"]] = str(oid)

    # 3. Seed DEMO topology links
    demo_links = [
        ("core-rtr-01", "edge-fw-01", "Te0/0/1", "eth1/1", "fiber_10g", 10000, 100, "VLAN-100-WAN", "up"),
        ("core-rtr-01", "edge-fw-02", "Te0/0/2", "port1", "fiber_10g", 10000, 100, "VLAN-100-WAN", "up"),
        ("edge-fw-01", "dist-sw-01", "eth1/2", "Et1", "trunk", 10000, 10, "VLAN-10-MGMT", "up"),
        ("edge-fw-02", "dist-sw-02", "port2", "Te1/0/1", "trunk", 10000, 10, "VLAN-10-MGMT", "degraded"),
        ("dist-sw-01", "dist-sw-02", "Et49", "Te1/0/49", "fiber_10g", 10000, 30, "VLAN-30-CORE", "up"),
        ("dist-sw-01", "app-srv-01", "Et12", "ens1f0", "ethernet_1g", 1000, 20, "VLAN-20-PROD", "up"),
        ("dist-sw-01", "db-srv-01", "Et18", "eno1", "fiber_10g", 10000, 30, "VLAN-30-DATA", "up"),
        ("dist-sw-02", "app-srv-03", "Gi1/0/24", "eno1", "ethernet_1g", 1000, 20, "VLAN-20-PROD", "down"),
    ]
    await db.topology_links.insert_many(
        [
            {
                "source_device_id": hostname_to_id[src],
                "target_device_id": hostname_to_id[dst],
                "source_interface": si,
                "target_interface": ti,
                "link_type": ltype,
                "bandwidth_mbps": bw,
                "vlan_id": vid,
                "vlan_name": vname,
                "status": lstatus,
                "is_demo": True,
                "created_at": now,
            }
            for src, dst, si, ti, ltype, bw, vid, vname, lstatus in demo_links
        ]
    )

    # 4. Seed DEMO metric snapshots (time-series history for dashboard & monitoring charts)
    metric_docs = []
    for i in range(12):
        ts = now - timedelta(minutes=(11 - i) * 5)
        for doc in demo_devices:
            dev_id = hostname_to_id[doc["hostname"]]
            is_down = doc["status"] == "offline"
            is_deg = doc["status"] == "degraded"
            cpu = 0.0 if is_down else round((74.0 if is_deg else 32.0) + (i % 5) * 3.1, 1)
            mem = 0.0 if is_down else round((68.0 if is_deg else 48.0) + (i % 4) * 2.4, 1)
            in_mbps = 0.0 if is_down else round(210.0 + i * 18.5 + (120.0 if doc["device_type"] == "router" else 35.0), 2)
            out_mbps = 0.0 if is_down else round(in_mbps * 0.72, 2)
            metric_docs.append(
                {
                    "device_id": dev_id,
                    "hostname": doc["hostname"],
                    "ip_address": doc["ip_address"],
                    "device_type": doc["device_type"],
                    "status": doc["status"],
                    "cpu_pct": cpu,
                    "memory_pct": mem,
                    "in_traffic_mbps": in_mbps,
                    "out_traffic_mbps": out_mbps,
                    "packet_loss_pct": 100.0 if is_down else (2.8 if is_deg else 0.05),
                    "latency_ms": None if is_down else (21.4 if is_deg else 2.6 + (i % 3) * 0.4),
                    "sys_descr": f"[DEMO] {doc['vendor']} {doc['model']}",
                    "uptime_seconds": doc["uptime_seconds"],
                    "interfaces": [
                        {
                            "name": "Gi0/0 (Uplink)",
                            "admin_status": "up",
                            "oper_status": "down" if is_down else "up",
                            "speed_mbps": 10000,
                            "in_mbps": round(in_mbps * 0.65, 2),
                            "out_mbps": round(out_mbps * 0.65, 2),
                            "errors": 12 if (is_down or is_deg) else 0,
                        },
                        {
                            "name": "Gi0/1 (Access)",
                            "admin_status": "up",
                            "oper_status": "down" if is_down else "up",
                            "speed_mbps": 1000,
                            "in_mbps": round(in_mbps * 0.35, 2),
                            "out_mbps": round(out_mbps * 0.35, 2),
                            "errors": 2 if is_deg else 0,
                        },
                    ],
                    "poll_method": "snmp_demo_simulator",
                    "poll_success": not is_down,
                    "error_message": "[DEMO] Simulated host unreachable" if is_down else None,
                    "is_demo": True,
                    "data_source": "demo",
                    "recorded_at": ts,
                }
            )
    await db.metric_snapshots.insert_many(metric_docs)

    # 5. Seed DEMO incidents
    await db.incidents.insert_many(
        [
            {
                "title": "[DEMO] Payment Gateway Worker app-srv-03 Unreachable",
                "description": "SNMP and SSH management probes timing out from DC1 monitoring collector.",
                "severity": "critical",
                "status": "investigating",
                "device_id": hostname_to_id["app-srv-03"],
                "device_hostname": "app-srv-03",
                "assigned_to": "noc-tier2",
                "category": "availability",
                "notes": [
                    {
                        "author": "nocadmin",
                        "note": "Verified port Gi1/0/24 on dist-sw-02 shows link-down. Dispatching DC remote hands.",
                        "created_at": now - timedelta(minutes=25),
                    }
                ],
                "resolution_summary": None,
                "root_cause": None,
                "is_demo": True,
                "data_source": "demo",
                "created_at": now - timedelta(minutes=42),
                "updated_at": now - timedelta(minutes=25),
                "resolved_at": None,
            },
            {
                "title": "[DEMO] High Packet Loss & CRC Errors on dist-sw-02",
                "description": "Uplink Te1/0/1 experiencing 2.8% packet loss and elevated input CRC errors.",
                "severity": "high",
                "status": "open",
                "device_id": hostname_to_id["dist-sw-02"],
                "device_hostname": "dist-sw-02",
                "assigned_to": "netops-core",
                "category": "performance",
                "notes": [],
                "resolution_summary": None,
                "root_cause": None,
                "is_demo": True,
                "data_source": "demo",
                "created_at": now - timedelta(hours=2),
                "updated_at": now - timedelta(hours=2),
                "resolved_at": None,
            },
            {
                "title": "[DEMO] BGP Route Flap on Peer ISP-B",
                "description": "Temporary BGP session reset resolved automatically via BFD failover.",
                "severity": "medium",
                "status": "resolved",
                "device_id": hostname_to_id["core-rtr-01"],
                "device_hostname": "core-rtr-01",
                "assigned_to": "nocadmin",
                "category": "routing",
                "notes": [
                    {
                        "author": "nocadmin",
                        "note": "Confirmed ISP maintenance window concluded and BGP prefix count restored.",
                        "created_at": now - timedelta(hours=5),
                    }
                ],
                "resolution_summary": "ISP maintenance completed; BGP session stable for >4h.",
                "root_cause": "Upstream carrier optical maintenance",
                "is_demo": True,
                "data_source": "demo",
                "created_at": now - timedelta(hours=6),
                "updated_at": now - timedelta(hours=5),
                "resolved_at": now - timedelta(hours=5),
            },
        ]
    )

    # 6. Seed DEMO security incidents, firewall rule audits, and security event logs
    await db.security_incidents.insert_many(
        [
            {
                "title": "[DEMO] Repeated SSH Brute-Force Attempts on edge-fw-01",
                "category": "unauthorized_access",
                "severity": "high",
                "status": "open",
                "source_ip": "185.220.101.44",
                "target_device_id": hostname_to_id["edge-fw-01"],
                "target_hostname": "edge-fw-01",
                "description": "Detected 142 failed SSH authentication attempts in 5 minutes from external Tor exit node.",
                "remediation_notes": "Rate-limiting active; evaluating permanent GeoIP block.",
                "is_demo": True,
                "data_source": "demo",
                "created_at": now - timedelta(minutes=35),
                "updated_at": now - timedelta(minutes=20),
            },
            {
                "title": "[DEMO] Unauthorized SNMPv2c Community Probe from VLAN-40",
                "category": "unauthorized_access",
                "severity": "medium",
                "status": "contained",
                "source_ip": "10.10.40.88",
                "target_device_id": hostname_to_id["core-rtr-01"],
                "target_hostname": "core-rtr-01",
                "description": "Host 10.10.40.88 attempted SNMP polling with default 'public' community string.",
                "remediation_notes": "Blocked SNMP UDP/161 from VLAN-40 via ACL-MGMT-ONLY.",
                "is_demo": True,
                "data_source": "demo",
                "created_at": now - timedelta(hours=3),
                "updated_at": now - timedelta(hours=2),
            },
        ]
    )

    await db.firewall_rules.insert_many(
        [
            {
                "firewall_device_id": hostname_to_id["edge-fw-01"],
                "firewall_hostname": "edge-fw-01",
                "rule_name": "ALLOW-HTTPS-DMZ-INGRESS",
                "action": "ALLOW",
                "source_cidr": "0.0.0.0/0",
                "destination_cidr": "10.10.99.0/24",
                "port_protocol": "443/TCP",
                "compliance_status": "compliant",
                "audit_note": "[DEMO] Verified TLS 1.3 inspection enabled",
                "is_demo": True,
                "data_source": "demo",
                "audited_at": now - timedelta(days=1),
            },
            {
                "firewall_device_id": hostname_to_id["edge-fw-01"],
                "firewall_hostname": "edge-fw-01",
                "rule_name": "TEMP-SSH-ANY-MGMT",
                "action": "ALLOW",
                "source_cidr": "0.0.0.0/0",
                "destination_cidr": "10.10.10.0/24",
                "port_protocol": "22/TCP",
                "compliance_status": "non_compliant",
                "audit_note": "[DEMO] Critical finding: management SSH exposed to 0.0.0.0/0; restrict to Bastion IP",
                "is_demo": True,
                "data_source": "demo",
                "audited_at": now - timedelta(hours=4),
            },
            {
                "firewall_device_id": hostname_to_id["edge-fw-02"],
                "firewall_hostname": "edge-fw-02",
                "rule_name": "DENY-OUTBOUND-SMB",
                "action": "DENY",
                "source_cidr": "10.10.0.0/16",
                "destination_cidr": "0.0.0.0/0",
                "port_protocol": "445/TCP",
                "compliance_status": "compliant",
                "audit_note": "[DEMO] Standard ransomware egress block",
                "is_demo": True,
                "data_source": "demo",
                "audited_at": now - timedelta(days=2),
            },
        ]
    )

    await db.security_events.insert_many(
        [
            {
                "event_type": "unauthorized_access_alert",
                "severity": "high",
                "source_ip": "185.220.101.44",
                "device_hostname": "edge-fw-01",
                "actor": "ips-sensor",
                "message": "[DEMO] Blocked 142 SSH brute-force packets targeting edge-fw-01",
                "is_demo": True,
                "data_source": "demo",
                "timestamp": now - timedelta(minutes=30),
            },
            {
                "event_type": "firewall_rule_audit",
                "severity": "critical",
                "source_ip": "10.10.1.1",
                "device_hostname": "edge-fw-01",
                "actor": "compliance-scanner",
                "message": "[DEMO] Rule TEMP-SSH-ANY-MGMT flagged non_compliant (0.0.0.0/0 -> VLAN-10)",
                "is_demo": True,
                "data_source": "demo",
                "timestamp": now - timedelta(hours=4),
            },
            {
                "event_type": "snmp_auth_failure",
                "severity": "medium",
                "source_ip": "10.10.40.88",
                "device_hostname": "core-rtr-01",
                "actor": "snmpd",
                "message": "[DEMO] Unauthorized SNMP community string rejected from 10.10.40.88",
                "is_demo": True,
                "data_source": "demo",
                "timestamp": now - timedelta(hours=3),
            },
        ]
    )
    logger.info("Seeded DEMO NOC dataset (explicitly tagged is_demo=True)")
