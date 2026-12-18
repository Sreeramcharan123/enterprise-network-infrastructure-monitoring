import logging
from contextlib import asynccontextmanager
from typing import Any, Dict

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import db_manager
from app.core.seed import seed_initial_data

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await db_manager.connect()
    if db_manager.db is not None:
        await seed_initial_data(db_manager.db)
        await db_manager.persist_mock_snapshot()
    yield
    await db_manager.disconnect()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "Enterprise Network Infrastructure & Security Monitoring System (NOC Platform). "
            "Provides real-time SNMP polling, Zabbix API integration, interactive topology management, "
            "firewall & security auditing, incident workflows, and PDF/CSV reporting. "
            "Strictly separates LIVE infrastructure telemetry from DEMO simulation mode."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_: Request, exc: RequestValidationError):
        errors = [
            {"field": ".".join(str(x) for x in err["loc"]), "message": err["msg"]}
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content={"detail": "Input validation failed", "errors": errors},
        )

    @app.get("/health", tags=["System"])
    async def health_check() -> Dict[str, Any]:
        return {
            "status": "healthy" if db_manager.is_connected else "degraded",
            "database_backend": db_manager.backend_type,
            "database_connected": db_manager.is_connected,
            "demo_mode_enabled": settings.DEMO_MODE_ENABLED,
            "version": settings.APP_VERSION,
        }

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    return app


app = create_app()
