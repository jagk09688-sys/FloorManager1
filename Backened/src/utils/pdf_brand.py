"""
src/utils/pdf_brand.py

Shared look for the Quote and Tax Invoice PDFs (generate_quote.py,
generate_invoice.py): company details, logo, colours, header, footer with
page numbers, and small drawing helpers.

Install: pip install reportlab
"""

import os
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas as rl_canvas

HERE = os.path.dirname(os.path.abspath(__file__))
LOGO = os.path.join(HERE, "logo.png")

W, H = A4
LM, RM = 16 * mm, W - 16 * mm          # left / right margins
CW = RM - LM                            # content width
TOP = H - 14 * mm
BOTTOM = 20 * mm                        # keep clear for the footer (line at 16mm)

ORANGE = colors.HexColor("#E8771E")
DARK   = colors.HexColor("#1f2430")
TEXT   = colors.HexColor("#2d3340")
MUTED  = colors.HexColor("#6b7280")
LINE   = colors.HexColor("#d9dce3")
SOFT   = colors.HexColor("#f6f4f1")
GREEN  = colors.HexColor("#15803d")

FONT, BOLD, ITAL = "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"

COMPANY = {
    "legal":   "Flooring Junction Pty Ltd",
    "trading": "T/A Carpet World Hallam",
    "street":  "3/2-10 Hallam South Road",
    "town":    "HALLAM VIC 3803",
    "phone":   "03 9796 3255",
    "email":   "info@carpetworldhallam.com.au",
    "abn":     "90 661 948 456",
    "bank_name": "Flooring Junction Pty Ltd",
    "bsb":     "063 237",
    "account": "1048 7235",
}


# ── Small helpers ──────────────────────────────────────────────────────────────

def num(v, default=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def money(v):
    v = round(num(v), 2)
    return f"-${abs(v):,.2f}" if v < 0 else f"${v:,.2f}"


def wrap(text, font, size, width):
    """Split text on newlines, then wrap each line to the width."""
    out = []
    for para in str(text or "").replace("\r", "").split("\n"):
        if not para.strip():
            out.append("")
            continue
        out.extend(simpleSplit(para, font, size, width))
    return out


def is_heading(line):
    """'TO SUPPLY AND INSTALL :' style lines in free text are shown bold."""
    s = line.strip()
    return 2 < len(s) <= 60 and s.endswith(":") and s.upper() == s


# ── Canvas with "Page x of y" footer ──────────────────────────────────────────

class BrandCanvas(rl_canvas.Canvas):
    """Draws the footer on every page once the page count is known."""

    def __init__(self, *args, doc_ref="", **kwargs):
        super().__init__(*args, **kwargs)
        self.doc_ref = doc_ref
        self._pages = []

    def showPage(self):
        self._pages.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._pages)
        for state in self._pages:
            self.__dict__.update(state)
            self._footer(total)
            super().showPage()
        super().save()

    def _footer(self, total):
        y = 12 * mm
        self.setStrokeColor(LINE)
        self.setLineWidth(0.5)
        self.line(LM, y + 4 * mm, RM, y + 4 * mm)
        self.setFont(FONT, 7)
        self.setFillColor(MUTED)
        self.drawString(LM, y, f"{COMPANY['legal']} {COMPANY['trading']}  ·  ABN {COMPANY['abn']}")
        self.drawRightString(RM, y, f"{self.doc_ref}  ·  Page {self._pageNumber} of {total}")


# ── Page flow ─────────────────────────────────────────────────────────────────

class Flow:
    """Tracks the cursor and starts new pages when content runs out."""

    def __init__(self, c, title, number):
        self.c = c
        self.title = title
        self.number = number
        self.y = TOP

    def new_page(self):
        self.c.showPage()
        self.y = TOP
        c = self.c
        c.setFont(BOLD, 10)
        c.setFillColor(DARK)
        c.drawString(LM, self.y - 4 * mm, f"{self.title.title()} {self.number}")
        c.setFont(FONT, 8)
        c.setFillColor(MUTED)
        c.drawRightString(RM, self.y - 4 * mm, "continued")
        c.setStrokeColor(ORANGE)
        c.setLineWidth(1)
        c.line(LM, self.y - 7 * mm, RM, self.y - 7 * mm)
        self.y -= 14 * mm

    def ensure(self, needed):
        if self.y - needed < BOTTOM:
            self.new_page()

    # Header: logo + company (top), then title + meta (left/right)
    def header(self, meta_rows):
        c = self.c
        top = self.y
        logo_h = 18 * mm
        if os.path.exists(LOGO):
            c.drawImage(LOGO, LM, top - logo_h, width=34 * mm, height=logo_h,
                        preserveAspectRatio=True, anchor="w", mask="auto")
        else:
            c.setFont(BOLD, 18)
            c.setFillColor(ORANGE)
            c.drawString(LM, top - 12 * mm, "Flooring Junction")

        y = top - 2 * mm
        c.setFont(BOLD, 9.5)
        c.setFillColor(DARK)
        c.drawRightString(RM, y, COMPANY["legal"])
        c.setFont(FONT, 8)
        c.setFillColor(TEXT)
        for line in [COMPANY["trading"], COMPANY["street"], COMPANY["town"],
                     f"P {COMPANY['phone']}", COMPANY["email"], f"ABN {COMPANY['abn']}"]:
            y -= 3.5 * mm
            c.drawRightString(RM, y, line)

        self.y = min(y, top - logo_h) - 4 * mm
        c.setStrokeColor(ORANGE)
        c.setLineWidth(1.5)
        c.line(LM, self.y, RM, self.y)
        self.y -= 10 * mm

        # Title (left)
        c.setFont(BOLD, 22)
        c.setFillColor(DARK)
        c.drawString(LM, self.y, self.title)

        # Meta grid (right): label  value
        my = self.y + 2 * mm
        for label, value in meta_rows:
            if not value:
                continue
            c.setFont(FONT, 8)
            c.setFillColor(MUTED)
            c.drawRightString(RM - 38 * mm, my, label)
            c.setFont(BOLD, 9)
            c.setFillColor(DARK)
            c.drawRightString(RM, my, str(value))
            my -= 4.6 * mm
        self.y = min(self.y - 6 * mm, my) - 3 * mm

    # Two side-by-side address blocks
    def parties(self, left_label, left_lines, right_label, right_lines):
        c = self.c
        col_w = CW / 2 - 6 * mm
        x_right = LM + CW / 2 + 6 * mm
        top = self.y

        def block(x, label, lines):
            y = top
            if not lines:
                return y
            c.setFont(BOLD, 7.5)
            c.setFillColor(ORANGE)
            c.drawString(x, y, label.upper())
            y -= 5.5 * mm
            for i, ln in enumerate(lines):
                font, size = (BOLD, 10.5) if i == 0 else (FONT, 9)
                for part in simpleSplit(str(ln), font, size, col_w):
                    c.setFont(font, size)
                    c.setFillColor(DARK if i == 0 else TEXT)
                    c.drawString(x, y, part)
                    y -= 4.3 * mm
            return y

        y1 = block(LM, left_label, [l for l in left_lines if l])
        y2 = block(x_right, right_label, [l for l in right_lines if l])
        self.y = min(y1, y2) - 3 * mm

    def section(self, label):
        self.ensure(14 * mm)
        c = self.c
        c.setFont(BOLD, 8)
        c.setFillColor(ORANGE)
        c.drawString(LM, self.y, label.upper())
        c.setStrokeColor(LINE)
        c.setLineWidth(0.5)
        c.line(LM, self.y - 2 * mm, RM, self.y - 2 * mm)
        self.y -= 6 * mm

    def paragraphs(self, blocks, size=8.8, indent=0):
        """blocks: list of (heading, body). Free-text headings are bolded too."""
        c = self.c
        lead = size * 1.4
        width = CW - indent
        first = True
        for heading, body in blocks:
            if not heading and not str(body or "").strip():
                continue
            if not first:
                self.y -= lead * 0.6
            first = False
            if heading:
                self.ensure(lead * 2)
                c.setFont(BOLD, size)
                c.setFillColor(DARK)
                c.drawString(LM + indent, self.y, heading)
                self.y -= lead
            for ln in wrap(body, FONT, size, width):
                self.ensure(lead)
                bold = is_heading(ln)
                c.setFont(BOLD if bold else FONT, size)
                c.setFillColor(DARK if bold else TEXT)
                if ln:
                    c.drawString(LM + indent, self.y, ln)
                self.y -= lead if ln else lead * 0.6
        self.y -= 2 * mm

    def totals(self, rows, width=82 * mm):
        """rows: (label, value, style) — style in {"", "bold", "muted", "grand", "due", "paid"}."""
        c = self.c
        row_h = 6 * mm
        self.ensure(row_h * len(rows) + 6 * mm)
        x0 = RM - width
        for label, value, style in rows:
            if style in ("grand", "due", "paid"):
                c.setFillColor({"grand": DARK, "due": ORANGE, "paid": GREEN}[style])
                c.rect(x0, self.y - row_h + 1.6 * mm, width, row_h, fill=1, stroke=0)
                fg, font, size = colors.white, BOLD, 10.5
            else:
                fg = MUTED if style == "muted" else DARK
                font, size = (BOLD if style == "bold" else FONT), 9.5
            ty = self.y - row_h + 3.6 * mm
            c.setFillColor(fg)
            c.setFont(font, size)
            c.drawString(x0 + 3 * mm, ty, label)
            c.drawRightString(RM - 3 * mm, ty, value)
            if style not in ("grand", "due", "paid"):
                c.setStrokeColor(LINE)
                c.setLineWidth(0.4)
                c.line(x0, self.y - row_h + 1.6 * mm, RM, self.y - row_h + 1.6 * mm)
            self.y -= row_h
        self.y -= 4 * mm

    def boxed(self, label, lines, size=8.5, fill=SOFT):
        """A shaded box with a heading and (text, bold) lines; kept on one page."""
        c = self.c
        lead = size * 1.4
        pad = 3.5 * mm
        wrapped = []
        for text, bold in lines:
            for part in (wrap(text, BOLD if bold else FONT, size, CW - 2 * pad) or [""]):
                wrapped.append((part, bold))
        box_h = pad * 2 + 5 * mm + sum(lead if t else lead * 0.6 for t, _ in wrapped)
        self.ensure(box_h + 4 * mm)
        c.setFillColor(fill)
        c.setStrokeColor(LINE)
        c.setLineWidth(0.5)
        c.roundRect(LM, self.y - box_h, CW, box_h, 2 * mm, fill=1, stroke=1)
        ty = self.y - pad - 2.5 * mm
        c.setFont(BOLD, 8)
        c.setFillColor(ORANGE)
        c.drawString(LM + pad, ty, label.upper())
        ty -= 5 * mm + 1 * mm
        for text, bold in wrapped:
            c.setFont(BOLD if bold else FONT, size)
            c.setFillColor(DARK if bold else TEXT)
            if text:
                c.drawString(LM + pad, ty, text)
            ty -= lead if text else lead * 0.6
        self.y -= box_h + 5 * mm
