import csv
import io
from datetime import datetime, timezone
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape, letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_csv_bytes(headers: List[str], rows: List[List[Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(["" if val is None else val for val in row])
    return buf.getvalue().encode("utf-8")


def generate_pdf_bytes(
    *,
    title: str,
    report_type: str,
    data_mode: str,
    headers: List[str],
    rows: List[List[Any]],
    summary_lines: List[str],
) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(letter),
        leftMargin=0.45 * inch,
        rightMargin=0.45 * inch,
        topMargin=0.45 * inch,
        bottomMargin=0.45 * inch,
    )
    styles = getSampleStyleSheet()
    elements = []

    mode_badge = "DEMO (SIMULATED TELEMETRY)" if data_mode == "demo" else "LIVE INFRASTRUCTURE DATA"
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    elements.append(Paragraph(f"<b>Enterprise NOC Platform — {title}</b>", styles["Title"]))
    elements.append(
        Paragraph(
            f"Report Type: <b>{report_type.upper()}</b> &nbsp;|&nbsp; Mode: <b>{mode_badge}</b> &nbsp;|&nbsp; Generated: {generated_at}",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 10))

    for line in summary_lines:
        elements.append(Paragraph(f"• {line}", styles["Normal"]))
    elements.append(Spacer(1, 12))

    table_data = [headers]
    if rows:
        for r in rows:
            table_data.append([str(c if c is not None else "-")[:48] for c in r])
    else:
        table_data.append(["No records available for the selected mode and filters"] + [""] * (len(headers) - 1))

    col_count = max(1, len(headers))
    avail_width = 10.1 * inch
    col_widths = [avail_width / col_count] * col_count

    table = Table(table_data, colWidths=col_widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#38BDF8")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 7),
                ("TOPPADDING", (0, 0), (-1, 0), 7),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FAFC")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5F9")]),
                ("TEXTCOLOR", (0, 1), (-1, -1), colors.HexColor("#0F172A")),
                ("FONTSIZE", (0, 1), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    return buf.getvalue()
