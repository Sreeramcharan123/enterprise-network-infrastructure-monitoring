# Enterprise Network Infrastructure & Security Monitoring System

A full-stack Network Operations Center (NOC) monitoring and SecOps platform built with **React.js + Tailwind CSS**, **Python FastAPI**, **MongoDB**, **React Flow**, **Recharts**, **SNMP (pysnmp)**, **Zabbix JSON-RPC API**, and **JWT Authentication**.

---

## Core Architecture & Design Principles

- **Strict LIVE vs. DEMO Separation**:
  - **LIVE Mode (`mode=live`)**: Only queries real devices registered in LIVE inventory, performs actual TCP/SNMP (`v1` / `v2c` / `v3`) polling and real Zabbix JSON-RPC calls. **Never fabricates CPU, memory, or traffic metrics when hosts are unreachable or unconfigured.**
  - **DEMO Mode (`mode=demo`)**: Explicitly labeled `DEMO` across UI badges, banners, API payloads (`is_demo: true`), and PDF/CSV exports so simulated telemetry can never be mistaken for production data.
- **Security & Validation**:
  - JWT Bearer authentication (`HS256`) with Argon2 password hashing (`argon2-cffi`).
  - Role-based access control (`admin`, `operator`, `viewer`).
  - Strict Pydantic v2 input validation for IPv4/IPv6 addresses, hostnames, ports, VLAN ranges (`1–4094`), SNMP v3 parameters, and Zabbix URLs.
- **Database Engine**:
  - Async **MongoDB** via `motor` (`MONGODB_URI`).
  - Configurable `DB_MODE=auto` with optional persistent `mongomock-motor` fallback (`ALLOW_MONGOMOCK_FALLBACK=true`) for seamless local development and automated testing without requiring a local `mongod` service.

---

## Implemented Modules

1. **NOC Dashboard (`/`)** — Total/online/offline/degraded device counts, network availability %, CPU & memory utilization charts, inbound/outbound traffic charts, active incidents, and recent alerts.
2. **Network Topology (`/topology`)** — Interactive React Flow topology graph for routers, switches, firewalls, and servers; VLAN filtering; device-to-device link creation/deletion; clickable device inspector drawer; and persisted node layout positions.
3. **Device Management (`/devices`)** — Full CRUD for devices, IP/hostname/VLAN management, SNMP v1/v2c/v3 configuration, and on-demand availability checks.
4. **Network Monitoring (`/monitoring`)** — Concurrent and single-device SNMP polling, interface operational/admin status & error counters, CPU/memory, traffic, packet loss, and latency charts.
5. **Zabbix Integration (`/zabbix`)** — Zabbix JSON-RPC API configuration & connection testing (Bearer token or username/password), host discovery & one-click import into inventory, active problems/alerts, and monitoring history charts.
6. **Security Monitoring (`/security`)** — Firewall inventory, security incident & unauthorized access alerts, firewall rule compliance audits, and event audit logs.
7. **Incident Management (`/incidents`)** — Create incidents, assign severity, transition workflow statuses, append timestamped troubleshooting notes, resolve with root-cause summary, and browse history.
8. **Reports & Export (`/reports`)** — Interactive preview and server-side **PDF** (`reportlab`) and **CSV** exports for Availability, Network Traffic, Incidents, and Monitoring reports.

---

## Project Structure

```text
.
├── .env.example
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── pytest.ini
│   ├── app/
│   │   ├── main.py
│   │   ├── core/          # config, database, jwt security, demo seeder
│   │   ├── models/        # Pydantic v2 validation & MongoDB schemas
│   │   ├── services/      # SNMP poller, Zabbix client, PDF/CSV reports, audit logger
│   │   └── api/v1/        # REST API routers
│   └── tests/             # Pytest async integration test suite
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    └── src/
        ├── context/       # AuthContext (JWT), DataModeContext (LIVE/DEMO)
        ├── services/      # Fetch API client + file download helper
        ├── components/    # Layout, StatCard, DemoBadge, StatusBadge, Modal
        └── pages/         # All 8 NOC modules + LoginPage
```

---

## Installation & Setup Instructions

### Prerequisites
- **Python 3.11+** (tested on Python 3.13)
- **Node.js 18+** & **npm**
- **MongoDB 6/7+** (optional in dev if `DB_MODE=auto` and `ALLOW_MONGOMOCK_FALLBACK=true`)

### 1. Environment Configuration
Copy `.env.example` to `.env` in the project root and update secrets for production:

```bash
cp .env.example .env
```

Key variables:
- `JWT_SECRET_KEY`: Strong random secret for signing JWTs.
- `MONGODB_URI`: MongoDB connection string (e.g., `mongodb://localhost:27017`).
- `DB_MODE`: `auto` (use MongoDB when reachable, fallback to local JSON-persisted `mongomock`), `mongodb` (strict MongoDB), or `mongomock`.

### 2. Backend Setup & Run
```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
- FastAPI Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc UI: `http://127.0.0.1:8000/redoc`
- Health endpoint: `http://127.0.0.1:8000/health`

### 3. Frontend Setup & Run
```bash
cd frontend
npm install
npm run dev
```
- NOC Dashboard UI: `http://localhost:5173`
- Default development login (seeded from `.env.example`):
  - **Username:** `nocadmin`
  - **Password:** `ChangeMe!Noc2026`

---

## Testing Instructions

### Backend Automated Tests (Pytest)
```bash
python -m pytest -c backend/pytest.ini backend/tests -v
```
Tests verify:
- JWT authentication & registration validation
- Strict separation of LIVE vs DEMO data (ensuring LIVE mode never fabricates telemetry)
- Pydantic IPv4/IPv6 & input validation
- Device CRUD, Topology links, Incident troubleshooting & resolution workflows
- Security incident & firewall rule audit endpoints
- Zabbix configuration masking & demo endpoints
- Real PDF & CSV report exports

### Frontend Production Build Verification
```bash
cd frontend
npm run build
```
