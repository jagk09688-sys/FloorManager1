"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import { COMPANY, openPdf, findCarpetLine, optionTotal } from "@/lib/documents";

const API = process.env.NEXT_PUBLIC_API_URL || "/api";
const fmt = (n: number) => (n ?? 0).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nv = (v: number | string) => parseFloat(String(v) || "0") || 0;

interface LineItem { description: string; type?: string; qty: number|string; unitSell: number|string; sellTax: number|string; isHeader: boolean; }
// An extra option (Option 2, 3, 4): another carpet at a different sell rate.
// Option 1 is always the quote itself, taken from Cost & Sell.
interface CarpetOption {
  description: string;
  rate: number;   // carpet sell rate, ex GST, per Cost & Sell unit
  cost?: number;  // carpet cost rate (set on Cost & Sell; never printed)
}
interface Job {
  id: number; title: string; gstRate?: number; description?: string;
  leadNumber?: string; jobCategory?: string; shop?: string; jobRef?: string;
  quoteDate?: string;
  contactName?: string; contactPhone?: string; contactEmail?: string;
  customer?: { name?: string; email?: string; phone?: string; address?: string; city?: string; state?: string; postcode?: string; };
  siteStreet?: string; siteTown?: string; siteState?: string; siteZip?: string; siteCountry?: string;
  billingStreet?: string; billingTown?: string; billingState?: string; billingZip?: string;
}

const DEFAULT_TERMS = `PAYMENT TERMS: Initial deposit 30%. Balance to be paid 3 working day's prior to installation.
All orders that are $1000 or under are to be paid in full upon acceptance of quotation.

Payment can be made with CASH, CHEQUE or CREDIT CARD. Alternatively, payment can be made by
ELECTRONIC TRANSFER [please put job name or number as reference].
BSB 063 237, ACCOUNT NO. 1048 7235`;

// Old quotes were saved with these four placeholder rows; they're dropped
// unless staff gave them a price.
const OLD_PLACEHOLDERS = [
  "Premium carpet — high durability", "Classic carpet — good value",
  "Budget carpet — cost-effective", "Luxury carpet — premium finish",
];
const MAX_EXTRA_OPTIONS = 3;   // Options 2–4

// ── Simple quote (free text + one total, like the Carpet World quote) ──
type QuoteMode = "detailed" | "simple";
const DEFAULT_SIMPLE_EXCLUSIONS = `TAKE UP AND DISPOSAL OF EXISTING CARPET.
FURNITURE HANDLING. (IF NOT COMPLETED BY CLIENT PRIOR TO INSTALLATION THIS WILL INCUR FURTHER CHARGES)
Any unforeseen floor preparation will be quoted separate to this quote.`;
const DEFAULT_SIMPLE_NOTES = `Initial deposit 50% = $
Balance to be paid 3 working days prior to installation = $

CUSTOM MADE BLINDS AND SHUTTERS ALSO AVAILABLE

This quote is valid for 90 days.`;

// Extra carpet options are only added when a customer asks for choices.
// Quotes saved before options used a carpet rate keep their description only.
function normalizeCarpetOptions(value: unknown): CarpetOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((opt: { description?: unknown; rate?: unknown; cost?: unknown } | null) => ({
      description: String(opt?.description ?? "").trim(),
      rate: Number(opt?.rate ?? 0) || 0,
      cost: Number(opt?.cost ?? 0) || 0,
    }))
    .filter(o => o.rate > 0 || (o.description && !OLD_PLACEHOLDERS.includes(o.description)))
    .slice(0, MAX_EXTRA_OPTIONS);
}

export default function QuotePage() {
  const router = useRouter();
  const params = useParams();
  const jobId = params?.id as string;

  const [job, setJob] = useState<Job | null>(null);
  const [items, setItems] = useState<LineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [gstRate, setGstRate] = useState(10);
  const [quoteFields, setQuoteFields] = useState({
    supplyInstall: "",   // carpet name
    underlay: "",
    rooms: "",           // area
    inclusions: "TAKE UP AND DISPOSAL OF EXISTING CARPET.\nBASIC FURNITURE HANDLING.\nPlease remove all personal items from movable wardrobes, dressers and the like. Ensure that computers and stereos are disconnected and removed.",
    exclusions: "Any unforeseen floor preparation will be quoted separately.",
    carpetOptions: [] as CarpetOption[],
    mode: "detailed" as QuoteMode,
    simpleExclusions: DEFAULT_SIMPLE_EXCLUSIONS,
    simpleNotes: DEFAULT_SIMPLE_NOTES,
    simpleTotal: "" as number | string,   // total incl. GST, typed by staff
    preparedBy: "Kamal Hira",
  });
  const [paymentTerms, setPaymentTerms] = useState(DEFAULT_TERMS);
  const [saving, setSaving] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [email, setEmail] = useState({ to: "", subject: "", body: "" });

  const showToast = useCallback((msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const addCarpetOption = () => setQuoteFields(f => f.carpetOptions.length >= MAX_EXTRA_OPTIONS ? f
    : { ...f, carpetOptions: [...f.carpetOptions, { description: "", rate: 0, cost: 0 }] });
  const removeCarpetOption = (index: number) =>
    setQuoteFields(f => ({ ...f, carpetOptions: f.carpetOptions.filter((_, i) => i !== index) }));

  const setCarpetOption = (index: number, updates: Partial<CarpetOption>) => {
    setQuoteFields(f => {
      const next = [...f.carpetOptions];
      next[index] = { ...next[index], ...updates };
      return { ...f, carpetOptions: next };
    });
  };

  useEffect(() => {
    if (!jobId) return;
    Promise.all([fetch(`${API}/jobs/${jobId}`), fetch(`${API}/jobs/${jobId}/line-items`)])
      .then(async ([jr, lr]) => {
        const jd: Job = await jr.json();
        const ld: LineItem[] = await lr.json();
        setJob(jd);
        setGstRate(jd.gstRate ?? 10);
        setItems(ld);
        try {
          const saved = JSON.parse(jd.description ?? "{}");
          if (typeof saved === "object" && saved !== null) {
            const { paymentTerms: savedTerms, ...rest } = saved;
            setQuoteFields(f => ({
              ...f,
              ...rest,
              mode: rest.mode === "simple" ? "simple" : "detailed",
              carpetOptions: normalizeCarpetOptions(saved.carpetOptions),
            }));
            if (typeof savedTerms === "string" && savedTerms.trim()) setPaymentTerms(savedTerms);
          }
        } catch { /* plain text fallback — leave defaults */ }
        setLoading(false);
        setEmail({
          to: jd.customer?.email ?? jd.contactEmail ?? "",
          subject: `Quote Q-${String(jd.id).padStart(5, "0")} — Flooring Junction`,
          body: `Dear ${jd.customer?.name ?? ""},\n\nPlease find your quote attached.\n\nThank you for considering Flooring Junction.\n\nKind regards,\nKamal Hira\nFlooring Junction`,
        });
      })
      .catch(() => setLoading(false));
  }, [jobId]);

  const dataRows = items.filter(li => !li.isHeader);
  const isSimple = quoteFields.mode === "simple";
  // Detailed: totals from Cost & Sell lines. Simple: staff type the total incl. GST
  // and Net / GST are worked back from it (e.g. 10,580.00 → 9,618.18 + 961.82).
  const costSellNet = dataRows.reduce((s, li) => s + nv(li.qty) * nv(li.unitSell), 0);
  const costSellTotal = costSellNet * (1 + gstRate / 100);
  const simpleTotal = Math.round(nv(quoteFields.simpleTotal) * 100) / 100;
  const simpleNet = Math.round((simpleTotal / (1 + gstRate / 100)) * 100) / 100;
  const grossSell = isSimple ? simpleNet : costSellNet;
  const gstAmt = isSimple ? Math.round((simpleTotal - simpleNet) * 100) / 100 : costSellNet * (gstRate / 100);
  const total = isSimple ? simpleTotal : grossSell + gstAmt;
  // Option 1 = this quote. Other options swap the carpet line's sell rate only.
  const carpetLine = findCarpetLine(items);
  const carpetQty = carpetLine ? nv(carpetLine.qty) : 0;

  const saveQuote = async (): Promise<boolean> => {
    if (!jobId) return false;
    const res = await fetch(`${API}/jobs/${jobId}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: JSON.stringify({ ...quoteFields, paymentTerms }) }),
    });
    return res.ok;
  };

  const handleSaveText = async () => {
    setSaving(true);
    try {
      if (!(await saveQuote())) throw new Error();
      showToast("Quote saved", true);
    } catch { showToast("Save failed", false); }
    finally { setSaving(false); }
  };

  // The PDF is built from the saved quote, so save the latest edits first.
  const doPrint = async () => {
    if (!job) return;
    if (isSimple && simpleTotal <= 0) { showToast("Enter the quote total first", false); return; }
    try {
      if (!(await saveQuote())) throw new Error("Could not save the quote");
      await openPdf(`${API}/jobs/${job.id}/quote/pdf`);
    } catch (e) {
      showToast((e as Error).message || "Could not create the PDF", false);
    }
  };

  const handleSend = async () => {
    if (!job) return;
    if (isSimple && simpleTotal <= 0) { showToast("Enter the quote total first", false); return; }
    setSending(true);
    try {
      // The emailed PDF is built from the saved quote, so save the latest edits first
      if (!(await saveQuote())) throw new Error("Could not save the quote before emailing");
      const res = await fetch(`${API}/jobs/${job.id}/quote/email`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(email),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed");
      setShowEmail(false);
      showToast(`Quote emailed to ${d.sentTo}`, true);
    } catch (e) {
      showToast((e as Error).message || "Email failed", false);
    } finally { setSending(false); }
  };

  if (loading) return <div className="loading">Loading…</div>;
  if (!job) return <div className="loading" style={{ color: "#dc2626" }}>Job not found.</div>;

  const qNum = `Q-${String(job.id).padStart(5, "0")}`;
  const today = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
  const siteAddr = [job.siteStreet, job.siteTown].filter(Boolean).join(", ");
  const clientName = job.customer?.name ?? job.contactName ?? "—";
  const clientEmail = job.customer?.email ?? job.contactEmail ?? "";
  const clientPhone = job.customer?.phone ?? job.contactPhone ?? "";
  const clientState = [job.customer?.state, job.customer?.postcode].filter(Boolean).join(" ");

  const carpetRows = (
    <>
      <div className="scope-row">
        <div className="scope-field-label">CARPET :</div>
        <input className="scope-inp" value={quoteFields.supplyInstall}
          onChange={e => setQuoteFields(f => ({ ...f, supplyInstall: e.target.value }))}
          placeholder="e.g. Godfrey Hirst Riviera — colour Driftwood" aria-label="Carpet" />
      </div>
      <div className="scope-row">
        <div className="scope-field-label">UNDERLAY :</div>
        <input className="scope-inp" value={quoteFields.underlay}
          onChange={e => setQuoteFields(f => ({ ...f, underlay: e.target.value }))}
          placeholder="e.g. 10mm Dunlop foam underlay" aria-label="Underlay" />
      </div>
      <div className="scope-row">
        <div className="scope-field-label">AREA :</div>
        <textarea className="scope-inp scope-ta" rows={2} value={quoteFields.rooms}
          onChange={e => setQuoteFields(f => ({ ...f, rooms: e.target.value }))}
          placeholder="e.g. 3 bedrooms, lounge, hallway" aria-label="Area" />
      </div>
    </>
  );

  const optionsCard = quoteFields.carpetOptions.length === 0 ? (
    <button type="button" className="link-btn add-opt" onClick={addCarpetOption}>
      + Add carpet options (only if the customer asks for other carpets)
    </button>
  ) : (
    <div className="items-card">
      <div className="items-heading">
        <div className="items-title">Carpet options</div>
        <div className="items-subtitle">
          Only the carpet changes. Underlay, labour and other Cost &amp; Sell lines stay the same, so each option&apos;s full price is worked out for you.
        </div>
      </div>
      {!carpetLine || carpetQty <= 0 ? (
        <div className="items-empty">Add the carpet line (with its quantity) in Cost &amp; Sell first, then options can be priced.</div>
      ) : (
      <>
      <div className="items-basis">
        Based on Cost &amp; Sell line <strong>{carpetLine.description || "Carpet"}</strong>: {carpetQty} × ${fmt(nv(carpetLine.unitSell))} (ex GST)
      </div>
      <table className="items-table">
        <thead>
          <tr>
            <th style={{ width: 80 }}>Option</th>
            <th>Carpet</th>
            <th style={{ width: 150 }}>Carpet sell rate (ex GST)</th>
            <th style={{ width: 140 }}>Full price (inc GST)</th>
            <th style={{ width: 36 }}></th>
          </tr>
        </thead>
        <tbody>
          <tr className="opt-base">
            <td>Option 1</td>
            <td>{quoteFields.supplyInstall || carpetLine.description || "Carpet as quoted"} <span className="opt-tag">quoted</span></td>
            <td className="mono-cell">${fmt(nv(carpetLine.unitSell))}</td>
            <td className="mono-cell"><strong>${fmt(total)}</strong></td>
            <td></td>
          </tr>
          {quoteFields.carpetOptions.map((opt, idx) => (
            <tr key={idx}>
              <td>Option {idx + 2}</td>
              <td>
                <input className="options-input" value={opt.description}
                  onChange={e => setCarpetOption(idx, { description: e.target.value })}
                  placeholder="e.g. Godfrey Hirst Riviera — Pebble" aria-label={`Option ${idx + 2} carpet`} />
              </td>
              <td>
                <input className="options-input mono" type="number" min="0" step="0.01"
                  value={opt.rate || ""} placeholder="0.00" aria-label={`Option ${idx + 2} carpet sell rate`}
                  onChange={e => setCarpetOption(idx, { rate: Number(e.target.value) || 0 })} />
              </td>
              <td className="mono-cell">{opt.rate > 0 ? <strong>${fmt(optionTotal(total, carpetLine, opt.rate, gstRate))}</strong> : <span className="muted">enter rate</span>}</td>
              <td>
                <button type="button" className="opt-del" onClick={() => removeCarpetOption(idx)}
                  aria-label={`Remove option ${idx + 2}`} title="Remove option">✕</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </>
      )}
      <div className="items-note">
        {quoteFields.carpetOptions.length < MAX_EXTRA_OPTIONS && (
          <button type="button" className="link-btn" onClick={addCarpetOption}>+ Add another carpet</button>
        )}
        <span style={{ marginLeft: 10 }}>Options without a rate are left off the quote. The quote total stays Option 1.</span>
      </div>
    </div>
  );

  return (
    <div className="page">
      {toast && <div className={`toast ${toast.ok ? "toast-ok" : "toast-err"}`}>{toast.ok ? "✓" : "✕"} {toast.msg}</div>}

      {/* Email Modal */}
      {showEmail && (
        <div className="modal-bg" onClick={() => setShowEmail(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">✉ Email Quote to Customer</span>
              <button className="modal-close" onClick={() => setShowEmail(false)}>✕</button>
            </div>
            <div className="modal-body">
              {[{label:"To",key:"to",type:"email"},{label:"Subject",key:"subject",type:"text"}].map(({label,key,type})=>(
                <div className="field" key={key}>
                  <label>{label}</label>
                  <input className="inp" type={type} value={email[key as keyof typeof email]} onChange={e=>setEmail(p=>({...p,[key]:e.target.value}))} />
                </div>
              ))}
              <div className="field">
                <label>Message</label>
                <textarea className="inp" rows={6} value={email.body} onChange={e=>setEmail(p=>({...p,body:e.target.value}))} />
              </div>
              <div className="modal-footer">
                <button className="btn-ghost" onClick={() => setShowEmail(false)}>Cancel</button>
                <button className="btn-primary" onClick={handleSend} disabled={sending}>{sending ? "Sending…" : "Send Quote ✉"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Page header */}
      <div className="page-header">
        <div>
          <div className="breadcrumb">
            <span onClick={() => router.push("/jobs")}>Jobs</span> ›{" "}
            <span onClick={() => router.push(`/jobs/${job.id}`)}>#{job.id} {job.title}</span> › Quote
          </div>
          <h1 className="page-title">Quote {qNum}</h1>
        </div>
        <div className="header-actions">
          <button className="btn-ghost" onClick={() => router.push(`/jobs/${job.id}/cost-sell`)}>← Cost & Sell</button>
          <button className="btn-ghost" onClick={handleSaveText} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
          <button className="btn-ghost" onClick={() => setShowEmail(true)}>✉ Email Quote</button>
          <button className="btn-primary" onClick={doPrint}>🖨 View / Print PDF</button>
        </div>
      </div>

      {/* Quote style switch */}
      <div className="mode-bar">
        <span className="mode-label">Quote style</span>
        <div className="mode-switch" role="tablist">
          {(["detailed", "simple"] as QuoteMode[]).map(m => (
            <button
              key={m}
              role="tab"
              aria-selected={quoteFields.mode === m}
              className={`mode-btn ${quoteFields.mode === m ? "active" : ""}`}
              onClick={() => setQuoteFields(f => ({ ...f, mode: m }))}
            >
              {m === "detailed" ? "Detailed (carpet options)" : "Simple (text + total)"}
            </button>
          ))}
        </div>
        <span className="mode-hint">
          {isSimple ? "Enter carpet, underlay, area and one total. GST is worked out for you." : "Enter carpet, underlay and area. The total (Option 1) comes from Cost & Sell."}
        </span>
      </div>

      {/* Quote document */}
      <div className="quote-card">
        <div id="quote-print-area">

          {/* ── Document header ── */}
          <div className="doc-header">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Flooring Junction" className="doc-logo-img" />
            <div className="doc-co-detail">
              <strong>{COMPANY.legal}</strong><br />
              {COMPANY.trading}<br />
              {COMPANY.street}, {COMPANY.town}<br />
              P {COMPANY.phone}<br />
              ABN {COMPANY.abn}
            </div>
          </div>
          <div className="doc-titlebar">
            <div className="doc-label">QUOTATION</div>
            <div className="doc-meta">
              <span>Quote No.</span><strong>{job.leadNumber ?? job.id}</strong>
              <span>Date</span><strong>{today}</strong>
            </div>
          </div>

          {/* ── Client + Site ── */}
          <div className="doc-parties">
            <div className="party-block">
              <div className="party-label">Quote for</div>
              <div className="party-name">{clientName}</div>
              {clientState && <div className="party-line">{clientState}</div>}
              {job.customer?.address && <div className="party-line">{job.customer.address}</div>}
              {(job.customer?.city) && <div className="party-line">{job.customer.city}</div>}
              {clientEmail && <div className="party-line">{clientEmail}</div>}
              {clientPhone && <div className="party-line">{clientPhone}</div>}
            </div>
            {siteAddr && (
              <div className="party-block" style={{ textAlign: "right" }}>
                <div className="party-label">Installation Site</div>
                <div className="party-line">{job.siteStreet}</div>
                {job.siteTown && <div className="party-line">{job.siteTown} {job.siteState ?? ""} {job.siteZip ?? ""}</div>}
                <div className="party-line">{job.siteCountry ?? "Australia"}</div>
              </div>
            )}
          </div>

          {/* ── SIMPLE quote: free text box + terms + one total ── */}
          {isSimple && (
            <>
              <div className="scope-box">
                {carpetRows}
                <div className="scope-row">
                  <div className="scope-field-label">THIS QUOTATION DOES NOT INCLUDE :</div>
                  <textarea className="scope-inp scope-ta" rows={4} value={quoteFields.simpleExclusions}
                    onChange={e => setQuoteFields(f => ({ ...f, simpleExclusions: e.target.value }))} />
                </div>
                <div className="scope-row">
                  <div className="scope-field-label">NOTES :</div>
                  <textarea className="scope-inp scope-ta" rows={6} value={quoteFields.simpleNotes}
                    onChange={e => setQuoteFields(f => ({ ...f, simpleNotes: e.target.value }))}
                    placeholder="Deposit lines, blinds & shutters, quote validity…" />
                </div>
              </div>

              <textarea className="terms-textarea" value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} rows={6} />

              <div className="simple-totals">
                <div className="simple-total-entry">
                  <label htmlFor="simpleTotal">Quote total (incl. GST)</label>
                  <div className="simple-total-row">
                    <span className="dollar">$</span>
                    <input id="simpleTotal" className="simple-total-inp" type="number" min="0" step="0.01"
                      value={quoteFields.simpleTotal}
                      onChange={e => setQuoteFields(f => ({ ...f, simpleTotal: e.target.value }))}
                      placeholder="0.00" />
                  </div>
                  {costSellTotal > 0 && (
                    <button type="button" className="link-btn"
                      onClick={() => setQuoteFields(f => ({ ...f, simpleTotal: (Math.round(costSellTotal * 100) / 100).toFixed(2) }))}>
                      Use Cost &amp; Sell total (${fmt(costSellTotal)})
                    </button>
                  )}
                </div>
                <table className="totals-table">
                  <tbody>
                    <tr><td className="tot-label">Subtotal (ex GST)</td><td className="tot-val">${fmt(grossSell)}</td></tr>
                    <tr><td className="tot-label">GST &nbsp;{gstRate}%</td><td className="tot-val">${fmt(gstAmt)}</td></tr>
                    <tr className="grand-row"><td className="tot-label grand">Total (inc GST)</td><td className="tot-val grand">${fmt(total)}</td></tr>
                  </tbody>
                </table>
              </div>

              {optionsCard}

              <div className="simple-signoff">
                <input className="signoff-inp" value={quoteFields.preparedBy}
                  onChange={e => setQuoteFields(f => ({ ...f, preparedBy: e.target.value }))}
                  placeholder="Prepared by (name)" aria-label="Prepared by" />
                <div className="sig-role">Carpet World Hallam</div>
              </div>
            </>
          )}

          {/* ── DETAILED quote ── */}
          {!isSimple && (<>
          {/* ── Scope fields (structured, editable) ── */}
          <div className="scope-box">
            {carpetRows}
            <div className="scope-row">
              <div className="scope-field-label">THIS QUOTATION INCLUDES :</div>
              <textarea
                className="scope-inp scope-ta"
                value={quoteFields.inclusions}
                onChange={e => setQuoteFields(f => ({ ...f, inclusions: e.target.value }))}
                rows={3}
              />
            </div>
            <div className="scope-row">
              <div className="scope-field-label">DOES NOT INCLUDE :</div>
              <input
                className="scope-inp"
                value={quoteFields.exclusions}
                onChange={e => setQuoteFields(f => ({ ...f, exclusions: e.target.value }))}
                placeholder="e.g. furniture moving, floor preparation"
              />
            </div>
          </div>

          {optionsCard}

          {/* ── C.O.D. ── */}
          <div className="cod-box">C.O.D.</div>

          {/* ── Payment Terms (editable) ── */}
          <textarea
            className="terms-textarea"
            value={paymentTerms}
            onChange={e => setPaymentTerms(e.target.value)}
            rows={6}
          />

          {/* ── Totals ── */}
          <div className="totals-wrap">
            <table className="totals-table">
              <tbody>
                <tr>
                  <td className="tot-label">Subtotal (ex GST)</td>
                  <td className="tot-val">${fmt(grossSell)}</td>
                </tr>
                <tr>
                  <td className="tot-label">GST &nbsp;{gstRate}%</td>
                  <td className="tot-val">${fmt(gstAmt)}</td>
                </tr>
                <tr className="grand-row">
                  <td className="tot-label grand">Total (inc GST)</td>
                  <td className="tot-val grand">${fmt(total)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* ── Footer / Signatures ── */}
          <div className="doc-footer">
            <div>
              <input className="signoff-inp left" value={quoteFields.preparedBy}
                onChange={e => setQuoteFields(f => ({ ...f, preparedBy: e.target.value }))}
                placeholder="Prepared by (name)" aria-label="Prepared by" />
              <div className="sig-role">Carpet World Hallam</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="sig-box">Customer Signature</div>
              <div className="sig-role">Date: ___________________</div>
            </div>
          </div>
          </>)}

        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@400;500&display=swap');
        *, *::before, *::after { box-sizing: border-box; }
        .page { font-family: 'DM Sans', sans-serif; padding: 28px 32px; max-width: 900px; margin: 0 auto; }
        .loading { display:flex;align-items:center;justify-content:center;height:50vh;font-family:'DM Sans',sans-serif;color:#9ca3af; }
        .breadcrumb { font-size:12.5px;color:#9ca3af;margin-bottom:6px; }
        .breadcrumb span { color:#1a56db;cursor:pointer; }
        .breadcrumb span:hover { text-decoration:underline; }
        .page-header { display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;gap:16px; }
        .page-title { font-size:22px;font-weight:700;color:#111827;margin:0; }
        .header-actions { display:flex;gap:8px;align-items:center;flex-shrink:0; }
        .btn-primary { background:#1a56db;color:#fff;border:none;border-radius:8px;padding:9px 18px;font-size:13.5px;font-weight:600;cursor:pointer;font-family:'DM Sans',sans-serif; }
        .btn-primary:disabled { opacity:0.6;cursor:not-allowed; }
        .btn-ghost { background:#fff;color:#374151;border:1.5px solid #e5e7eb;border-radius:8px;padding:8px 14px;font-size:13px;cursor:pointer;font-family:'DM Sans',sans-serif; }
        .btn-ghost:hover { background:#f9fafb; }
        .btn-ghost:disabled { opacity:0.6;cursor:not-allowed; }

        /* Quote style switch */
        .mode-bar { display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px; }
        .mode-label { font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#6b7280; }
        .mode-switch { display:inline-flex;background:#f3f4f6;border-radius:9px;padding:3px; }
        .mode-btn { border:none;background:transparent;padding:7px 14px;border-radius:7px;font-size:13px;font-weight:600;color:#4b5563;cursor:pointer;font-family:'DM Sans',sans-serif; }
        .mode-btn.active { background:#fff;color:#1a56db;box-shadow:0 1px 3px rgba(0,0,0,0.12); }
        .mode-hint { font-size:12px;color:#6b7280; }

        /* Simple quote */
        .simple-totals { display:flex;justify-content:space-between;align-items:center;gap:16px;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;margin-bottom:22px; }
        .simple-total-entry { display:flex;flex-direction:column;gap:6px; }
        .simple-total-row { display:flex;align-items:center;gap:4px; }
        .dollar { font-size:16px;font-weight:600;color:#374151; }
        .simple-total-inp { font-family:'DM Mono',monospace;font-size:16px;font-weight:600;width:170px;border:1.5px solid #e5e7eb;border-radius:7px;padding:8px 10px;outline:none; }
        .simple-total-inp:focus { border-color:#1a56db; }
        .link-btn { background:none;border:none;padding:0;color:#1a56db;font-size:12px;cursor:pointer;text-align:left;font-family:'DM Sans',sans-serif; }
        .link-btn:hover { text-decoration:underline; }
        .simple-signoff { text-align:center; }
        .signoff-inp { border:none;border-bottom:1px dashed #d1d5db;text-align:center;font-style:italic;font-size:14px;color:#111827;font-family:'DM Sans',sans-serif;outline:none;padding:2px 6px;width:220px;background:transparent; }
        .signoff-inp.left { text-align:left;font-style:normal;font-weight:700; }
        .signoff-inp:focus { border-bottom-color:#1a56db; }

        /* Quote card */
        .quote-card { background:#fff;border:1.5px solid #e5e7eb;border-radius:12px;padding:40px 48px; }

        /* Document header */
        .doc-header { display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:14px;border-bottom:2px solid #E8771E; }
        .doc-logo-img { height:64px;width:auto; }
        .doc-co-detail { font-size:11px;color:#4b5563;line-height:1.7;text-align:right; }
        .doc-co-detail strong { color:#1f2430; }
        .doc-titlebar { display:flex;justify-content:space-between;align-items:flex-start;margin:18px 0 20px; }
        .doc-meta { display:grid;grid-template-columns:auto auto;gap:3px 18px;font-size:12px;text-align:right; }
        .doc-meta span { color:#6b7280; }
        .doc-meta strong { color:#111827; }
        .doc-label { font-size:28px;font-weight:700;color:#1f2430;letter-spacing:0.5px; }
        .doc-num { font-family:'DM Mono',monospace;font-size:15px;font-weight:700;color:#111827;margin-top:2px; }
        .doc-date { font-size:12px;color:#6b7280;margin-top:3px; }

        /* Parties */
        .doc-parties { display:flex;justify-content:space-between;margin-bottom:20px; }
        .party-block { max-width:48%; }
        .party-label { font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#E8771E;margin-bottom:4px; }
        .party-name { font-size:15px;font-weight:700;color:#111827;margin-bottom:3px; }
        .party-line { font-size:12px;color:#4b5563;line-height:1.8; }

        /* Scope text */
        .scope-label { font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#9ca3af;margin-bottom:6px; }
        .scope-box { border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin-bottom:14px; }
        .scope-row { display:flex;align-items:flex-start;border-bottom:1px solid #f3f4f6; }
        .scope-row:last-child { border-bottom:none; }
        .scope-field-label { font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.4px;color:#6b7280;padding:10px 12px;width:210px;flex-shrink:0;background:#f9fafb;border-right:1px solid #f3f4f6;line-height:1.6;padding-top:12px; }
        .scope-inp { flex:1;border:none;outline:none;padding:10px 12px;font-family:'DM Sans',sans-serif;font-size:12.5px;color:#374151;line-height:1.7;background:transparent;resize:none; }
        .scope-inp:focus { background:#fafbff; }
        .scope-inp::placeholder { color:#d1d5db; }
        .scope-ta { resize:vertical; }

        /* C.O.D. */
        .cod-box { border:1px solid #e5e7eb;border-radius:6px;padding:10px 14px;font-size:14px;font-weight:700;color:#111827;margin-bottom:10px; }

        /* Terms */
        .terms-textarea { width:100%;border:1px solid #e5e7eb;border-radius:6px;padding:12px 14px;font-family:'DM Sans',sans-serif;font-size:12px;color:#374151;line-height:1.8;resize:vertical;outline:none;margin-bottom:18px; }
        .terms-textarea:focus { border-color:#1a56db; }

        /* Totals */
        .totals-wrap { display:flex;justify-content:flex-end;margin-bottom:28px; }
        .totals-table { width:280px;border-collapse:collapse; }
        .totals-table td { padding:5px 10px;font-size:13px; }
        .tot-label { color:#6b7280;text-align:right; }
        .tot-val { font-family:'DM Mono',monospace;font-weight:600;text-align:right;color:#111827; }
        .grand-row td { border-top:2px solid #1f2430;padding-top:8px; }
        .grand { font-size:15px;font-weight:700;color:#1f2430; }

        /* Footer */
        .doc-footer { display:flex;justify-content:space-between;align-items:flex-end;padding-top:16px;border-top:1px solid #e5e7eb; }
        .sig-name { font-size:14px;font-weight:700;color:#111827; }
        .sig-role { font-size:11.5px;color:#6b7280;margin-top:2px; }
        .sig-box { border:1px solid #e5e7eb;border-radius:6px;padding:10px 60px;color:#9ca3af;font-size:12px;margin-bottom:4px; }

        /* Modal */
        .modal-bg { position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:500;display:flex;align-items:center;justify-content:center; }
        .modal { background:#fff;border-radius:12px;width:480px;max-width:95vw;box-shadow:0 20px 50px rgba(0,0,0,0.2);font-family:'DM Sans',sans-serif; }
      .items-card { border:1px solid #e5e7eb;border-radius:12px;padding:18px 20px;margin-bottom:18px;background:#f9fafb; }
      .items-heading { display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:10px; }
      .items-title { font-size:13px;font-weight:700;color:#1f2430; }
      .items-subtitle { font-size:12px;color:#4b5563;max-width:65%; }
      .items-table { width:100%;border-collapse:collapse;font-size:12.5px; }
      .items-table th, .items-table td { padding:10px 12px;text-align:left;border-bottom:1px solid #e5e7eb; }
      .items-table th { color:#6b7280;font-weight:700;text-transform:uppercase;letter-spacing:0.02em;font-size:11px; }
      .items-table td { color:#111827; }
      .items-table td:last-child, .items-table th:last-child { text-align:right; }
      .items-empty { color:#6b7280;font-size:12.5px;line-height:1.7; }
      .items-note { color:#475569;font-size:12px;margin-top:8px; }
      .add-opt { display:block;margin:0 0 16px;font-size:13px; }
      .items-basis { font-size:12px;color:#4b5563;margin-bottom:8px; }
      .opt-base td { background:#fff7ed; }
      .opt-tag { font-size:10.5px;font-weight:700;color:#c2410c;background:#ffedd5;border-radius:4px;padding:1px 6px;margin-left:6px; }
      .mono-cell { font-family:'DM Mono',monospace;text-align:right; }
      .muted { color:#9ca3af;font-family:'DM Sans',sans-serif; }
      .opt-del { background:none;border:none;color:#9ca3af;cursor:pointer;font-size:14px;padding:4px 6px;border-radius:5px; }
      .opt-del:hover { color:#dc2626;background:#fef2f2; }
      .options-input { width:100%;border:1px solid #e5e7eb;border-radius:6px;padding:7px 9px;font-size:12.5px;font-family:'DM Sans',sans-serif;color:#111827;outline:none;background:#fff; }
      .options-input:focus { border-color:#1a56db; }
      .options-input.mono { font-family:'DM Mono',monospace;text-align:right; }
        .modal-header { display:flex;justify-content:space-between;align-items:center;padding:18px 22px;border-bottom:1px solid #f3f4f6; }
        .modal-title { font-size:15px;font-weight:700;color:#111827; }
        .modal-close { background:none;border:none;font-size:18px;cursor:pointer;color:#9ca3af; }
        .modal-body { padding:20px 22px; }
        .modal-footer { display:flex;justify-content:flex-end;gap:8px;margin-top:16px; }
        .field { display:flex;flex-direction:column;gap:5px;margin-bottom:14px; }
        label { font-size:12.5px;font-weight:600;color:#374151; }
        .inp { font-family:'DM Sans',sans-serif;font-size:13.5px;color:#111827;border:1.5px solid #e5e7eb;border-radius:7px;padding:9px 12px;outline:none;width:100%; }
        .inp:focus { border-color:#1a56db; }
        textarea.inp { resize:vertical; }
        .toast { position:fixed;bottom:24px;right:24px;z-index:9999;padding:10px 18px;border-radius:8px;font-size:13px;font-weight:600;font-family:'DM Sans',sans-serif;color:#fff; }
        .toast-ok { background:#15803d; }
        .toast-err { background:#b91c1c; }
      `}</style>
    </div>
  );
}
