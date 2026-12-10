"use client";
import { useState, useEffect, type CSSProperties } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { COMPANY, openPdf } from "@/lib/documents";

const API = process.env.NEXT_PUBLIC_API_URL || "/api";
const fmt = (n: number) => (n ?? 0).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (n: number) => (n < 0 ? `-$${fmt(Math.abs(n))}` : `$${fmt(n)}`);
const fmtDate = (s?: string) => {
  if (!s) return "";
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
};
const joinParts = (parts: (string | undefined | null)[]) => parts.map(p => (p ?? "").trim()).filter(Boolean).join(" ");

const DEFAULT_TERMS = `The balance of this invoice is due and payable by the due date shown.
Please use the invoice number as your payment reference.
We reserve the right to charge interest on overdue amounts.
Any variations or additional work agreed after acceptance of the quote will be invoiced separately.`;

interface Payment { id: number; amount: number; method: string; reference?: string; paidOn: string; }
interface Invoice {
  id: number; invoiceNumber: string; invoiceDate: string; dueDate?: string;
  grossAmount: number; taxAmount: number; totalAmount: number; status: string;
  credit?: number; retentionRelease?: number; notes?: string;
  payments: Payment[];
}
interface Job {
  id: number; title: string; status: string; gstRate?: number; description?: string; jobRef?: string;
  contactName?: string; contactPhone?: string; contactEmail?: string;
  customer?: { name?: string; email?: string; phone?: string; address?: string; city?: string; state?: string; postcode?: string; };
  siteStreet?: string; siteTown?: string; siteState?: string; siteZip?: string;
  billingStreet?: string; billingTown?: string; billingState?: string; billingZip?: string;
}

const METHODS: Record<string, string> = {
  cash: "Cash", cheque: "Cheque", credit_card: "Credit Card", eftpos: "EFTPOS", eft: "Bank Transfer", bank_transfer: "Bank Transfer",
};

// Scope text for the invoice, from what was quoted (same rule as the server).
function scopeFromQuote(job: Job): string {
  try {
    const q = JSON.parse(job.description || "{}");
    const parts: string[] = [];
    const supply = [q?.supplyInstall && `Carpet: ${q.supplyInstall}`, q?.underlay && `Underlay: ${q.underlay}`].filter(Boolean);
    if (supply.length) parts.push(`TO SUPPLY AND INSTALL:\n${supply.join("\n")}`);
    if (q?.rooms) parts.push(`AREA:\n${q.rooms}`);
    if (parts.length) return parts.join("\n\n");
  } catch { /* not JSON */ }
  return job.title || "";
}

// Defined outside the page so typing doesn't remount it and lose focus.
function TextBox({ value, onChange, rows = 4, label }: { value: string; onChange: (v: string) => void; rows?: number; label: string }) {
  return (
    <textarea value={value} onChange={e => onChange(e.target.value)} rows={rows} aria-label={label}
      style={{ width: "100%", padding: "10px 12px", fontSize: 12.5, border: "1px dashed #d1d5db", borderRadius: 6, outline: "none", resize: "vertical", fontFamily: "'DM Sans',sans-serif", lineHeight: 1.6, background: "#fffdf9", color: "#2d3340" }} />
  );
}

const sectionLabel: CSSProperties = { fontSize: 10.5, fontWeight: 700, letterSpacing: 0.8, color: "#E8771E", textTransform: "uppercase", borderBottom: "1px solid #e5e7eb", paddingBottom: 4, margin: "18px 0 8px" };

export default function TaxInvoicePage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const jobId = params?.id as string;

  const [job, setJob] = useState<Job | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [scopeText, setScopeText] = useState("");
  const [termsText, setTermsText] = useState(DEFAULT_TERMS);
  const [payLabel, setPayLabel] = useState("C.O.D.");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [emailModal, setEmailModal] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");

  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok }); setTimeout(() => setToast(null), ok ? 3500 : 10000);   // errors stay long enough to read
  };

  useEffect(() => {
    Promise.all([
      fetch(`${API}/jobs/${jobId}`),
      fetch(`${API}/billing/jobs/${jobId}/invoices`),
    ]).then(async ([jr, br]) => {
      const jd: Job = await jr.json();
      setJob(jd);
      setScopeText(scopeFromQuote(jd));
      if (br.ok) {
        const bd: Invoice[] = await br.json();
        const list = Array.isArray(bd) ? bd : [];
        setInvoices(list);
        if (list.length > 0) {
          const qInv = searchParams?.get("inv");
          const preselect = qInv ? list.find(i => i.id === parseInt(qInv)) : null;
          setSelectedId(preselect ? preselect.id : list[0].id);
        }
      }
    }).catch(() => {}).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const inv = invoices.find(i => i.id === selectedId) ?? null;
  const paid = (inv?.payments ?? []).reduce((s, p) => s + (p.amount ?? 0), 0);
  const balance = Math.max(0, (inv?.totalAmount ?? 0) - paid);
  const paidInFull = !!inv && inv.totalAmount > 0 && balance <= 0.005;
  const gstPct = job?.gstRate ?? 10;

  const cust = job?.customer ?? {};
  const clientName = cust.name || job?.contactName || job?.title || "";
  const billLines = job?.billingStreet
    ? [job.billingStreet, joinParts([job.billingTown, job.billingState, job.billingZip])]
    : cust.address
      ? [cust.address, joinParts([cust.city, cust.state, cust.postcode])]
      : [job?.siteStreet, joinParts([job?.siteTown, job?.siteState, job?.siteZip])];
  const siteLines = [job?.siteStreet, joinParts([job?.siteTown, job?.siteState, job?.siteZip])];
  const clientPhone = job?.contactPhone || cust.phone || "";
  const clientEmail = job?.contactEmail || cust.email || "";

  // Sent with Print and Email so the PDF matches what's on screen
  const docExtras = { scope: scopeText, terms: termsText, payLabel };

  const openEmail = () => {
    if (!inv) return;
    setEmailTo(clientEmail);
    setEmailSubject(`Tax Invoice ${inv.invoiceNumber} — Carpet World Hallam`);
    setEmailBody(`Dear ${clientName || "Customer"},\n\nPlease find attached tax invoice ${inv.invoiceNumber}${paidInFull ? ", paid in full" : ` for $${fmt(balance)}`}.\n\nIf you have any questions, please don't hesitate to contact us.\n\nThank you for your business.\n\nCarpet World Hallam\n${COMPANY.phone}`);
    setEmailModal(true);
  };

  const doEmail = async () => {
    if (!inv || !emailTo) return;
    setSending(true);
    try {
      const res = await fetch(`${API}/jobs/${jobId}/invoice/${inv.id}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: emailTo, subject: emailSubject, body: emailBody, ...docExtras }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Failed to send");
      setEmailModal(false);
      showToast(`Invoice emailed to ${emailTo}`, true);
    } catch (e) {
      showToast((e as Error).message || "Failed to send email", false);
    } finally {
      setSending(false);
    }
  };

  const doPrint = async () => {
    if (!inv) return;
    setPrinting(true);
    try {
      await openPdf(`${API}/jobs/${jobId}/invoice/${inv.id}/pdf`, docExtras);
    } catch (e) {
      showToast((e as Error).message || "Could not create the PDF", false);
    } finally {
      setPrinting(false);
    }
  };

  if (loading) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh", color: "#9ca3af", fontFamily: "'DM Sans',sans-serif" }}>Loading…</div>;
  if (!job) return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh", color: "#dc2626" }}>Job not found</div>;

  const credit = inv?.credit ?? 0;
  const retention = inv?.retentionRelease ?? 0;
  const totalRows: { label: string; value: string; style?: "grand" | "due" | "paid" }[] = inv ? [
    ...(credit > 0 || retention > 0 ? [{ label: "Amount (inc GST)", value: money(inv.grossAmount) }] : []),
    ...(credit > 0 ? [{ label: "Less credit", value: money(-credit) }] : []),
    ...(retention > 0 ? [{ label: "Retention release", value: money(retention) }] : []),
    { label: "Subtotal (ex GST)", value: money(inv.totalAmount - inv.taxAmount) },
    { label: `GST ${gstPct}%`, value: money(inv.taxAmount) },
    { label: "Total (inc GST)", value: money(inv.totalAmount), style: "grand" as const },
    ...(paid > 0 ? [{ label: "Paid to date", value: money(-paid) }] : []),
    paidInFull
      ? { label: "PAID IN FULL", value: money(0), style: "paid" as const }
      : { label: "Balance due", value: money(balance), style: "due" as const },
  ] : [];
  const rowBg = { grand: "#1f2430", due: "#E8771E", paid: "#15803d" };

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", maxWidth: 880, margin: "0 auto", padding: "20px 24px" }}>
      {toast && <div style={{ position: "fixed", bottom: 20, right: 20, zIndex: 9999, maxWidth: 520, lineHeight: 1.45, padding: "10px 18px", borderRadius: 8, fontSize: 13, fontWeight: 600, color: "#fff", background: toast.ok ? "#16a34a" : "#dc2626" }}>{toast.ok ? "✓" : "✕"} {toast.msg}</div>}

      {/* Email Modal */}
      {emailModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setEmailModal(false)}>
          <div style={{ background: "#fff", borderRadius: 12, width: 520, maxWidth: "95vw", boxShadow: "0 20px 50px rgba(0,0,0,0.2)", fontFamily: "'DM Sans',sans-serif" }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 22px", borderBottom: "1px solid #f3f4f6" }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: "#111827" }}>Email Tax Invoice</span>
              <button onClick={() => setEmailModal(false)} style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", color: "#9ca3af" }}>✕</button>
            </div>
            <div style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { label: "To", value: emailTo, set: setEmailTo, type: "email" },
                { label: "Subject", value: emailSubject, set: setEmailSubject, type: "text" },
              ].map(({ label, value, set, type }) => (
                <div key={label}>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 4 }}>{label}</label>
                  <input type={type} value={value} onChange={e => set(e.target.value)}
                    style={{ width: "100%", padding: "8px 11px", fontSize: 13, border: "1px solid #e8eaed", borderRadius: 7, outline: "none", fontFamily: "'DM Sans',sans-serif" }} />
                </div>
              ))}
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 4 }}>Message</label>
                <textarea value={emailBody} onChange={e => setEmailBody(e.target.value)} rows={7}
                  style={{ width: "100%", padding: "8px 11px", fontSize: 13, border: "1px solid #e8eaed", borderRadius: 7, outline: "none", resize: "vertical", fontFamily: "'DM Sans',sans-serif" }} />
              </div>
              <div style={{ fontSize: 11.5, color: "#9ca3af" }}>The tax invoice PDF (exactly as shown) will be attached.</div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "14px 22px", borderTop: "1px solid #f3f4f6" }}>
              <button onClick={() => setEmailModal(false)} style={{ padding: "8px 16px", fontSize: 13, fontWeight: 600, background: "#fff", color: "#374151", border: "1px solid #e8eaed", borderRadius: 7, cursor: "pointer" }}>Cancel</button>
              <button onClick={doEmail} disabled={sending || !emailTo}
                style={{ padding: "8px 20px", fontSize: 13, fontWeight: 600, background: sending || !emailTo ? "#e8eaed" : "#16a34a", color: sending || !emailTo ? "#9ca3af" : "#fff", border: "none", borderRadius: 7, cursor: sending || !emailTo ? "default" : "pointer" }}>
                {sending ? "Sending…" : "Send Email"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top controls */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <label style={{ fontSize: 12, fontWeight: 600, color: "#6b7280" }}>Invoice:</label>
          {invoices.length === 0
            ? <span style={{ fontSize: 13, color: "#9ca3af" }}>No invoices — create one in the Billing tab</span>
            : <select value={selectedId ?? ""} onChange={e => setSelectedId(Number(e.target.value))}
                style={{ fontSize: 13, padding: "7px 12px", border: "1px solid #e8eaed", borderRadius: 7, outline: "none", fontFamily: "'DM Sans',sans-serif" }}>
                {invoices.map(i => <option key={i.id} value={i.id}>{i.invoiceNumber} — {fmtDate(i.invoiceDate)} — ${fmt(i.totalAmount)}</option>)}
              </select>
          }
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={openEmail} disabled={!inv}
            style={{ padding: "8px 16px", fontSize: 13, fontWeight: 600, background: inv ? "#f0fdf4" : "#f9fafb", color: inv ? "#16a34a" : "#9ca3af", border: `1px solid ${inv ? "#86efac" : "#e8eaed"}`, borderRadius: 7, cursor: inv ? "pointer" : "default" }}>
            ✉ Email Invoice
          </button>
          <button onClick={doPrint} disabled={!inv || printing}
            style={{ padding: "8px 20px", fontSize: 13, fontWeight: 600, background: inv ? "#1f2430" : "#e8eaed", color: inv ? "#fff" : "#9ca3af", border: "none", borderRadius: 7, cursor: inv ? "pointer" : "default" }}>
            {printing ? "Preparing…" : "🖨 View / Print PDF"}
          </button>
        </div>
      </div>

      {inv ? (
        <div style={{ background: "#fff", border: "1px solid #d1d5db", padding: "32px 40px", boxShadow: "0 2px 8px rgba(0,0,0,0.08)", color: "#2d3340" }}>

          {/* Company header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", paddingBottom: 14, borderBottom: "2px solid #E8771E" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Flooring Junction" style={{ height: 64, width: "auto" }} />
            <div style={{ textAlign: "right", fontSize: 11, color: "#4b5563", lineHeight: 1.7 }}>
              <strong style={{ color: "#1f2430" }}>{COMPANY.legal}</strong><br />
              {COMPANY.trading}<br />
              {COMPANY.street}, {COMPANY.town}<br />
              P {COMPANY.phone}<br />
              ABN {COMPANY.abn}
            </div>
          </div>

          {/* Title + meta */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", margin: "18px 0 20px" }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: "#1f2430", letterSpacing: 0.5 }}>TAX INVOICE</div>
            <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "3px 18px", fontSize: 12, textAlign: "right", alignItems: "center" }}>
              <span style={{ color: "#6b7280" }}>Invoice No.</span><strong>{inv.invoiceNumber}</strong>
              <span style={{ color: "#6b7280" }}>Invoice date</span><strong>{fmtDate(inv.invoiceDate)}</strong>
              {inv.dueDate && <><span style={{ color: "#6b7280" }}>Due date</span><strong>{fmtDate(inv.dueDate)}</strong></>}
              <span style={{ color: "#6b7280" }}>Terms</span>
              <input value={payLabel} onChange={e => setPayLabel(e.target.value)} aria-label="Payment terms label" placeholder="e.g. C.O.D."
                style={{ width: 110, textAlign: "right", fontWeight: 700, fontSize: 12, border: "none", borderBottom: "1px dashed #d1d5db", outline: "none", fontFamily: "inherit", background: "transparent" }} />
              {job.jobRef && <><span style={{ color: "#6b7280" }}>Job ref</span><strong>{job.jobRef}</strong></>}
            </div>
          </div>

          {/* Bill to / Site */}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 24, fontSize: 12.5, lineHeight: 1.65 }}>
            <div style={{ flex: 1 }}>
              <div style={{ ...sectionLabel, border: "none", margin: "0 0 4px", padding: 0 }}>Bill to</div>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#1f2430" }}>{clientName}</div>
              {[...billLines, clientPhone, clientEmail].filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ ...sectionLabel, border: "none", margin: "0 0 4px", padding: 0 }}>Site address</div>
              {siteLines.filter(Boolean).map((l, i) => <div key={i} style={i === 0 ? { fontWeight: 700, fontSize: 14, color: "#1f2430" } : undefined}>{l}</div>)}
            </div>
          </div>

          {/* Description — editable */}
          <div style={sectionLabel}>Description</div>
          <TextBox value={scopeText} onChange={setScopeText} rows={6} label="Description of work" />
          {inv.notes && <div style={{ fontSize: 12.5, marginTop: 6 }}>{inv.notes}</div>}

          {/* Totals */}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
            <div style={{ width: 310, fontSize: 13 }}>
              {totalRows.map(r => (
                <div key={r.label} style={{
                  display: "flex", justifyContent: "space-between", padding: "6px 10px",
                  ...(r.style ? { background: rowBg[r.style], color: "#fff", fontWeight: 700, fontSize: 14 } : { borderBottom: "1px solid #e5e7eb" }),
                }}>
                  <span>{r.label}</span><span style={{ fontFamily: "'DM Mono',monospace" }}>{r.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Payments */}
          {inv.payments.length > 0 && (
            <>
              <div style={sectionLabel}>Payments received</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ color: "#6b7280", textAlign: "left" }}>
                    <th style={{ padding: "4px 0" }}>Date</th><th>Method</th><th>Reference</th><th style={{ textAlign: "right" }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {inv.payments.map(p => (
                    <tr key={p.id} style={{ borderTop: "1px solid #f0f0f0" }}>
                      <td style={{ padding: "5px 0" }}>{fmtDate(p.paidOn)}</td>
                      <td>{METHODS[p.method?.toLowerCase()] ?? p.method}</td>
                      <td>{p.reference}</td>
                      <td style={{ textAlign: "right", color: "#15803d" }}>{money(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {/* How to pay */}
          {!paidInFull && (
            <div style={{ background: "#f6f4f1", border: "1px solid #e5e7eb", borderRadius: 8, padding: "12px 14px", marginTop: 18, fontSize: 12.5, lineHeight: 1.6 }}>
              <div style={{ ...sectionLabel, border: "none", margin: "0 0 4px", padding: 0 }}>How to pay</div>
              <strong>Bank transfer: Account name {COMPANY.bankName} · BSB {COMPANY.bsb} · Account {COMPANY.account}</strong><br />
              Please use {inv.invoiceNumber} as your payment reference. We also accept cash, cheque and credit card.
            </div>
          )}

          {/* Terms — editable */}
          <div style={sectionLabel}>Terms</div>
          <TextBox value={termsText} onChange={setTermsText} rows={4} label="Terms" />

          <div style={{ fontSize: 11.5, color: "#9ca3af", marginTop: 10 }}>
            Dashed boxes can be edited before you print or email. Unit prices from Cost &amp; Sell are never shown on the invoice.
          </div>
        </div>
      ) : (
        <div style={{ background: "#fff", border: "1px solid #e8eaed", borderRadius: 10, padding: 48, textAlign: "center", color: "#9ca3af", fontSize: 14 }}>
          No invoices found for this job.<br />
          <span style={{ fontSize: 12 }}>Create an invoice in the <strong>Billing</strong> tab first.</span>
        </div>
      )}
    </div>
  );
}
