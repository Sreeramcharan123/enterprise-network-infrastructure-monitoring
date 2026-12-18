from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


class ZabbixConfigIn(BaseModel):
    url: str = Field(..., min_length=7, max_length=255)
    api_token: Optional[str] = Field(default=None, max_length=255)
    username: Optional[str] = Field(default=None, max_length=128)
    password: Optional[str] = Field(default=None, max_length=128)
    verify_ssl: bool = True

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        clean = value.strip().rstrip("/")
        if not (clean.startswith("http://") or clean.startswith("https://")):
            raise ValueError("Zabbix URL must start with http:// or https://")
        return clean

    @model_validator(mode="after")
    def validate_auth(self) -> "ZabbixConfigIn":
        if not self.api_token and not (self.username and self.password):
            raise ValueError("Provide either api_token or both username and password")
        return self


class ZabbixConfigOut(BaseModel):
    configured: bool
    url: Optional[str] = None
    auth_method: Optional[str] = None
    has_token: bool = False
    username: Optional[str] = None
    verify_ssl: bool = True
    last_tested_at: Optional[datetime] = None
    last_test_ok: Optional[bool] = None
    last_test_message: Optional[str] = None
    zabbix_version: Optional[str] = None


class ZabbixImportRequest(BaseModel):
    host_ids: List[str] = Field(..., min_length=1)
    mode: str = Field(default="live", pattern=r"^(live|demo)$")
