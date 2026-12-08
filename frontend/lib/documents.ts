// Company details and PDF helpers shared by the Quote and Tax Invoice tabs.
// The PDF itself is built on the server (Backened/src/utils/generate_*.py),
// so printing, saving and emailing all give the customer the same document.

export const COMPANY = {
  legal: "Flooring Junction Pty Ltd",
  trading: "T/A Carpet World Hallam",
  street: "3/2-10 Hallam South Road",
  town: "HALLAM VIC 3803",
  phone: "03 9796 3255",
  email: "info@carpetworldhallam.com.au",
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
