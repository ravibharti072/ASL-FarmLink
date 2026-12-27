"""Dependency-free A4 GST Tax Invoice PDF 1.4 generator."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True)
class InvoicePdfLine:
    description: str
    hsn_code: str
    quantity: Decimal
    unit: str
    unit_price: Decimal
    taxable_amount: Decimal
    tax_rate_percent: Decimal
    line_total: Decimal


@dataclass(frozen=True)
class InvoicePdfData:
    company_name: str
    company_address: str
    company_contact: str
    company_email: str
    invoice_number: str
    invoice_date: str
    due_date: str
    status: str
    gst_type: str
    customer_name: str
    customer_code: str
    customer_address: str
    customer_gstin: str
    subtotal: Decimal
    cgst_amount: Decimal
    sgst_amount: Decimal
    igst_amount: Decimal
    total_tax: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    balance_due: Decimal
    notes: str
    lines: list[InvoicePdfLine]


def _escape_pdf_text(raw: str) -> str:
    """Escape text for a PDF literal string using ASCII-safe WinAnsi characters."""
    ascii_safe = (
        raw.replace("₹", "Rs. ")
        .replace("—", "-")
        .replace("–", "-")
        .encode("latin-1", errors="replace")
        .decode("latin-1")
    )
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _draw_text(
    cmds: list[str],
    x: float,
    y: float,
    text: str,
    *,
    font: str = "F1",
    size: float = 9.0,
) -> None:
    cmds.append(f"BT /{font} {size:.1f} Tf {x:.2f} {y:.2f} Td ({_escape_pdf_text(text)}) Tj ET")


def _draw_right(
    cmds: list[str],
    right_x: float,
    y: float,
    text: str,
    *,
    font: str = "F1",
    size: float = 9.0,
) -> None:
    # Approximate Helvetica average glyph width (~0.52 * font_size) for clean right alignment
    width = len(text) * size * 0.50
    _draw_text(cmds, max(36.0, right_x - width), y, text, font=font, size=size)


def _draw_line(
    cmds: list[str], x1: float, y1: float, x2: float, y2: float, lw: float = 0.6
) -> None:
    cmds.append(f"{lw:.2f} w {x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S")


def _draw_rect(
    cmds: list[str], x: float, y: float, w: float, h: float, *, fill_gray: float | None = None
) -> None:
    if fill_gray is not None:
        cmds.append(f"{fill_gray:.2f} g {x:.2f} {y:.2f} {w:.2f} {h:.2f} re f 0 g")
    else:
        cmds.append(f"0.6 w {x:.2f} {y:.2f} {w:.2f} {h:.2f} re S")


def _trunc(text: str, max_len: int) -> str:
    return text if len(text) <= max_len else text[: max_len - 1] + "."


def _build_page_streams(data: InvoicePdfData) -> list[bytes]:
    """Render one or more A4 (595.28 x 841.89 pt) content streams."""
    page_w = 595.28
    left = 36.0
    right = page_w - 36.0
    content_w = right - left

    lines = data.lines or [
        InvoicePdfLine(
            description="(No line items)",
            hsn_code="-",
            quantity=Decimal("0"),
            unit="",
            unit_price=Decimal("0.00"),
            taxable_amount=Decimal("0.00"),
            tax_rate_percent=Decimal("0.00"),
            line_total=Decimal("0.00"),
        )
    ]

    first_page_rows = 20
    extra_page_rows = 30
    chunks: list[list[InvoicePdfLine]] = [lines[:first_page_rows]]
    rest = lines[first_page_rows:]
    while rest:
        chunks.append(rest[:extra_page_rows])
        rest = rest[extra_page_rows:]

    streams: list[bytes] = []
    for page_idx, chunk in enumerate(chunks):
        cmds: list[str] = ["0 G 0 g"]
        y = 800.0

        # Header band
        _draw_rect(cmds, left, y - 56, content_w, 60, fill_gray=0.95)
        _draw_text(cmds, left + 12, y - 16, _trunc(data.company_name, 48), font="F2", size=14)
        _draw_text(cmds, left + 12, y - 31, _trunc(data.company_address, 65), size=8.5)
        contact_line = " | ".join(p for p in (data.company_contact, data.company_email) if p)
        if contact_line:
            _draw_text(cmds, left + 12, y - 44, _trunc(contact_line, 65), size=8.0)

        _draw_right(cmds, right - 12, y - 18, "TAX INVOICE", font="F2", size=14)
        _draw_right(
            cmds, right - 12, y - 33, f"Invoice #: {data.invoice_number}", font="F2", size=9
        )
        _draw_right(cmds, right - 12, y - 46, f"Status: {data.status.upper()}", size=8)
        y -= 72

        if page_idx == 0:
            # Bill To & Invoice Metadata box
            _draw_rect(cmds, left, y - 62, content_w, 62)
            _draw_line(cmds, left + 310, y, left + 310, y - 62)

            _draw_text(cmds, left + 10, y - 14, "BILL TO", font="F2", size=8)
            _draw_text(cmds, left + 10, y - 27, _trunc(data.customer_name, 42), font="F2", size=10)
            _draw_text(
                cmds,
                left + 10,
                y - 40,
                _trunc(f"Code: {data.customer_code} | GSTIN: {data.customer_gstin or 'N/A'}", 52),
                size=8,
            )
            _draw_text(cmds, left + 10, y - 53, _trunc(data.customer_address, 52), size=8)

            mx = left + 322
            _draw_text(cmds, mx, y - 15, f"Invoice Date:  {data.invoice_date}", size=8.5)
            _draw_text(cmds, mx, y - 29, f"Due Date:      {data.due_date or '-'}", size=8.5)
            _draw_text(
                cmds,
                mx,
                y - 43,
                f"GST Mode:      {data.gst_type.replace('_', ' ').title()}",
                size=8.5,
            )
            _draw_text(cmds, mx, y - 55, f"Page:          {page_idx + 1} of {len(chunks)}", size=8)
            y -= 78
        else:
            _draw_text(
                cmds, left, y - 12, f"Continued — Page {page_idx + 1} of {len(chunks)}", size=8.5
            )
            y -= 24

        # Line items table header
        _draw_rect(cmds, left, y - 18, content_w, 18, fill_gray=0.90)
        _draw_text(cmds, left + 6, y - 12, "Description", font="F2", size=8.0)
        _draw_text(cmds, left + 186, y - 12, "HSN", font="F2", size=8.0)
        _draw_right(cmds, left + 278, y - 12, "Qty", font="F2", size=8.0)
        _draw_right(cmds, left + 335, y - 12, "Rate", font="F2", size=8.0)
        _draw_right(cmds, left + 402, y - 12, "Taxable", font="F2", size=8.0)
        _draw_right(cmds, left + 448, y - 12, "GST%", font="F2", size=8.0)
        _draw_right(cmds, right - 6, y - 12, "Total", font="F2", size=8.0)
        y -= 18

        for item in chunk:
            y -= 17
            _draw_text(cmds, left + 6, y + 4, _trunc(item.description, 32), size=8.0)
            _draw_text(cmds, left + 186, y + 4, _trunc(item.hsn_code or "-", 10), size=8.0)
            _draw_right(cmds, left + 278, y + 4, f"{item.quantity} {item.unit}", size=7.8)
            _draw_right(cmds, left + 335, y + 4, f"{item.unit_price:.2f}", size=8.0)
            _draw_right(cmds, left + 402, y + 4, f"{item.taxable_amount:.2f}", size=8.0)
            _draw_right(cmds, left + 448, y + 4, f"{item.tax_rate_percent:.1f}%", size=8.0)
            _draw_right(cmds, right - 6, y + 4, f"{item.line_total:.2f}", size=8.0)
            _draw_line(cmds, left, y, right, y, lw=0.3)

        # Totals section on the last page
        if page_idx == len(chunks) - 1:
            y -= 16
            summary_x = left + 320
            rows = [
                ("Taxable Subtotal", f"Rs. {data.subtotal:.2f}", False),
                ("CGST", f"Rs. {data.cgst_amount:.2f}", False),
                ("SGST", f"Rs. {data.sgst_amount:.2f}", False),
                ("IGST", f"Rs. {data.igst_amount:.2f}", False),
                ("Total Tax", f"Rs. {data.total_tax:.2f}", False),
                ("Grand Total", f"Rs. {data.total_amount:.2f}", True),
                ("Amount Paid", f"Rs. {data.amount_paid:.2f}", False),
                ("Balance Due", f"Rs. {data.balance_due:.2f}", True),
            ]
            for label, val, bold in rows:
                if bold:
                    _draw_rect(
                        cmds, summary_x - 6, y - 4, right - summary_x + 6, 15, fill_gray=0.94
                    )
                font = "F2" if bold else "F1"
                _draw_text(cmds, summary_x, y, label, font=font, size=8.5)
                _draw_right(cmds, right - 6, y, val, font=font, size=8.5)
                y -= 16

            if data.notes:
                _draw_text(cmds, left + 4, y + 70, "Notes:", font="F2", size=8.0)
                _draw_text(cmds, left + 4, y + 57, _trunc(data.notes, 56), size=8.0)

            _draw_line(cmds, left, 86, right, 86, lw=0.5)
            _draw_text(
                cmds,
                left,
                70,
                "This is a computer-generated GST tax invoice.",
                size=7.8,
            )
            _draw_right(cmds, right, 70, f"For {data.company_name}", font="F2", size=8.0)

        streams.append("\n".join(cmds).encode("latin-1", errors="replace"))

    return streams


def build_invoice_pdf(data: InvoicePdfData) -> bytes:
    """Assemble a valid multi-page PDF 1.4 document with exact xref offsets."""
    streams = _build_page_streams(data)

    # Object layout:
    # 1: Catalog, 2: Pages, 3: Helvetica (F1), 4: Helvetica-Bold (F2)
    # Per page i: (5 + 2*i) = Page, (6 + 2*i) = Content stream
    objects: list[bytes] = []
    page_obj_nums = [5 + 2 * i for i in range(len(streams))]
    kids = " ".join(f"{n} 0 R" for n in page_obj_nums)

    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(
        f"<< /Type /Pages /Kids [ {kids} ] /Count {len(streams)} >>".encode("ascii")
    )
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")

    for i, stream in enumerate(streams):
        content_num = 6 + 2 * i
        page_dict = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> "
            f"/Contents {content_num} 0 R >>"
        ).encode("ascii")
        stream_obj = (
            f"<< /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"\nendstream"
        )
        objects.append(page_dict)
        objects.append(stream_obj)

    buf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: list[int] = [0]
    for idx, obj in enumerate(objects, start=1):
        offsets.append(len(buf))
        buf.extend(f"{idx} 0 obj\n".encode("ascii"))
        buf.extend(obj)
        buf.extend(b"\nendobj\n")

    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))

    buf.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(buf)
