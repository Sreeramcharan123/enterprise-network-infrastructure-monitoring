import ipaddress
import re
from datetime import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


HOSTNAME_REGEX = re.compile(r"^[a-zA-Z0-9]([a-zA-Z0-9\-_.]{0,126}[a-zA-Z0-9])?$")


class DeviceType(str, Enum):
    ROUTER = "router"
    SWITCH = "switch"
    FIREWALL = "firewall"
    SERVER = "server"


class DeviceStatus(str, Enum):
    ONLINE = "online"
    OFFLINE = "offline"
    DEGRADED = "degraded"
    UNKNOWN = "unknown"


class SNMPVersion(str, Enum):
    V1 = "v1"
    V2C = "v2c"
    V3 = "v3"


class SNMPConfig(BaseModel):
    enabled: bool = True
    version: SNMPVersion = SNMPVersion.V2C
    port: int = Field(default=161, ge=1, le=65535)
    community: str = Field(default="public", min_length=1, max_length=64)
    v3_username: Optional[str] = Field(default=None, max_length=64)
    v3_auth_protocol: Optional[str] = Field(default="SHA", pattern=r"^(MD5|SHA|SHA256)?$")
    v3_auth_key: Optional[str] = Field(default=None, max_length=128)
    v3_priv_protocol: Optional[str] = Field(default="AES", pattern=r"^(DES|AES|AES256)?$")
    v3_priv_key: Optional[str] = Field(default=None, max_length=128)

    @model_validator(mode="after")
    def validate_v3_fields(self) -> "SNMPConfig":
        if self.enabled and self.version == SNMPVersion.V3 and not self.v3_username:
            raise ValueError("SNMP v3 requires v3_username when SNMP is enabled")
        return self


class DeviceBase(BaseModel):
    hostname: str = Field(..., min_length=2, max_length=128)
    ip_address: str = Field(..., min_length=3, max_length=45)
    device_type: DeviceType
    vendor: str = Field(default="Generic", min_length=1, max_length=64)
    model: str = Field(default="Standard", min_length=1, max_length=64)
    location: str = Field(default="Core DC-1", min_length=1, max_length=128)
    vlan_ids: List[int] = Field(default_factory=lambda: [1])
    management_port: int = Field(default=22, ge=1, le=65535)
    availability_check_enabled: bool = True
    snmp: SNMPConfig = Field(default_factory=SNMPConfig)
    description: str = Field(default="", max_length=500)
    position_x: Optional[float] = None
    position_y: Optional[float] = None

    @field_validator("hostname")
    @classmethod
    def validate_hostname(cls, value: str) -> str:
        clean = value.strip()
        if not HOSTNAME_REGEX.match(clean):
            raise ValueError("Hostname must contain only alphanumeric characters, dots, hyphens, or underscores")
        return clean

    @field_validator("ip_address")
    @classmethod
    def validate_ip(cls, value: str) -> str:
        clean = value.strip()
        try:
            ipaddress.ip_address(clean)
        except ValueError as exc:
            raise ValueError(f"Invalid IPv4/IPv6 address: '{clean}'") from exc
        return clean

    @field_validator("vlan_ids")
    @classmethod
    def validate_vlans(cls, vlans: List[int]) -> List[int]:
        for vid in vlans:
            if vid < 1 or vid > 4094:
                raise ValueError(f"VLAN ID {vid} out of valid range (1-4094)")
        return sorted(set(vlans))


class DeviceCreate(DeviceBase):
    is_demo: bool = False


class DeviceUpdate(BaseModel):
    hostname: Optional[str] = Field(default=None, min_length=2, max_length=128)
    ip_address: Optional[str] = Field(default=None, min_length=3, max_length=45)
    device_type: Optional[DeviceType] = None
    vendor: Optional[str] = Field(default=None, min_length=1, max_length=64)
    model: Optional[str] = Field(default=None, min_length=1, max_length=64)
    location: Optional[str] = Field(default=None, min_length=1, max_length=128)
    vlan_ids: Optional[List[int]] = None
    management_port: Optional[int] = Field(default=None, ge=1, le=65535)
    availability_check_enabled: Optional[bool] = None
    snmp: Optional[SNMPConfig] = None
    description: Optional[str] = Field(default=None, max_length=500)
    status: Optional[DeviceStatus] = None
    position_x: Optional[float] = None
    position_y: Optional[float] = None

    @field_validator("hostname")
    @classmethod
    def validate_hostname(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        clean = value.strip()
        if not HOSTNAME_REGEX.match(clean):
            raise ValueError("Invalid hostname format")
        return clean

    @field_validator("ip_address")
    @classmethod
    def validate_ip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        clean = value.strip()
        try:
            ipaddress.ip_address(clean)
        except ValueError as exc:
            raise ValueError(f"Invalid IPv4/IPv6 address: '{clean}'") from exc
        return clean

    @field_validator("vlan_ids")
    @classmethod
    def validate_vlans(cls, vlans: Optional[List[int]]) -> Optional[List[int]]:
        if vlans is None:
            return vlans
        for vid in vlans:
            if vid < 1 or vid > 4094:
                raise ValueError(f"VLAN ID {vid} out of valid range (1-4094)")
        return sorted(set(vlans))


class DeviceOut(DeviceBase):
    id: str
    status: DeviceStatus = DeviceStatus.UNKNOWN
    is_demo: bool = False
    data_source: str = "live"
    last_checked_at: Optional[datetime] = None
    last_latency_ms: Optional[float] = None
    uptime_seconds: Optional[int] = None
    zabbix_host_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime
