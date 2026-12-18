from fastapi import APIRouter

from app.api.v1 import auth, dashboard, devices, incidents, monitoring, reports, security, topology, zabbix

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(dashboard.router)
api_router.include_router(devices.router)
api_router.include_router(topology.router)
api_router.include_router(monitoring.router)
api_router.include_router(zabbix.router)
api_router.include_router(security.router)
api_router.include_router(incidents.router)
api_router.include_router(reports.router)
