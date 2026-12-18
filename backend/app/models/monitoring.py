from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field


class InterfaceMetric(BaseModel):
    name: str
    admin_status: str = "up"
    oper_status: str = "up"
    speed_mbps: int = 1000
    in_mbps: float = 0.0
    out_mbps: float = 0.0
    errors: int = 0


class MetricSnapshotOut(BaseModel):
    id: str
    device_id: str
    hostname: str
    ip_address: str
    device_type: str
    status: str
    cpu_pct: Optional[float] = None
    memory_pct: Optional[float] = None
    in_traffic_mbps: Optional[float] = None
    out_traffic_mbps: Optional[float] = None
    packet_loss_pct: Optional[float] = None
    latency_ms: Optional[float] = None
    sys_descr: Optional[str] = None
    uptime_seconds: Optional[int] = None
    interfaces: List[InterfaceMetric] = Field(default_factory=list)
    poll_method: str = "snmp"
    poll_success: bool = True
    error_message: Optional[str] = None
    is_demo: bool = False
    data_source: str = "live"
    recorded_at: datetime


class PollRequest(BaseModel):
    mode: str = Field(default="live", pattern=r"^(live|demo)$")
