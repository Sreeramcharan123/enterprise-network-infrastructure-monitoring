import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class DatabaseManager:
    """Manages async MongoDB connection lifecycle with optional mongomock fallback for local dev/testing."""

    def __init__(self) -> None:
        self.client: Optional[Any] = None
        self.db: Optional[AsyncIOMotorDatabase] = None
        self.backend_type: str = "uninitialized"
        self.is_connected: bool = False

    async def connect(self) -> None:
        settings = get_settings()
        mode = settings.DB_MODE.lower().strip()

        if mode in ("auto", "mongodb"):
            try:
                motor_client = AsyncIOMotorClient(
                    settings.MONGODB_URI,
                    serverSelectionTimeoutMS=2000,
                    connectTimeoutMS=2000,
                )
                await motor_client.admin.command("ping")
                self.client = motor_client
                self.db = motor_client[settings.MONGODB_DB_NAME]
                self.backend_type = "mongodb"
                self.is_connected = True
                logger.info("Connected to MongoDB at %s (db=%s)", settings.MONGODB_URI, settings.MONGODB_DB_NAME)
                await self._ensure_indexes()
                return
            except Exception as exc:
                if mode == "mongodb" or not settings.ALLOW_MONGOMOCK_FALLBACK:
                    logger.error("Failed to connect to MongoDB: %s", exc)
                    raise
                logger.warning(
                    "MongoDB unavailable (%s). Falling back to mongomock-motor (dev/test mode).",
                    exc,
                )

        # Fallback or explicit mongomock mode
        from mongomock_motor import AsyncMongoMockClient

        mock_client = AsyncMongoMockClient()
        self.client = mock_client
        self.db = mock_client[settings.MONGODB_DB_NAME]
        self.backend_type = "mongomock"
        self.is_connected = True
        await self._load_mock_snapshot()
        await self._ensure_indexes()
        logger.info("Using mongomock-motor database (db=%s)", settings.MONGODB_DB_NAME)

    async def disconnect(self) -> None:
        if self.backend_type == "mongomock":
            await self.persist_mock_snapshot()
        if self.client is not None:
            close_fn = getattr(self.client, "close", None)
            if callable(close_fn):
                close_fn()
        self.is_connected = False

    async def _ensure_indexes(self) -> None:
        if self.db is None:
            return
        try:
            await self.db.users.create_index("username", unique=True)
            await self.db.users.create_index("email", unique=True)
            await self.db.devices.create_index([("ip_address", 1), ("is_demo", 1)], unique=True)
            await self.db.devices.create_index("hostname")
            await self.db.metric_snapshots.create_index([("device_id", 1), ("recorded_at", -1)])
            await self.db.incidents.create_index([("status", 1), ("severity", 1)])
            await self.db.security_events.create_index([("timestamp", -1)])
            await self.db.topology_links.create_index([("source_device_id", 1), ("target_device_id", 1)])
        except Exception as exc:
            logger.debug("Index creation note: %s", exc)

    def _encode_doc(self, value: Any) -> Any:
        if isinstance(value, ObjectId):
            return {"$oid": str(value)}
        if isinstance(value, datetime):
            if value.tzinfo is None:
                value = value.replace(tzinfo=timezone.utc)
            return {"$date": value.isoformat()}
        if isinstance(value, dict):
            return {k: self._encode_doc(v) for k, v in value.items()}
        if isinstance(value, list):
            return [self._encode_doc(v) for v in value]
        return value

    def _decode_doc(self, value: Any) -> Any:
        if isinstance(value, dict):
            if set(value.keys()) == {"$oid"}:
                return ObjectId(value["$oid"])
            if set(value.keys()) == {"$date"}:
                return datetime.fromisoformat(value["$date"])
            return {k: self._decode_doc(v) for k, v in value.items()}
        if isinstance(value, list):
            return [self._decode_doc(v) for v in value]
        return value

    async def persist_mock_snapshot(self) -> None:
        if self.backend_type != "mongomock" or self.db is None:
            return
        settings = get_settings()
        if not settings.MONGOMOCK_PERSIST_PATH:
            return
        try:
            path = Path(settings.MONGOMOCK_PERSIST_PATH)
            path.parent.mkdir(parents=True, exist_ok=True)
            col_names = await self.db.list_collection_names()
            dump = {}
            for name in col_names:
                docs = await self.db[name].find({}).to_list(length=5000)
                dump[name] = [self._encode_doc(d) for d in docs]
            path.write_text(json.dumps(dump, indent=2), encoding="utf-8")
        except Exception as exc:
            logger.warning("Failed to persist mongomock snapshot: %s", exc)

    async def _load_mock_snapshot(self) -> None:
        settings = get_settings()
        if not settings.MONGOMOCK_PERSIST_PATH or self.db is None:
            return
        path = Path(settings.MONGOMOCK_PERSIST_PATH)
        if not path.exists():
            return
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            for col_name, docs in raw.items():
                if docs:
                    decoded = [self._decode_doc(d) for d in docs]
                    await self.db[col_name].insert_many(decoded)
            logger.info("Restored mongomock snapshot from %s", path)
        except Exception as exc:
            logger.warning("Could not restore mongomock snapshot: %s", exc)


db_manager = DatabaseManager()


def get_database() -> AsyncIOMotorDatabase:
    if db_manager.db is None:
        raise RuntimeError("Database is not initialized")
    return db_manager.db
