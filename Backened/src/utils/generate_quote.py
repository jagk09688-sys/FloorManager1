"""
src/utils/generate_quote.py

Called by documentRoutes.js via python-shell.
Receives one JSON argument: the quote data dict (see buildQuotePayload in
src/utils/documents.js). Writes a PDF to data['output_path'] and prints
"OK:<path>".

Two layouts:
  quote_mode == "simple"   → scope text + terms + Net/GST/Total
                             (total typed in by staff, GST worked back from it)
  quote_mode == "detailed" → scope + carpet options (one price per option)
                             + terms + totals from the Cost & Sell lines

Unit prices and quantities are never printed: the customer sees one price
per carpet option and the quote totals.

Install:  pip install reportlab
"""

import sys
import json
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import simpleSplit

from pdf_brand import (BrandCanvas, Flow, LM, RM, CW, DARK, TEXT, MUTED, LINE, SOFT, ORANGE,
                       FONT, BOLD, ITAL, money, num)


def scope_blocks(data):
    q = data.get("quote", {}) or {}
    blocks = []
    carpet = str(q.get("supplyInstall") or "").strip()
    underlay = str(q.get("underlay") or "").strip()
    supply = "\n".join(s for s in [
        f"Carpet: {carpet}" if carpet else "",
        f"Underlay: {underlay}" if underlay else "",
    ] if s)
    if supply:
        blocks.append(("TO SUPPLY AND INSTALL:", supply))
    if str(q.get("rooms") or "").strip():
        blocks.append(("AREA:", q["rooms"]))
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


def priced_options(data):
    """Carpet options with a price; each option's price = qty × unit sell."""
    out = []
    for o in (data.get("quote", {}) or {}).get("carpetOptions") or []:
        price = num(o.get("qty"), 1) * num(o.get("unitSell"))
        if price > 0:
            out.append((str(o.get("label") or "").strip(), str(o.get("description") or "").strip(), price))
    return out[:4]


def draw_options(f, data):
    opts = priced_options(data)
    if not opts:
        return
    c = f.c
    f.section("Carpet options")
    desc_w = CW - 70 * mm
    for label, desc, price in opts:
        lines = simpleSplit(desc or "-", FONT, 9.5, desc_w) or ["-"]
        row_h = max(8.5 * mm, (len(lines) * 4.6 + 4) * mm)
        f.ensure(row_h + 2 * mm)
        c.setFillColor(SOFT)
        c.setStrokeColor(LINE)
        c.setLineWidth(0.5)
        c.roundRect(LM, f.y - row_h, CW, row_h, 1.5 * mm, fill=1, stroke=1)
        ty = f.y - 5.6 * mm
        c.setFont(BOLD, 9.5)
        c.setFillColor(DARK)
        c.drawString(LM + 4 * mm, ty, label or "Option")
        c.setFont(FONT, 9.5)
        c.setFillColor(TEXT)
        for ln in lines:
            c.drawString(LM + 32 * mm, ty, ln)
            ty -= 4.6 * mm
        c.setFont(BOLD, 11)
        c.setFillColor(DARK)
        c.drawRightString(RM - 4 * mm, f.y - 5.8 * mm, money(price))
        f.y -= row_h + 2.5 * mm
    c.setFont(ITAL, 8)
    c.setFillColor(MUTED)
    c.drawString(LM, f.y - 1 * mm, "Options are shown for comparison. The quote total below is for the scope of work described above.")
    f.y -= 7 * mm


def totals(data):
    rate = num(data.get("gst_rate"), 0.10)
    if data.get("quote_mode") == "simple":
        total = round(num((data.get("quote", {}) or {}).get("simpleTotal")), 2)
        net = round(total / (1 + rate), 2)
        return net, round(total - net, 2), total, rate
    net = round(sum(num(li.get("qty")) * num(li.get("unit_sell")) for li in data.get("line_items", [])), 2)
    gst = round(net * rate, 2)
    return net, gst, round(net + gst, 2), rate


def draw_prepared_by(f, data, top):
    """'Prepared by' on the left, level with the totals box."""
    q = data.get("quote", {}) or {}
    name = q.get("preparedBy") or data.get("rep_name") or ""
    if not name:
        return
    c = f.c
    c.setFont(FONT, 8)
    c.setFillColor(MUTED)
    c.drawString(LM, top - 4 * mm, "Prepared by")
    c.setFont(BOLD, 10.5)
    c.setFillColor(DARK)
    c.drawString(LM, top - 9.5 * mm, name)
    c.setFont(FONT, 9)
    c.setFillColor(TEXT)
    c.drawString(LM, top - 14 * mm, "Carpet World Hallam")


def draw_acceptance(f):
    c = f.c
    box_h = 18 * mm
    f.ensure(box_h)
    top = f.y
    c.setFillColor(SOFT)
    c.setStrokeColor(LINE)
    c.setLineWidth(0.5)
    c.roundRect(LM, top - box_h, CW, box_h, 2 * mm, fill=1, stroke=1)
    c.setFont(BOLD, 8)
    c.setFillColor(ORANGE)
    c.drawString(LM + 3.5 * mm, top - 5.5 * mm, "ACCEPTANCE")
    c.setFont(FONT, 8)
    c.setFillColor(TEXT)
    c.drawString(LM + 30 * mm, top - 5.5 * mm, "I accept this quotation, its scope of work and payment terms.")
    ly = top - 13.5 * mm
    col_w = (CW - 7 * mm) / 3
    for i, label in enumerate(("Name", "Signature", "Date")):
        x = LM + 3.5 * mm + i * col_w
        c.setFont(FONT, 8)
        c.setFillColor(MUTED)
        c.drawString(x, ly, label)
        c.setStrokeColor(MUTED)
        c.setLineWidth(0.4)
        c.line(x + 15 * mm, ly - 0.8 * mm, x + col_w - 5 * mm, ly - 0.8 * mm)
    f.y = top - box_h - 4 * mm


def draw_quote(c, data):
    simple = data.get("quote_mode") == "simple"
    number = str(data.get("quote_number", ""))
    f = Flow(c, "QUOTATION", number)
    q = data.get("quote", {}) or {}

    f.header([
        ("Quote No.", number),
        ("Date", data.get("quote_date", "")),
        ("Prepared by", q.get("preparedBy") or data.get("rep_name") or ""),
    ])

    customer = [data.get("customer_name", "")] + list(data.get("customer_lines") or []) + [
        data.get("customer_phone", ""), data.get("customer_email", "")]
    site = list(data.get("site_lines") or [])
    f.parties("Quote for", customer, "Installation site", site)

    blocks = scope_blocks(data)
    if blocks:
        f.section("Scope of work")
        f.paragraphs(blocks)

    if not simple:
        draw_options(f, data)

    net, gst, total, rate = totals(data)
    f.ensure(28 * mm)
    draw_prepared_by(f, data, f.y)
    f.totals([
        ("Subtotal (ex GST)", money(net), ""),
        (f"GST {rate * 100:g}%", money(gst), ""),
        ("Total (inc GST)", money(total), "grand"),
    ])

    terms = q.get("paymentTerms") or data.get("default_terms", "")
    if terms:
        f.boxed("Payment terms" if simple else "Payment terms  ·  C.O.D.", [(terms, False)])

    draw_acceptance(f)
    c.showPage()
    c.save()


if __name__ == "__main__":
    job_data = json.loads(sys.argv[1])
    out_path = job_data.get("output_path", "quote_output.pdf")
    ref = f"Quote {job_data.get('quote_number', '')}"
    cv = BrandCanvas(out_path, pagesize=A4, doc_ref=ref)
    cv.setTitle(ref)
    cv.setAuthor("Flooring Junction Pty Ltd")
    draw_quote(cv, job_data)
    print(f"OK:{out_path}")
