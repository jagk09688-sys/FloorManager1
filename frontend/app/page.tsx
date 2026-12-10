"use client";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_URL || "/api";

interface JobRef {
  id: number;
  title: string;
  status?: string;
  shop?: string;
  jobRef?: string;
  createdAt?: string;
  finalQuote?: number;
  sellPrice?: number;
  customer?: { id: number; name: string } | null;
}

interface AttentionItem {
  kind: "invoice" | "quote" | "measure" | "loan";
  label: string;
  days: number;
  amount: number | null;
  job?: JobRef | null;
  loanedTo?: string;
}

interface ScheduleItem {
  id: number;
  date: string;
  time?: string;
  type: string;
  representative: string;
  details: string;
  job: JobRef & { siteStreet?: string; siteTown?: string };
}

interface Dashboard {
  byStatus: Record<string, number>;
  totalJobs: number;
  open: { count: number; value: number };
  stages: { lead: number; measured: number; quoteSent: number; deposit: number; workOrder: number };
  completed: number;
  money: { owed: number; overdue: number; overdueCount: number; receivedThisMonth: number; paymentsThisMonth: number };
  loansOut: number;
  attention: AttentionItem[];
  attentionTotal: number;
  schedule: ScheduleItem[];
  recentJobs: JobRef[];
}

const STATUS_STYLES: Record<string, { bg: string; color: string; label: string }> = {
  pending:     { bg: "#fef9c3", color: "#854d0e", label: "Pending" },
  scheduled:   { bg: "#f3e8ff", color: "#6b21a8", label: "Scheduled" },
  in_progress: { bg: "#dcfce7", color: "#166534", label: "In Progress" },
  completed:   { bg: "#dbeafe", color: "#1e40af", label: "Completed" },
  cancelled:   { bg: "#fee2e2", color: "#991b1b", label: "Cancelled" },
};

const ATTENTION_STYLES: Record<AttentionItem["kind"], { icon: string; color: string; bg: string }> = {
  invoice: { icon: "$", color: "#b91c1c", bg: "#fee2e2" },
  quote:   { icon: "✉", color: "#b45309", bg: "#fef3c7" },
  measure: { icon: "📏", color: "#6d28d9", bg: "#ede9fe" },
  loan:    { icon: "▣", color: "#0369a1", bg: "#e0f2fe" },
};

const STAGES: { key: keyof Dashboard["stages"]; label: string; hint: string }[] = [
  { key: "lead",      label: "New lead",      hint: "Not measured yet" },
  { key: "measured",  label: "Measured",      hint: "Quote to send" },
  { key: "quoteSent", label: "Quote sent",    hint: "Waiting on customer" },
  { key: "deposit",   label: "Deposit paid",  hint: "Work order to raise" },
  { key: "workOrder", label: "Work order",    hint: "Ready to install" },
];

const fmtAUD = (v: number) =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 }).format(v || 0);
const fmtDay = (d: string) => {
  const date = new Date(d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(date).setHours(0, 0, 0, 0) - today.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
};
const daysText = (n: number) => (n <= 0 ? "today" : n === 1 ? "1 day" : `${n} days`);

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const r = await fetch(`${API}/jobs/dashboard`);
      if (!r.ok) throw new Error();
      setData(await r.json());
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const today = new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  if (error) {
    return (
      <div className="dash center">
        <p>Couldn&apos;t load the dashboard.</p>
        <button className="btn-ghost" onClick={load}>Try again</button>
        <style>{css}</style>
      </div>
    );
  }
  if (!data) return <div className="dash center muted">Loading dashboard…<style>{css}</style></div>;

  const stageMax = Math.max(1, ...STAGES.map(s => data.stages[s.key]));

  return (
    <div className="dash">
      {/* ── Header ─────────────────────────────────────────── */}
      <div className="head">
        <div>
          <div className="eyebrow">{today}</div>
          <h1 className="title">{greeting()}</h1>
          <div className="sub">
            {data.attentionTotal > 0
              ? <>You have <b>{data.attentionTotal}</b> thing{data.attentionTotal !== 1 ? "s" : ""} to follow up, and <b>{data.schedule.length}</b> booking{data.schedule.length !== 1 ? "s" : ""} this week.</>
              : <>Nothing overdue. <b>{data.schedule.length}</b> booking{data.schedule.length !== 1 ? "s" : ""} this week.</>}
          </div>
        </div>
        <div className="head-actions">
          <Link href="/jobs" className="btn-ghost">All jobs</Link>
          <Link href="/new" className="btn-primary">+ New Job</Link>
        </div>
      </div>

      {/* ── Key numbers ────────────────────────────────────── */}
      <div className="kpis">
        <Link href="/jobs" className="kpi">
          <div className="kpi-label">Open jobs</div>
          <div className="kpi-value">{data.open.count}</div>
          <div className="kpi-foot">{fmtAUD(data.open.value)} in quotes</div>
        </Link>
        <div className={`kpi ${data.money.overdue > 0 ? "warn" : ""}`}>
          <div className="kpi-label">Money owed</div>
          <div className="kpi-value">{fmtAUD(data.money.owed)}</div>
          <div className="kpi-foot">
            {data.money.overdueCount > 0
              ? <span className="red">{fmtAUD(data.money.overdue)} overdue · {data.money.overdueCount} invoice{data.money.overdueCount !== 1 ? "s" : ""}</span>
              : "Nothing overdue"}
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Received this month</div>
          <div className="kpi-value green">{fmtAUD(data.money.receivedThisMonth)}</div>
          <div className="kpi-foot">{data.money.paymentsThisMonth} payment{data.money.paymentsThisMonth !== 1 ? "s" : ""}</div>
        </div>
        <Link href="/loans" className="kpi">
          <div className="kpi-label">Samples out</div>
          <div className="kpi-value">{data.loansOut}</div>
          <div className="kpi-foot">on loan to customers</div>
        </Link>
      </div>

      {/* ── Pipeline ───────────────────────────────────────── */}
      <section className="card">
        <div className="card-head">
          <h2>Job pipeline</h2>
          <span className="card-note">Open jobs by their latest milestone · {data.completed} completed</span>
        </div>
        <div className="pipeline">
          {STAGES.map((s, i) => {
            const n = data.stages[s.key];
            return (
              <div key={s.key} className="stage">
                <div className="stage-top">
                  <span className="stage-num">{i + 1}</span>
                  <span className="stage-label">{s.label}</span>
                </div>
                <div className="stage-count">{n}</div>
                <div className="stage-bar"><span style={{ width: `${(n / stageMax) * 100}%` }} /></div>
                <div className="stage-hint">{s.hint}</div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="cols">
        {/* ── Needs attention ──────────────────────────────── */}
        <section className="card">
          <div className="card-head">
            <h2>Needs attention</h2>
            {data.attentionTotal > data.attention.length &&
              <span className="card-note">Showing {data.attention.length} of {data.attentionTotal}</span>}
          </div>
          {data.attention.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">✓</div>
              All caught up. Overdue invoices, quotes waiting on a deposit and late samples will show here.
            </div>
          ) : (
            <ul className="list">
              {data.attention.map((a, i) => {
                const st = ATTENTION_STYLES[a.kind];
                const href = a.kind === "loan" ? "/loans"
                  : a.kind === "invoice" ? `/jobs/${a.job?.id}/billing`
                  : `/jobs/${a.job?.id}`;
                return (
                  <li key={i}>
                    <Link href={href} className="row">
                      <span className="row-icon" style={{ background: st.bg, color: st.color }}>{st.icon}</span>
                      <span className="row-main">
                        <span className="row-title">{a.label}</span>
                        <span className="row-sub">
                          {a.kind === "loan" ? a.loanedTo : (a.job?.customer?.name || a.job?.title)}
                          {a.job && <> · #{a.job.id}</>}
                        </span>
                      </span>
                      <span className="row-side">
                        {a.amount != null && a.amount > 0 && <span className="row-amt">{fmtAUD(a.amount)}</span>}
                        <span className="row-days" style={{ color: st.color }}>{daysText(a.days)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ── Coming up ────────────────────────────────────── */}
        <section className="card">
          <div className="card-head">
            <h2>Coming up</h2>
            <span className="card-note">Next 7 days</span>
          </div>
          {data.schedule.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">📅</div>
              No measures or installs booked this week. Add them from a job&apos;s Schedule tab.
            </div>
          ) : (
            <ul className="list">
              {data.schedule.map(e => (
                <li key={e.id}>
                  <Link href={`/jobs/${e.job.id}/schedule`} className="row">
                    <span className="date-chip">
                      <span>{fmtDay(e.date)}</span>
                      {e.time && <small>{e.time}</small>}
                    </span>
                    <span className="row-main">
                      <span className="row-title">
                        <span className="type-tag">{e.type}</span>
                        {e.job.customer?.name || e.job.title}
                      </span>
                      <span className="row-sub">
                        {[e.job.siteStreet, e.job.siteTown].filter(Boolean).join(", ") || e.details || `Job #${e.job.id}`}
                        {e.representative && <> · {e.representative}</>}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ── Recent jobs ────────────────────────────────────── */}
      <section className="card">
        <div className="card-head">
          <h2>Recent jobs</h2>
          <Link href="/jobs" className="card-link">View all {data.totalJobs} →</Link>
        </div>
        {data.recentJobs.length === 0 ? (
          <div className="empty">No jobs yet. <Link href="/new" className="card-link">Create your first job</Link></div>
        ) : (
          <ul className="list">
            {data.recentJobs.map(j => {
              const st = STATUS_STYLES[j.status || ""] || { bg: "#f3f4f6", color: "#374151", label: j.status || "—" };
              return (
                <li key={j.id}>
                  <Link href={`/jobs/${j.id}`} className="row">
                    <span className="row-id">#{j.id}</span>
                    <span className="row-main">
                      <span className="row-title">{j.title || "Untitled"}</span>
                      <span className="row-sub">{j.customer?.name || "No customer"}{j.shop && <> · {j.shop}</>}</span>
                    </span>
                    <span className="row-side">
                      <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                      <span className="row-amt">{fmtAUD(j.finalQuote || j.sellPrice || 0)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <style>{css}</style>
    </div>
  );
}

const css = `
  .dash { font-family: var(--font); padding: 28px 32px 48px; max-width: 1400px; margin: 0 auto; color: #0f172a; }
  .dash.center { display:flex; flex-direction:column; gap:12px; align-items:center; justify-content:center; height:50vh; }
  .muted { color:#94a3b8; }

  .head { display:flex; justify-content:space-between; align-items:flex-end; gap:16px; margin-bottom:22px; flex-wrap:wrap; }
  .eyebrow { font-size:12px; color:#94a3b8; letter-spacing:0.08em; text-transform:uppercase; font-weight:700; margin-bottom:6px; }
  .title { font-size:30px; font-weight:800; margin:0 0 4px; letter-spacing:-0.03em; }
  .sub { font-size:14px; color:#475569; }
  .sub b { color:#0f172a; }
  .head-actions { display:flex; gap:8px; }
  .btn-primary, .btn-ghost { display:inline-flex; align-items:center; text-decoration:none; border-radius:12px; padding:10px 16px; font-size:13.5px; font-weight:700; cursor:pointer; font-family:var(--font); transition:transform .15s ease, box-shadow .15s ease, background .15s ease; }
  .btn-primary { background:linear-gradient(135deg,#2563eb,#1d4ed8); color:#fff; border:none; box-shadow:0 14px 28px rgba(37,99,235,.22); }
  .btn-primary:hover { transform:translateY(-1px); }
  .btn-ghost { background:#fff; color:#334155; border:1px solid #e2e8f0; }
  .btn-ghost:hover { background:#f8fafc; }

  .kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; margin-bottom:16px; }
  .kpi { display:block; text-decoration:none; color:inherit; background:#fff; border:1px solid rgba(148,163,184,.22); border-radius:16px; padding:16px 18px; box-shadow:0 10px 28px rgba(15,23,42,.04); transition:border-color .15s ease, transform .15s ease; }
  a.kpi:hover { border-color:#bfdbfe; transform:translateY(-1px); }
  .kpi.warn { border-color:#fecaca; background:linear-gradient(135deg,#fff,#fff7f7); }
  .kpi-label { font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:#64748b; font-weight:700; }
  .kpi-value { margin-top:8px; font-size:28px; line-height:1; font-weight:800; letter-spacing:-0.04em; font-variant-numeric:tabular-nums; }
  .kpi-value.green { color:#15803d; }
  .kpi-foot { margin-top:8px; font-size:12.5px; color:#64748b; }
  .red { color:#b91c1c; font-weight:600; }

  .card { background:#fff; border:1px solid rgba(148,163,184,.22); border-radius:18px; box-shadow:0 18px 36px rgba(15,23,42,.05); margin-bottom:16px; overflow:hidden; }
  .card-head { display:flex; justify-content:space-between; align-items:baseline; gap:12px; padding:16px 18px 12px; border-bottom:1px solid #eef2f7; }
  .card-head h2 { font-size:14.5px; font-weight:800; margin:0; }
  .card-note { font-size:12px; color:#94a3b8; }
  .card-link { font-size:12.5px; font-weight:700; color:#1d4ed8; text-decoration:none; }
  .card-link:hover { text-decoration:underline; }

  .pipeline { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); }
  .stage { padding:16px 18px; border-right:1px solid #eef2f7; }
  .stage:last-child { border-right:none; }
  .stage-top { display:flex; align-items:center; gap:8px; }
  .stage-num { width:20px; height:20px; border-radius:50%; background:#eff6ff; color:#1d4ed8; font-size:11px; font-weight:800; display:inline-flex; align-items:center; justify-content:center; }
  .stage-label { font-size:12.5px; font-weight:700; color:#334155; }
  .stage-count { font-size:26px; font-weight:800; margin:10px 0 8px; letter-spacing:-0.03em; font-variant-numeric:tabular-nums; }
  .stage-bar { height:6px; background:#f1f5f9; border-radius:999px; overflow:hidden; }
  .stage-bar span { display:block; height:100%; background:linear-gradient(90deg,#60a5fa,#2563eb); border-radius:999px; transition:width .4s ease; }
  .stage-hint { margin-top:8px; font-size:11.5px; color:#94a3b8; }

  .cols { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:16px; }
  .cols .card { margin-bottom:16px; }

  .list { list-style:none; margin:0; padding:4px 0; }
  .row { display:flex; align-items:center; gap:12px; padding:10px 18px; text-decoration:none; color:inherit; transition:background .12s ease; }
  .row:hover { background:#f8fbff; }
  .row-icon { width:32px; height:32px; border-radius:10px; display:inline-flex; align-items:center; justify-content:center; font-size:14px; font-weight:800; flex-shrink:0; }
  .row-id { font-family:var(--mono); font-size:12px; color:#64748b; font-weight:700; width:40px; flex-shrink:0; }
  .row-main { display:flex; flex-direction:column; min-width:0; flex:1; }
  .row-title { font-size:13.5px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .row-sub { font-size:12px; color:#64748b; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .row-side { display:flex; align-items:center; gap:10px; flex-shrink:0; }
  .row-amt { font-family:var(--mono); font-size:12.5px; font-weight:700; color:#0f172a; }
  .row-days { font-size:12px; font-weight:700; min-width:52px; text-align:right; }
  .badge { padding:3px 9px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap; }
  .date-chip { display:flex; flex-direction:column; align-items:center; justify-content:center; min-width:78px; padding:6px 8px; border-radius:10px; background:#eff6ff; color:#1d4ed8; font-size:12px; font-weight:800; flex-shrink:0; }
  .date-chip small { font-size:11px; font-weight:600; color:#3b82f6; }
  .type-tag { display:inline-block; text-transform:capitalize; font-size:10.5px; font-weight:800; color:#475569; background:#f1f5f9; border-radius:6px; padding:2px 6px; margin-right:6px; vertical-align:1px; }

  .empty { padding:28px 18px; text-align:center; font-size:13px; color:#64748b; line-height:1.5; }
  .empty-icon { font-size:20px; margin-bottom:6px; color:#16a34a; }

  @media (max-width: 1000px) {
    .kpis { grid-template-columns:repeat(2,minmax(0,1fr)); }
    .pipeline { grid-template-columns:repeat(3,minmax(0,1fr)); }
    .stage:nth-child(3) { border-right:none; }
    .stage:nth-child(n+4) { border-top:1px solid #eef2f7; }
    .cols { grid-template-columns:1fr; }
  }
  @media (max-width: 600px) {
    .dash { padding:20px 16px 40px; }
    .kpis { grid-template-columns:1fr 1fr; gap:10px; }
    .kpi-value { font-size:22px; }
    .pipeline { grid-template-columns:1fr 1fr; }
    .stage { border-right:none !important; border-top:1px solid #eef2f7; }
    .row-amt { display:none; }
  }
`;
