from enum import Enum
from typing import Any, Dict, List, Tuple

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.core.database import get_database
from app.core.security import get_current_user
from app.models.common import DataMode
from app.services.report_service import generate_csv_bytes, generate_pdf_bytes

router = APIRouter(prefix="/reports", tags=["Reports"])


class ReportType(str, Enum):
    AVAILABILITY = "availability"
    TRAFFIC = "traffic"
    INCIDENTS = "incidents"
    MONITORING = "monitoring"


class ExportFormat(str, Enum):
    PDF = "pdf"
    CSV = "csv"


async def _build_report_dataset(
    db, report_type: ReportType, mode: DataMode
) -> Tuple[str, List[str], List[List[Any]], List[str]]:
    is_demo = mode == DataMode.DEMO
    query = {"is_demo": is_demo}
    mode_tag = "DEMO" if is_demo else "LIVE"

    if report_type == ReportType.AVAILABILITY:
        devices = await db.devices.find(query).sort("hostname", 1).to_list(length=500)
        headers = ["Hostname", "IP Address", "Type", "Location", "Status", "Latency (ms)", "Uptime (h)", "Data Mode"]
        rows = []
        for d in devices:
            uptime_h = round(d["uptime_seconds"] / 3600, 1) if d.get("uptime_seconds") is not None else "-"
            rows.append(
                [
                    d["hostname"],
                    d["ip_address"],
                    d["device_type"],
                    d.get("location", "-"),
                    d.get("status", "unknown").upper(),
                    d.get("last_latency_ms") if d.get("last_latency_ms") is not None else "-",
                    uptime_h,
                    mode_tag,
                ]
            )
        online = sum(1 for d in devices if d.get("status") == "online")
        avail = f"{round((online / len(devices)) * 100, 2)}%" if devices else "N/A"
        summary = [
            f"Total Devices: {len(devices)} | Online: {online} | Overall Availability: {avail}",
            f"Data Source Mode: {mode_tag}",
        ]
        return "Device Availability Report", headers, rows, summary

    if report_type == ReportType.TRAFFIC:
        snaps = (
            await db.metric_snapshots.find(query)
            .sort("recorded_at", -1)
            .to_list(length=200)
        )
        headers = ["Timestamp (UTC)", "Device", "IP Address", "Inbound (Mbps)", "Outbound (Mbps)", "Packet Loss (%)", "Latency (ms)", "Data Mode"]
        rows = []
        for s in snaps[:100]:
            ts = s["recorded_at"].strftime("%Y-%m-%d %H:%M:%S") if s.get("recorded_at") else "-"
            rows.append(
                [
                    ts,
                    s.get("hostname", "-"),
                    s.get("ip_address", "-"),
                    s.get("in_traffic_mbps") if s.get("in_traffic_mbps") is not None else "-",
                    s.get("out_traffic_mbps") if s.get("out_traffic_mbps") is not None else "-",
                    s.get("packet_loss_pct") if s.get("packet_loss_pct") is not None else "-",
                    s.get("latency_ms") if s.get("latency_ms") is not None else "-",
                    mode_tag,
                ]
            )
        summary = [
            f"Traffic Samples Included: {len(rows)}",
            f"Data Source Mode: {mode_tag}",
        ]
        return "Network Traffic Report", headers, rows, summary

    if report_type == ReportType.INCIDENTS:
        incidents = await db.incidents.find(query).sort("created_at", -1).to_list(length=300)
        headers = ["Title", "Severity", "Status", "Device", "Assignee", "Created (UTC)", "Resolution", "Data Mode"]
        rows = []
        for inc in incidents:
            ts = inc["created_at"].strftime("%Y-%m-%d %H:%M") if inc.get("created_at") else "-"
            rows.append(
                [
                    inc["title"],
                    inc["severity"].upper(),
                    inc["status"].upper(),
                    inc.get("device_hostname") or "-",
                    inc.get("assigned_to") or "-",
                    ts,
                    inc.get("resolution_summary") or "-",
                    mode_tag,
                ]
            )
        open_cnt = sum(1 for i in incidents if i["status"] in ("open", "investigating", "mitigated"))
        summary = [
            f"Total Incidents: {len(incidents)} | Active: {open_cnt} | Resolved/Closed: {len(incidents) - open_cnt}",
            f"Data Source Mode: {mode_tag}",
        ]
        return "Incident Management Report", headers, rows, summary

    # ReportType.MONITORING
    snaps = await db.metric_snapshots.find(query).sort("recorded_at", -1).to_list(length=200)
    headers = ["Timestamp (UTC)", "Hostname", "Status", "CPU (%)", "Memory (%)", "Latency (ms)", "Poll Method", "Data Mode"]
    rows = []
    for s in snaps[:100]:
        ts = s["recorded_at"].strftime("%Y-%m-%d %H:%M:%S") if s.get("recorded_at") else "-"
        rows.append(
            [
                ts,
                s.get("hostname", "-"),
                s.get("status", "-").upper(),
                s.get("cpu_pct") if s.get("cpu_pct") is not None else "-",
                s.get("memory_pct") if s.get("memory_pct") is not None else "-",
                s.get("latency_ms") if s.get("latency_ms") is not None else "-",
                s.get("poll_method", "-"),
                mode_tag,
            ]
        )
    summary = [
        f"Monitoring Polls Recorded: {len(rows)}",
        f"Data Source Mode: {mode_tag}",
    ]
    return "Infrastructure Monitoring Report", headers, rows, summary


@router.get("/preview")
async def preview_report(
    report_type: ReportType = Query(default=ReportType.AVAILABILITY),
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    title, headers, rows, summary = await _build_report_dataset(db, report_type, mode)
    return {
        "title": title,
        "report_type": report_type.value,
        "data_mode": mode.value,
        "is_demo": mode == DataMode.DEMO,
        "summary": summary,
        "headers": headers,
        "rows": rows,
    }


@router.get("/export")
async def export_report(
    report_type: ReportType = Query(default=ReportType.AVAILABILITY),
    export_format: ExportFormat = Query(default=ExportFormat.PDF, alias="format"),
    mode: DataMode = Query(default=DataMode.LIVE),
    _: Dict[str, Any] = Depends(get_current_user),
) -> Response:
    db = get_database()
    title, headers, rows, summary = await _build_report_dataset(db, report_type, mode)
    filename_base = f"noc_{report_type.value}_{mode.value}_report"

    if export_format == ExportFormat.CSV:
        content = generate_csv_bytes(headers, rows)
        return Response(
            content=content,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename_base}.csv"'},
        )

    pdf_bytes = generate_pdf_bytes(
        title=title,
        report_type=report_type.value,
        data_mode=mode.value,
        headers=headers,
        rows=rows,
        summary_lines=summary,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename_base}.pdf"'},
    )
