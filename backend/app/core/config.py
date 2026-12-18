from functools import lru_cache
from typing import List
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env file."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    APP_NAME: str = "Enterprise Network Infrastructure & Security Monitoring System"
    APP_VERSION: str = "1.0.0"
    APP_ENV: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # JWT Security
    JWT_SECRET_KEY: str = Field(
        default="dev-only-insecure-secret-change-in-production-9f8a7b6c5d4e3f2a",
        min_length=16,
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    # Initial Admin Seed
    DEFAULT_ADMIN_USERNAME: str = "nocadmin"
    DEFAULT_ADMIN_EMAIL: str = "nocadmin@enterprise-noc.com"
    DEFAULT_ADMIN_PASSWORD: str = "ChangeMe!Noc2026"

    # MongoDB Configuration
    DB_MODE: str = "auto"  # auto | mongodb | mongomock
    MONGODB_URI: str = "mongodb://localhost:27017"
    MONGODB_DB_NAME: str = "enterprise_noc"
    ALLOW_MONGOMOCK_FALLBACK: bool = True
    MONGOMOCK_PERSIST_PATH: str = "./data/noc_dev_db.json"

    # Monitoring & Demo Mode
    DEMO_MODE_ENABLED: bool = True
    SNMP_TIMEOUT_SECONDS: float = 2.0
    SNMP_RETRIES: int = 1

    # Optional default Zabbix configuration from env
    ZABBIX_URL: str = ""
    ZABBIX_API_TOKEN: str = ""
    ZABBIX_USERNAME: str = ""
    ZABBIX_PASSWORD: str = ""
    ZABBIX_VERIFY_SSL: bool = True

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
