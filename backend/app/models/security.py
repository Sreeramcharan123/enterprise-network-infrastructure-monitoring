from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class SecuritySeverity(str, Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class SecurityIncidentStatus(str, Enum):
    OPEN = "open"
    CONTAINED = "contained"
    RESOLVED = "resolved"


class SecurityIncidentCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    category: str = Field(..., min_length=2, max_length=80)  # e.g. unauthorized_access, port_scan, policy_violation
    severity: SecuritySeverity = SecuritySeverity.HIGH
    source_ip: str = Field(..., min_length=3, max_length=45)
    target_device_id: Optional[str] = None
    target_hostname: Optional[str] = Field(default=None, max_length=128)
    description: str = Field(..., min_length=5, max_length=2000)
    is_demo: bool = False


class SecurityIncidentUpdate(BaseModel):
    status: Optional[SecurityIncidentStatus] = None
    severity: Optional[SecuritySeverity] = None
    remediation_notes: Optional[str] = Field(default=None, max_length=2000)


class FirewallRuleAuditCreate(BaseModel):
    firewall_device_id: Optional[str] = None
    firewall_hostname: str = Field(..., min_length=2, max_length=128)
    rule_name: str = Field(..., min_length=2, max_length=120)
    action: str = Field(..., pattern=r"^(ALLOW|DENY|DROP|LOG)$")
    source_cidr: str = Field(..., min_length=3, max_length=64)
    destination_cidr: str = Field(..., min_length=3, max_length=64)
    port_protocol: str = Field(..., min_length=1, max_length=40)
    compliance_status: str = Field(default="compliant", pattern=r"^(compliant|warning|non_compliant)$")
    audit_note: str = Field(default="", max_length=500)
    is_demo: bool = False


class FirewallRuleAuditUpdate(BaseModel):
    compliance_status: Optional[str] = Field(default=None, pattern=r"^(compliant|warning|non_compliant)$")
    action: Optional[str] = Field(default=None, pattern=r"^(ALLOW|DENY|DROP|LOG)$")
    audit_note: Optional[str] = Field(default=None, max_length=500)


class SecurityEventCreate(BaseModel):
    event_type: str = Field(..., min_length=2, max_length=80)
    severity: SecuritySeverity = SecuritySeverity.MEDIUM
    source_ip: Optional[str] = None
    device_hostname: Optional[str] = None
    message: str = Field(..., min_length=3, max_length=1000)
    is_demo: bool = False
