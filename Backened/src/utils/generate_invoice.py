"""
src/utils/generate_invoice.py

Generates the Tax Invoice PDF for Flooring Junction (T/A Carpet World Hallam).
Called by invoicePdRoute.js and documentRoutes.js via python-shell.

Receives one JSON argument: the invoice data dict (see buildInvoicePayload in
src/utils/documents.js). Writes a PDF to data['output_path'] and prints
"OK:<path>" on success.

Meets the ATO tax invoice rules: the words "Tax Invoice", seller name and
ABN, issue date, buyer, a description of the work, the GST amount and the
total including GST. Unit prices from Cost & Sell are never printed.

Install: pip install reportlab
"""

import sys
import json
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm

from pdf_brand import (BrandCanvas, Flow, LM, RM, CW, DARK, TEXT, MUTED, LINE, GREEN,
                       FONT, BOLD, COMPANY, BOTTOM, money, num)

METHODS = {
    "cash": "Cash", "cheque": "Cheque", "credit_card": "Credit Card",
    "eftpos": "EFTPOS", "eft": "Bank Transfer", "bank_transfer": "Bank Transfer",
}


def draw_payments(f, payments):
    if not payments:
        return
    c = f.c
    f.section("Payments received")
    row_h = 6 * mm
    cols = [(LM, "Date", "l"), (LM + 35 * mm, "Method", "l"), (LM + 75 * mm, "Reference", "l"), (RM, "Amount", "r")]
    f.ensure(row_h * (len(payments) + 1))
    c.setFont(BOLD, 8)
    c.setFillColor(MUTED)
    for x, label, al in cols:
        (c.drawRightString if al == "r" else c.drawString)(x, f.y, label)
    f.y -= row_h
    for p in payments:
        f.ensure(row_h)
        method = METHODS.get(str(p.get("method", "")).lower(), p.get("method", ""))
        vals = [p.get("paid_on", ""), method, p.get("reference", "") or "", money(p.get("amount"))]
        c.setFont(FONT, 9)
        for (x, _, al), v in zip(cols, vals):
            c.setFillColor(GREEN if al == "r" else TEXT)
            (c.drawRightString if al == "r" else c.drawString)(x, f.y, str(v)[:40])
        c.setStrokeColor(LINE)
        c.setLineWidth(0.4)
        c.line(LM, f.y - 2.2 * mm, RM, f.y - 2.2 * mm)
        f.y -= row_h
    f.y -= 4 * mm


def draw_invoice(c, inv):
    rate              = num(inv.get("gst_rate"), 0.10)
    gross_amount      = num(inv.get("gross_amount"))       # inc GST
    credit            = num(inv.get("credit"))
    retention_release = num(inv.get("retention_release"))
    tax_amount        = num(inv.get("tax_amount"))
    total_amount      = num(inv.get("total_amount"))
    total_paid        = num(inv.get("total_paid"))
    balance_due       = num(inv.get("balance_due"), total_amount - total_paid)

    number = str(inv.get("invoice_number", ""))
    f = Flow(c, "TAX INVOICE", number)
    f.header([
        ("Invoice No.", number),
        ("Invoice date", inv.get("invoice_date", "")),
        ("Due date", inv.get("due_date", "")),
        ("Terms", inv.get("pay_label", "")),
        ("Job ref", inv.get("job_ref", "")),
    ])

    bill = [inv.get("customer_name", "")] + list(inv.get("billing_lines") or []) + [
        inv.get("contact_phone", ""), inv.get("contact_email", "")]
    if inv.get("customer_abn"):
        bill.append(f"ABN {inv['customer_abn']}")
    f.parties("Bill to", bill, "Site address", list(inv.get("site_lines") or []))

    # Description of the work (scope text from the Tax Invoice tab, or the quote)
    blocks = []
    if str(inv.get("scope", "")).strip():
        blocks.append(("", inv["scope"]))
    if str(inv.get("notes", "")).strip():
        blocks.append(("", inv["notes"]))
    if blocks:
        f.section("Description")
        f.paragraphs(blocks)

    # Totals
    rows = []
    if credit > 0 or retention_release > 0:
        rows.append(("Amount (inc GST)", money(gross_amount), ""))
        if credit > 0:
            rows.append(("Less credit", money(-credit), ""))
        if retention_release > 0:
            rows.append(("Retention release", money(retention_release), ""))
    rows += [
        ("Subtotal (ex GST)", money(total_amount - tax_amount), ""),
        (f"GST {rate * 100:g}%", money(tax_amount), ""),
        ("Total (inc GST)", money(total_amount), "grand"),
    ]
    if total_paid > 0:
        rows.append(("Paid to date", money(-total_paid), ""))
    paid_in_full = balance_due <= 0.005 and total_amount > 0
    rows.append(("PAID IN FULL" if paid_in_full else "Balance due", money(max(0, balance_due)), "paid" if paid_in_full else "due"))
    f.totals(rows)

    draw_payments(f, inv.get("payments") or [])

    # How to pay
    if not paid_in_full:
        f.boxed("How to pay", [
            (f"Bank transfer:  Account name {COMPANY['bank_name']}   ·   BSB {COMPANY['bsb']}   ·   Account {COMPANY['account']}", True),
            (f"Please use {number} as your payment reference. We also accept cash, cheque and credit card.", False),
        ])

    terms = str(inv.get("terms", "")).strip()
    if terms:
        f.section("Terms")
        f.paragraphs([("", terms)], size=8)

    if f.y - 8 * mm >= BOTTOM:   # never start a page just for this line
        c.setFont(BOLD, 10)
        c.setFillColor(DARK)
        c.drawString(LM, f.y - 2 * mm, "Thank you for your business.")

    c.showPage()
    c.save()


if __name__ == "__main__":
    inv_data = json.loads(sys.argv[1])
    out_path = inv_data.get("output_path", "invoice_output.pdf")
    ref = f"Tax Invoice {inv_data.get('invoice_number', '')}"
    cv = BrandCanvas(out_path, pagesize=A4, doc_ref=ref)
    cv.setTitle(ref)
    cv.setAuthor("Flooring Junction Pty Ltd")
    draw_invoice(cv, inv_data)
    print(f"OK:{out_path}")
