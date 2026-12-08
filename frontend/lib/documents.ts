// Company details and PDF helpers shared by the Quote and Tax Invoice tabs.
// The PDF itself is built on the server (Backened/src/utils/generate_*.py),
// so printing, saving and emailing all give the customer the same document.

export const COMPANY = {
  legal: "Flooring Junction Pty Ltd",
  trading: "T/A Carpet World Hallam",
  street: "3/2-10 Hallam South Road",
  town: "HALLAM VIC 3803",
  phone: "03 9796 3255",
  abn: "90 661 948 456",
  bankName: "Flooring Junction Pty Ltd",
  bsb: "063 237",
  account: "1048 7235",
};

/**
 * POST to a PDF endpoint and show the result in a new tab (print or save from there).
 * The tab is opened before the request so popup blockers allow it.
 */
export async function openPdf(url: string, body: unknown = {}): Promise<void> {
  const w = window.open("", "_blank");
  if (w) {
    w.document.title = "Preparing PDF…";
    w.document.body.innerHTML =
      '<p style="font-family:Arial,sans-serif;padding:32px;color:#6b7280">Preparing PDF…</p>';
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      let msg = "Could not create the PDF";
      try { msg = (await res.json()).error || msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    const href = URL.createObjectURL(await res.blob());
    if (w) w.location.href = href;
    else window.location.href = href;
    setTimeout(() => URL.revokeObjectURL(href), 120_000);
  } catch (e) {
    w?.close();
    throw e;
  }
}

// ── Carpet options ───────────────────────────────────────────────────────────
// Option 1 is the quote itself (Cost & Sell). Other options swap only the
// carpet: same quantity, different sell rate; everything else stays the same.
// Keep in step with carpet_line()/option_total() in Backened/src/utils/generate_quote.py.

export interface CostLine { description?: string; type?: string; qty: number | string; unitSell: number | string; unitCost?: number | string; isHeader?: boolean; }

const num = (v: unknown) => parseFloat(String(v ?? "")) || 0;

/** The Cost & Sell carpet line: first material line mentioning "carpet", else the first material line. */
export function findCarpetLine<T extends CostLine>(items: T[]): T | null {
  const rows = items.filter(li => !li.isHeader && (li.type ?? "M") !== "L" && (li.type ?? "M") !== "O");
  return rows.find(li => /carpet/i.test(li.description ?? "")) ?? rows[0] ?? null;
}

/** Full price (inc GST) of an option whose carpet sells at `rate` (ex GST, per Cost & Sell unit). */
export function optionTotal(baseTotal: number, carpet: CostLine, rate: number, gstPct: number): number {
  const diff = (num(rate) - num(carpet.unitSell)) * num(carpet.qty) * (1 + gstPct / 100);
  return Math.round((baseTotal + diff) * 100) / 100;
}

// Carpet is priced at supplier (B2B) cost + 30%. The cost is never shown to customers.
export const CARPET_MARKUP_PCT = 30;
export const sellFromCost = (cost: number) => Math.round((Number(cost) || 0) * (1 + CARPET_MARKUP_PCT / 100) * 100) / 100;

/** The markup already in the final price for the carpet line (sell ÷ cost); +30% if no cost entered yet. */
export function carpetMarkup(carpet: CostLine): number {
  const cost = num(carpet.unitCost), sell = num(carpet.unitSell);
  return cost > 0 && sell > 0 ? sell / cost : 1 + CARPET_MARKUP_PCT / 100;
}

/** An option's carpet sell rate: its supplier cost × the carpet line's markup (older options: saved rate). */
export function optionSellRate(carpet: CostLine, opt: { cost?: number; rate?: number }): number {
  const cost = num(opt.cost);
  return cost > 0 ? Math.round(cost * carpetMarkup(carpet) * 100) / 100 : num(opt.rate);
}

// ── Quote prices (one place, so Quote, Billing and the PDF agree) ────────────
export interface QuoteOption { label: string; name: string; total: number; }
interface SavedQuote { mode?: string; simpleTotal?: unknown; supplyInstall?: unknown; carpetOptions?: unknown; }

/** Parse the quote data saved in job.description ({} if missing or not JSON). */
export function parseQuote(description?: string | null): SavedQuote {
  try { const q = JSON.parse(description || "{}"); return q && typeof q === "object" ? q : {}; } catch { return {}; }
}

/**
 * The quote total (Option 1) and every priced carpet option, numbered the same
 * way as the quote PDF: Option 1 = the quote, then options that have a price.
 * Mirrors quote_options() in Backened/src/utils/generate_quote.py.
 */
export function quotePrices(q: SavedQuote, items: CostLine[], gstPct: number): { base: number; options: QuoteOption[] } {
  const net = items.filter(li => !li.isHeader).reduce((s, li) => s + num(li.qty) * num(li.unitSell), 0);
  const base = Math.round((q.mode === "simple" ? num(q.simpleTotal) : net * (1 + gstPct / 100)) * 100) / 100;
  const carpet = findCarpetLine(items);
  const first = { label: "Option 1", name: String(q.supplyInstall || carpet?.description || "Carpet as quoted"), total: base };
  if (!carpet || num(carpet.qty) <= 0 || !Array.isArray(q.carpetOptions)) return { base, options: [first] };
  const extra = (q.carpetOptions as { description?: string; cost?: number; rate?: number }[])
    .slice(0, 3)
    .filter(o => optionSellRate(carpet, o) > 0)
    .map((o, i) => ({
      label: `Option ${i + 2}`,
      name: String(o.description || "Alternative carpet"),
      total: optionTotal(base, carpet, optionSellRate(carpet, o), gstPct),
    }));
  return { base, options: [first, ...extra] };
}
