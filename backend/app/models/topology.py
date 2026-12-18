from datetime import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field, model_validator


class LinkType(str, Enum):
    FIBER_10G = "fiber_10g"
    ETHERNET_1G = "ethernet_1g"
    TRUNK = "trunk"
    VPN_TUNNEL = "vpn_tunnel"


class LinkStatus(str, Enum):
    UP = "up"
    DEGRADED = "degraded"
    DOWN = "down"


class TopologyLinkCreate(BaseModel):
    source_device_id: str = Field(..., min_length=1)
    target_device_id: str = Field(..., min_length=1)
    source_interface: str = Field(default="Gi0/1", min_length=1, max_length=64)
    target_interface: str = Field(default="Gi0/1", min_length=1, max_length=64)
    link_type: LinkType = LinkType.ETHERNET_1G
    bandwidth_mbps: int = Field(default=1000, ge=1, le=400000)
    vlan_id: int = Field(default=1, ge=1, le=4094)
    vlan_name: str = Field(default="VLAN-1-MGMT", min_length=1, max_length=64)
    status: LinkStatus = LinkStatus.UP
    is_demo: bool = False

    @model_validator(mode="after")
    def ensure_distinct_endpoints(self) -> "TopologyLinkCreate":
        if self.source_device_id == self.target_device_id:
            raise ValueError("Source and target device must be different")
        return self


class TopologyLinkOut(TopologyLinkCreate):
    id: str
    created_at: datetime


class NodePositionUpdate(BaseModel):
    device_id: str
    x: float
    y: float


class TopologyPositionsBatch(BaseModel):
    positions: List[NodePositionUpdate]
