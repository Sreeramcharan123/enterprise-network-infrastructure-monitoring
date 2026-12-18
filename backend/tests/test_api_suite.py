import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_health_and_auth_required(client: AsyncClient):
    health = await client.get("/health")
    assert health.status_code == 200
    assert health.json()["database_connected"] is True

    unauth = await client.get("/api/v1/devices")
    assert unauth.status_code == 401


@pytest.mark.asyncio
async def test_register_and_login_operator(client: AsyncClient):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "username": "neteng1",
            "email": "neteng1@enterprise-noc.com",
            "password": "StrongPassword!123",
            "full_name": "Network Engineer 1",
            "role": "operator",
        },
    )
    assert reg.status_code == 201, reg.text
    assert reg.json()["role"] == "operator"

    login = await client.post(
        "/api/v1/auth/login",
        json={"username": "neteng1", "password": "StrongPassword!123"},
    )
    assert login.status_code == 200
    assert "access_token" in login.json()


@pytest.mark.asyncio
async def test_live_mode_has_no_fake_data_and_validates_inputs(client: AsyncClient, auth_headers: dict):
    # Live dashboard starts clean with 0 devices and None metrics (never fake metrics)
    dash_live = await client.get("/api/v1/dashboard/summary?mode=live", headers=auth_headers)
    assert dash_live.status_code == 200
    kpis = dash_live.json()["kpis"]
    assert kpis["total_devices"] == 0
    assert kpis["avg_cpu_pct"] is None
    assert kpis["availability_pct"] is None

    # Demo dashboard has seeded DEMO devices clearly tagged is_demo=True
    dash_demo = await client.get("/api/v1/dashboard/summary?mode=demo", headers=auth_headers)
    assert dash_demo.status_code == 200
    assert dash_demo.json()["is_demo"] is True
    assert dash_demo.json()["kpis"]["total_devices"] >= 8

    # Input validation: invalid IP must return 422
    bad_dev = await client.post(
        "/api/v1/devices",
        headers=auth_headers,
        json={
            "hostname": "bad-router",
            "ip_address": "999.999.1.1",
            "device_type": "router",
        },
    )
    assert bad_dev.status_code == 422


@pytest.mark.asyncio
async def test_device_crud_topology_and_live_poll_honesty(client: AsyncClient, auth_headers: dict):
    # Create two live devices (unreachable TEST-NET-1 IP 192.0.2.10 and 192.0.2.11)
    r1 = await client.post(
        "/api/v1/devices",
        headers=auth_headers,
        json={
            "hostname": "live-rtr-01",
            "ip_address": "192.0.2.10",
            "device_type": "router",
            "vendor": "Cisco",
            "model": "ISR-4431",
            "vlan_ids": [10, 20],
            "snmp": {"enabled": False, "version": "v2c", "port": 161, "community": "public"},
            "is_demo": False,
        },
    )
    assert r1.status_code == 201, r1.text
    dev1 = r1.json()

    r2 = await client.post(
        "/api/v1/devices",
        headers=auth_headers,
        json={
            "hostname": "live-fw-01",
            "ip_address": "192.0.2.11",
            "device_type": "firewall",
            "vendor": "Palo Alto",
            "model": "PA-820",
            "vlan_ids": [10, 99],
            "snmp": {"enabled": False, "version": "v2c", "port": 161, "community": "public"},
            "is_demo": False,
        },
    )
    assert r2.status_code == 201, r2.text
    dev2 = r2.json()

    # Live poll on unreachable IP MUST report offline and None CPU/Memory (NO fake data!)
    poll = await client.post(f"/api/v1/monitoring/poll/{dev1['id']}", headers=auth_headers)
    assert poll.status_code == 200, poll.text
    p_data = poll.json()
    assert p_data["is_demo"] is False
    assert p_data["poll_success"] is False
    assert p_data["status"] == "offline"
    assert p_data["cpu_pct"] is None
    assert p_data["memory_pct"] is None

    # Create topology link between live devices
    lnk = await client.post(
        "/api/v1/topology/links",
        headers=auth_headers,
        json={
            "source_device_id": dev1["id"],
            "target_device_id": dev2["id"],
            "source_interface": "Gi0/0/1",
            "target_interface": "eth1/1",
            "link_type": "fiber_10g",
            "bandwidth_mbps": 10000,
            "vlan_id": 10,
            "vlan_name": "VLAN-10-MGMT",
            "is_demo": False,
        },
    )
    assert lnk.status_code == 201, lnk.text

    topo = await client.get("/api/v1/topology?mode=live", headers=auth_headers)
    assert topo.status_code == 200
    assert len(topo.json()["nodes"]) == 2
    assert len(topo.json()["edges"]) == 1

    # Update device and cleanup
    upd = await client.put(
        f"/api/v1/devices/{dev1['id']}",
        headers=auth_headers,
        json={"location": "HQ-MDF-Rack-2"},
    )
    assert upd.status_code == 200
    assert upd.json()["location"] == "HQ-MDF-Rack-2"

    del1 = await client.delete(f"/api/v1/devices/{dev1['id']}", headers=auth_headers)
    del2 = await client.delete(f"/api/v1/devices/{dev2['id']}", headers=auth_headers)
    assert del1.status_code == 200
    assert del2.status_code == 200


@pytest.mark.asyncio
async def test_incidents_and_security_workflows(client: AsyncClient, auth_headers: dict):
    # Create incident
    inc = await client.post(
        "/api/v1/incidents",
        headers=auth_headers,
        json={
            "title": "Core Link Saturation",
            "description": "Uplink exceeded 90% utilization for 10m",
            "severity": "high",
            "device_hostname": "live-rtr-01",
            "is_demo": False,
        },
    )
    assert inc.status_code == 201
    inc_id = inc.json()["id"]

    # Add troubleshooting note
    note = await client.post(
        f"/api/v1/incidents/{inc_id}/notes",
        headers=auth_headers,
        json={"note": "Rerouted backup replication traffic to secondary path"},
    )
    assert note.status_code == 200
    assert note.json()["status"] == "investigating"
    assert len(note.json()["notes"]) == 1

    # Resolve incident
    res = await client.post(
        f"/api/v1/incidents/{inc_id}/resolve",
        headers=auth_headers,
        json={"resolution_summary": "Traffic balanced across ECMP links", "root_cause": "Unscheduled backup job"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "resolved"

    # Security incident & firewall rule audit
    sec = await client.post(
        "/api/v1/security/incidents",
        headers=auth_headers,
        json={
            "title": "Unauthorized Port Scan",
            "category": "port_scan",
            "severity": "high",
            "source_ip": "203.0.113.55",
            "target_hostname": "edge-fw-01",
            "description": "SYN scan across ports 22-443",
            "is_demo": False,
        },
    )
    assert sec.status_code == 201

    rule = await client.post(
        "/api/v1/security/rules",
        headers=auth_headers,
        json={
            "firewall_hostname": "edge-fw-01",
            "rule_name": "BLOCK-SCANNER-203",
            "action": "DENY",
            "source_cidr": "203.0.113.55/32",
            "destination_cidr": "10.0.0.0/8",
            "port_protocol": "ANY",
            "compliance_status": "compliant",
            "is_demo": False,
        },
    )
    assert rule.status_code == 201


@pytest.mark.asyncio
async def test_zabbix_and_reports_pdf_csv(client: AsyncClient, auth_headers: dict):
    # Demo Zabbix hosts & problems
    z_hosts = await client.get("/api/v1/zabbix/hosts?mode=demo", headers=auth_headers)
    assert z_hosts.status_code == 200
    assert z_hosts.json()["is_demo"] is True
    assert len(z_hosts.json()["hosts"]) >= 3

    z_probs = await client.get("/api/v1/zabbix/problems?mode=demo", headers=auth_headers)
    assert z_probs.status_code == 200
    assert len(z_probs.json()["problems"]) >= 2

    # Save Zabbix config and confirm masked output
    z_cfg = await client.put(
        "/api/v1/zabbix/config",
        headers=auth_headers,
        json={
            "url": "https://zabbix.enterprise.local",
            "api_token": "secret-zbx-token-12345",
            "verify_ssl": True,
        },
    )
    assert z_cfg.status_code == 200
    assert z_cfg.json()["has_token"] is True
    assert "api_token" not in z_cfg.json()

    # Export CSV & PDF reports
    csv_resp = await client.get("/api/v1/reports/export?report_type=availability&format=csv&mode=demo", headers=auth_headers)
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    assert b"core-rtr-01" in csv_resp.content

    pdf_resp = await client.get("/api/v1/reports/export?report_type=incidents&format=pdf&mode=demo", headers=auth_headers)
    assert pdf_resp.status_code == 200
    assert "application/pdf" in pdf_resp.headers["content-type"]
    assert pdf_resp.content.startswith(b"%PDF")
