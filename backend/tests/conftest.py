import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

# Ensure backend root is on sys.path
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Force clean isolated mongomock test database with no disk persistence
os.environ["DB_MODE"] = "mongomock"
os.environ["MONGOMOCK_PERSIST_PATH"] = ""
os.environ["DEMO_MODE_ENABLED"] = "true"
os.environ["JWT_SECRET_KEY"] = "test-suite-jwt-secret-key-minimum-32-chars"

from app.core.database import db_manager  # noqa: E402
from app.core.seed import seed_initial_data  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
async def client():
    await db_manager.connect()
    await seed_initial_data(db_manager.db)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
    await db_manager.disconnect()


@pytest.fixture(scope="session")
async def auth_headers(client: AsyncClient):
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": "nocadmin", "password": "ChangeMe!Noc2026"},
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
