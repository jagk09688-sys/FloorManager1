"""
backend/src/utils/generate_quote.py

Called by documentRoutes.js via python-shell.
Receives one JSON argument: the quote data dict (see buildQuotePayload).
Writes a PDF to data['output_path'] and prints "OK:<path>".

Two layouts:
  quote_mode == "simple"   → free-text scope box + terms + Net/GST/Total
                             (total typed in by staff, GST worked back from it)
  quote_mode == "detailed" → scope box + carpet options table + terms + totals
                             (totals from the Cost & Sell line items)

Install:  pip install reportlab
"""

import os
import sys
import json
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas as rl_canvas

LOGO = os.path.join(os.path.dirname(__file__), "logo.png")

W, H = A4
LM, RM = 15 * mm, W - 15 * mm          # left / right margins
BOX_W = RM - LM

DARK  = colors.HexColor("#1a1d2e")
GREY  = colors.HexColor("#555b66")
LINE  = colors.HexColor("#9ca3af")
LGREY = colors.HexColor("#f5f6f8")

COMPANY = [
    "Flooring Junction Pty Ltd",
    "T/A Carpet World Hallam",
    "3/2-10 Hallam South Road",
    "HALLAM VIC 3803",
    "P 03 9796 3255",
    "info@carpetworldhallam.com.au",
    "ABN 90 661 948 456",
]

FONT, BOLD, ITAL = "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"


def money(v):
    return f"${v:,.2f}"


def num(v, default=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def wrap(text, font, size, width):
    """Split text on newlines, then wrap each line to the width."""
    out = []
    for para in str(text or "").replace("\r", "").split("\n"):
        if not para.strip():
            out.append("")
            continue
        out.extend(simpleSplit(para, font, size, width))
    return out


class Doc:
    def __init__(self, c):
        self.c = c
        self.y = H - 14 * mm

    def ensure(self, needed):
        """Start a new page if fewer than `needed` points remain."""
        if self.y - needed < 10 * mm:
            self.c.showPage()
            self.y = H - 20 * mm

    def text_box(self, blocks, size=8.5, pad=4 * mm, fill=None, bold_headings=True):
        """Draw a bordered box of (heading?, text) blocks; splits across pages."""
        lead = size * 1.45
        lines = []
        for heading, body in blocks:
            if lines:
                lines.append(("", False))
            if heading:
                lines.append((heading, bold_headings))
            if str(body or "").strip():
                for ln in wrap(body, FONT, size, BOX_W - 2 * pad):
                    lines.append((ln, False))
        if not lines:
            return
        while lines:
            avail = self.y - 20 * mm - 2 * pad
            n = max(1, min(len(lines), int(avail // lead)))
            chunk, lines = lines[:n], lines[n:]
            box_h = len(chunk) * lead + 2 * pad
            c = self.c
            c.setLineWidth(0.6)
            c.setStrokeColor(LINE)
            if fill:
                c.setFillColor(fill)
                c.rect(LM, self.y - box_h, BOX_W, box_h, fill=1, stroke=1)
            else:
                c.rect(LM, self.y - box_h, BOX_W, box_h, fill=0, stroke=1)
            ty = self.y - pad - size
            for txt, bold in chunk:
                c.setFont(BOLD if bold else FONT, size)
                c.setFillColor(DARK)
                if txt:
                    c.drawString(LM + pad, ty, txt)
                ty -= lead
            self.y -= box_h
            if lines:
                c.showPage()
                self.y = H - 20 * mm
        self.y -= 4 * mm


def draw_header(d, data):
    c = d.c
    top = d.y
    # Logo (left) — falls back to the trading name in text
    if os.path.exists(LOGO):
        c.drawImage(LOGO, LM, top - 18 * mm, width=60 * mm, height=18 * mm,
                    preserveAspectRatio=True, anchor="w", mask="auto")
    else:
        c.setFont(BOLD, 20)
        c.setFillColor(DARK)
        c.drawString(LM, top - 12 * mm, "CARPETWORLD")

    # Company block (right)
    y = top
    for i, line in enumerate(COMPANY):
        c.setFont(BOLD if line.startswith("P ") else FONT, 7)
        c.setFillColor(DARK)
        c.drawRightString(RM, y, line)
        y -= 3.2 * mm

    d.y = min(y, top - 20 * mm) - 3 * mm
    c.setStrokeColor(colors.HexColor("#e5e7eb"))
    c.setLineWidth(0.5)
    c.line(0, d.y, W, d.y)
    d.y -= 9 * mm

    # Title / number / date (right) and customer (left)
    y0 = d.y
    c.setFont(BOLD, 20)
    c.setFillColor(DARK)
    c.drawRightString(RM, y0, "Quote")
    c.setFont(BOLD, 13)
    c.drawRightString(RM, y0 - 7 * mm, str(data.get("quote_number", "")))
    c.setFont(FONT, 9.5)
    c.drawRightString(RM, y0 - 12.5 * mm, str(data.get("quote_date", "")))

    c.setFont(FONT, 10)
    cy = y0 - 6 * mm
    c.drawString(LM + 4 * mm, cy, str(data.get("customer_name", "")))
    cy -= 8 * mm
    loc = "   ".join(s for s in [data.get("customer_state", ""), data.get("customer_country", "")] if s)
    if loc:
        c.drawString(LM + 6 * mm, cy, loc)
        cy -= 8 * mm
    if data.get("customer_email"):
        c.drawString(LM + 4 * mm, cy, str(data["customer_email"]))
        cy -= 6 * mm
    if data.get("customer_phone"):
        c.drawString(LM + 4 * mm, cy, str(data["customer_phone"]))
        cy -= 6 * mm

    # Site address (right, under the date)
    # e.g. "8-16 Villas Rd Dandenong South" / "VIC  Australia"
    sy = y0 - 25 * mm
    line1 = " ".join(s for s in [str(data.get("site_address", "")).strip(), str(data.get("site_suburb", "")).strip()] if s)
    line2 = "  ".join(s for s in [str(data.get("site_state", "")).strip(), str(data.get("site_country", "")).strip()] if s)
    if line1:
        c.setFont(FONT, 9.5)
        for ln in simpleSplit(line1, FONT, 9.5, BOX_W / 2):
            c.drawRightString(RM, sy, ln)
            sy -= 5 * mm
        if line2:
            c.drawRightString(RM, sy, line2)
            sy -= 5 * mm

    d.y = min(cy, sy) - 8 * mm


def scope_blocks(data):
    q = data.get("quote", {}) or {}
    blocks = []
    if q.get("supplyInstall"):
        blocks.append(("TO SUPPLY AND INSTALL :", q["supplyInstall"]))
    if q.get("rooms"):
        blocks.append(("TO:", q["rooms"]))
    if data.get("quote_mode") == "simple":
        if q.get("simpleExclusions"):
            blocks.append(("THIS QUOTATION DOES NOT INCLUDE:", q["simpleExclusions"]))
        if q.get("simpleNotes"):
            blocks.append(("", q["simpleNotes"]))
    else:
        if q.get("inclusions"):
            blocks.append(("THIS QUOTATION INCLUDES:", q["inclusions"]))
        if q.get("exclusions"):
            blocks.append(("THIS QUOTATION DOES NOT INCLUDE:", q["exclusions"]))
    return blocks


def draw_options(d, data):
    opts = (data.get("quote", {}) or {}).get("carpetOptions") or []
    if not opts:
        return
    c = d.c
    row_h = 6.5 * mm
    d.y -= 2 * mm
    d.ensure(row_h * (len(opts) + 2))
    c.setFont(BOLD, 10)
    c.setFillColor(DARK)
    c.drawString(LM, d.y, "Carpet options")
    d.y -= 4 * mm
    c.setFillColor(LGREY)
    c.setStrokeColor(LINE)
    c.setLineWidth(0.5)
    c.rect(LM, d.y - row_h, BOX_W, row_h, fill=1, stroke=1)
    c.setFont(BOLD, 8)
    c.setFillColor(GREY)
    ty = d.y - 4.5 * mm
    c.drawString(LM + 3 * mm, ty, "Description")
    c.drawRightString(RM - 55 * mm, ty, "Qty")
    c.drawRightString(RM - 25 * mm, ty, "Unit Price")
    c.drawRightString(RM - 3 * mm, ty, "Total")
    d.y -= row_h
    for o in opts[:4]:
        qty, unit = num(o.get("qty"), 1), num(o.get("unitSell"))
        c.setStrokeColor(LINE)
        c.rect(LM, d.y - row_h, BOX_W, row_h, fill=0, stroke=1)
        c.setFont(FONT, 8.5)
        c.setFillColor(DARK)
        ty = d.y - 4.5 * mm
        desc = f"{o.get('label', '')}: {o.get('description', '')}".strip(": ")
        desc = simpleSplit(desc, FONT, 8.5, BOX_W - 90 * mm)[0] if desc else ""
        c.drawString(LM + 3 * mm, ty, desc)
        c.drawRightString(RM - 55 * mm, ty, f"{qty:g}")
        c.drawRightString(RM - 25 * mm, ty, money(unit) if unit > 0 else "Price on request")
        c.drawRightString(RM - 3 * mm, ty, money(qty * unit) if unit > 0 else "-")
        d.y -= row_h
    d.y -= 6 * mm


def totals(data):
    rate = num(data.get("gst_rate"), 0.10)
    if data.get("quote_mode") == "simple":
        total = round(num((data.get("quote", {}) or {}).get("simpleTotal")), 2)
        net = round(total / (1 + rate), 2)
        return net, round(total - net, 2), total, rate
    net = sum(num(li.get("qty")) * num(li.get("unit_sell")) for li in data.get("line_items", []))
    gst = net * rate
    return net, gst, net + gst, rate


def draw_totals(d, data):
    c = d.c
    net, gst, total, rate = totals(data)
    box_h = 22 * mm
    d.ensure(box_h + 10 * mm)  # keep totals + sign-off together
    split = LM + BOX_W * 0.62
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.rect(LM, d.y - box_h, BOX_W, box_h, fill=0, stroke=1)
    c.line(split, d.y, split, d.y - box_h)
    rows = [("Net", money(net), False), (f"GST  {rate * 100:g}%", money(gst), False), ("Total", money(total), True)]
    ry = d.y - 7 * mm
    for label, val, big in rows:
        c.setFont(BOLD if big else FONT, 10.5 if big else 10)
        c.setFillColor(DARK)
        c.drawRightString(RM - 33 * mm, ry, label)
        c.drawString(RM - 31 * mm, ry, val)
        ry -= 6 * mm
    d.y -= box_h + 7 * mm


def draw_signoff(d, data):
    q = data.get("quote", {}) or {}
    name = q.get("preparedBy") or data.get("rep_name") or ""
    if not name:
        return
    c = d.c
    d.ensure(9 * mm)
    c.setFont(ITAL, 9.5)
    c.setFillColor(DARK)
    c.drawCentredString(W / 2, d.y, name)
    c.drawCentredString(W / 2, d.y - 5 * mm, "Carpet World Hallam")


def draw_quote(c, data):
    d = Doc(c)
    draw_header(d, data)
    simple = data.get("quote_mode") == "simple"
    d.text_box(scope_blocks(data), size=8.5, bold_headings=not simple)  # simple: plain, like the Carpet World quote
    if not simple:
        draw_options(d, data)
    terms = (data.get("quote", {}) or {}).get("paymentTerms") or data.get("default_terms", "")
    blocks = ([("C.O.D.", "")] if not simple else []) + ([("", terms)] if terms else [])
    if blocks:
        d.text_box(blocks, size=8.5, pad=5 * mm)
    draw_totals(d, data)
    draw_signoff(d, data)
    c.save()


if __name__ == "__main__":
    job_data = json.loads(sys.argv[1])
    out_path = job_data.get("output_path", "/tmp/quote_output.pdf")
    cv = rl_canvas.Canvas(out_path, pagesize=A4)
    cv.setTitle(f"Quote {job_data.get('quote_number', '')}")
    draw_quote(cv, job_data)
    print(f"OK:{out_path}")
