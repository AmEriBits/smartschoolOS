"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";

type Plan = { id: string; name: string; code: string; description: string | null; amountKobo: number; interval: "MONTHLY" | "ANNUAL"; isActive: boolean };
type School = { id: string; name: string; slug: string; organisation: { name: string }; platformSubscription: { id: string; status: string; plan: Plan } | null };
type Invoice = { id: string; reference: string; description: string; amountKobo: number; dueAt: string; status: "OPEN" | "PAID" | "VOID"; school: { id: string; name: string; slug: string } };
type Overview = { plans: Plan[]; schools: School[]; subscriptions: number; invoices: Invoice[] };
const money = (kobo: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(kobo / 100);

export function PlatformBillingPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("");
  const [interval, setInterval] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [schoolId, setSchoolId] = useState("");
  const [planId, setPlanId] = useState("");
  const [invoiceSchoolId, setInvoiceSchoolId] = useState("");
  const [dueAt, setDueAt] = useState("");

  const reload = useCallback((token: string) => apiRequest<Overview>("/platform/billing", token, { cache: "no-store" }), []);
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { void Promise.resolve().then(() => setError("Authentication is unavailable.")); return; }
    void supabase.auth.getSession().then(({ data: current }) => setSession(current.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, current) => setSession(current));
    return () => listener.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session?.access_token) return;
    let active = true;
    void reload(session.access_token).then((result) => { if (active) setData(result); }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load billing."); });
    return () => { active = false; };
  }, [session, reload]);

  const submit = async (work: () => Promise<unknown>, message: string) => {
    if (!session) return;
    setBusy(true); setError(""); setNotice("");
    try { await work(); setData(await reload(session.access_token)); setNotice(message); }
    catch (e) { setError(e instanceof Error ? e.message : "The billing action failed."); }
    finally { setBusy(false); }
  };
  const createPlan = () => submit(() => apiRequest("/platform/billing/plans", session!.access_token, { method: "POST", body: JSON.stringify({ name, code, amountKobo: Math.round(Number(amount) * 100), interval }) }), "Plan created.");
  const assign = () => submit(() => apiRequest("/platform/billing/subscriptions", session!.access_token, { method: "POST", body: JSON.stringify({ schoolId, planId }) }), "School subscription saved.");
  const createInvoice = () => submit(() => apiRequest("/platform/billing/invoices", session!.access_token, { method: "POST", body: JSON.stringify({ schoolId: invoiceSchoolId, dueAt }) }), "Invoice created.");
  const reconcile = (id: string) => submit(() => apiRequest(`/platform/billing/invoices/${id}/reconcile`, session!.access_token, { method: "POST", body: JSON.stringify({}) }), "Invoice reconciled as paid.");

  return <main style={{ minHeight: "100vh", background: "#f2f8f8", color: "#073247", padding: "32px clamp(20px, 5vw, 72px) 72px" }}>
    <Link href="/" style={{ color: "#087c89", textDecoration: "none" }}>← Platform console</Link>
    <header style={{ margin: "28px 0 26px" }}><p style={{ letterSpacing: ".12em", fontWeight: 700, color: "#6a817d" }}>SMARTSCHOOLS PLATFORM</p><h1 style={{ fontSize: "clamp(32px, 5vw, 52px)", margin: "0 0 8px" }}>Billing</h1><p>Manage what schools pay SmartSchools to use the platform. Family fee collection stays in each school’s Fees &amp; payments workspace.</p></header>
    {error ? <p role="alert" style={{ color: "#a33" }}>{error}</p> : null}{notice ? <p role="status" style={{ color: "#087c65" }}>{notice}</p> : null}
    {!data ? <p>Loading platform billing…</p> : <>
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 20 }}>
        <article style={card}><h2>Create a plan</h2><p>Set the recurring platform subscription price.</p><label style={label}>Plan name<input style={input} value={name} onChange={e => setName(e.target.value)} placeholder="Standard" /></label><label style={label}>Plan code<input style={input} value={code} onChange={e => setCode(e.target.value.toLowerCase())} placeholder="standard" /></label><label style={label}>Price (NGN)<input style={input} type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} /></label><label style={label}>Billing interval<select style={input} value={interval} onChange={e => setInterval(e.target.value as "MONTHLY" | "ANNUAL")}><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option></select></label><button style={button} disabled={busy || !name || !code || amount === ""} onClick={() => void createPlan()}>Create plan</button></article>
        <article style={card}><h2>Assign a school</h2><p>Give a school a platform plan. This does not create a family fee charge.</p><label style={label}>School<select style={input} value={schoolId} onChange={e => setSchoolId(e.target.value)}><option value="">Select school</option>{data.schools.map(s => <option value={s.id} key={s.id}>{s.name} · {s.organisation.name}</option>)}</select></label><label style={label}>Active plan<select style={input} value={planId} onChange={e => setPlanId(e.target.value)}><option value="">Select plan</option>{data.plans.filter(p => p.isActive).map(p => <option value={p.id} key={p.id}>{p.name} · {money(p.amountKobo)} / {p.interval.toLowerCase()}</option>)}</select></label><button style={button} disabled={busy || !schoolId || !planId} onClick={() => void assign()}>Save subscription</button></article>
        <article style={card}><h2>Create an invoice</h2><p>Invoice the selected school at its assigned plan price.</p><label style={label}>Subscribed school<select style={input} value={invoiceSchoolId} onChange={e => setInvoiceSchoolId(e.target.value)}><option value="">Select school</option>{data.schools.filter(s => s.platformSubscription).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label><label style={label}>Due date<input style={input} type="date" value={dueAt} onChange={e => setDueAt(e.target.value)} /></label><button style={button} disabled={busy || !invoiceSchoolId || !dueAt} onClick={() => void createInvoice()}>Create invoice</button></article>
      </section>
      <section style={{ ...card, marginTop: 22 }}><div style={{ display: "flex", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}><div><h2>Schools &amp; subscriptions</h2><p>{data.subscriptions} active subscriptions</p></div></div><div style={{ overflowX: "auto" }}><table style={table}><thead><tr><th>School</th><th>Organisation</th><th>Plan</th><th>Status</th></tr></thead><tbody>{data.schools.map(s => <tr key={s.id}><td>{s.name}</td><td>{s.organisation.name}</td><td>{s.platformSubscription ? `${s.platformSubscription.plan.name} · ${money(s.platformSubscription.plan.amountKobo)}/${s.platformSubscription.plan.interval.toLowerCase()}` : "No plan assigned"}</td><td>{s.platformSubscription?.status ?? "—"}</td></tr>)}</tbody></table></div></section>
      <section style={{ ...card, marginTop: 22 }}><h2>Platform invoices</h2><p>Payments recorded here pay SmartSchools for platform access.</p><div style={{ overflowX: "auto" }}><table style={table}><thead><tr><th>School</th><th>Invoice</th><th>Amount</th><th>Due</th><th>Status</th><th /></tr></thead><tbody>{data.invoices.map(i => <tr key={i.id}><td>{i.school.name}</td><td>{i.reference}<br />{i.description}</td><td>{money(i.amountKobo)}</td><td>{new Date(i.dueAt).toLocaleDateString()}</td><td>{i.status}</td><td>{i.status === "OPEN" ? <button style={smallButton} disabled={busy} onClick={() => void reconcile(i.id)}>Record payment</button> : null}</td></tr>)}</tbody></table>{data.invoices.length === 0 ? <p>No platform invoices yet.</p> : null}</div></section>
      <section style={{ ...card, marginTop: 22 }}><h2>Plans</h2>{data.plans.length === 0 ? <p>No plans created yet.</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>{data.plans.map(p => <div key={p.id} style={{ border: "1px solid #dce7e5", borderRadius: 12, padding: 16 }}><strong>{p.name}</strong><p>{money(p.amountKobo)} / {p.interval.toLowerCase()}</p><small>{p.isActive ? "Active" : "Archived"}</small><button style={{ ...smallButton, display: "block", marginTop: 12 }} disabled={busy} onClick={() => void submit(() => apiRequest(`/platform/billing/plans/${p.id}`, session!.access_token, { method: "PATCH", body: JSON.stringify({ isActive: !p.isActive }) }), p.isActive ? "Plan archived." : "Plan activated.")}>{p.isActive ? "Archive" : "Activate"}</button></div>)}</div>}</section>
    </>}
  </main>;
}

const card: React.CSSProperties = { background: "#fffefa", border: "1px solid #dce7df", borderRadius: 16, padding: 24 };
const label: React.CSSProperties = { display: "block", margin: "14px 0", fontWeight: 600 };
const input: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", marginTop: 7, border: "1px solid #cbdcde", borderRadius: 9, background: "white", padding: "12px 14px", color: "#183e47", font: "inherit" };
const button: React.CSSProperties = { border: 0, borderRadius: 9, background: "#063447", color: "white", padding: "12px 16px", font: "inherit", fontWeight: 650, cursor: "pointer" };
const smallButton: React.CSSProperties = { border: "1px solid #cbdcde", borderRadius: 8, background: "white", color: "#087c89", padding: "8px 12px", font: "inherit", cursor: "pointer" };
const table: React.CSSProperties = { width: "100%", borderCollapse: "collapse", marginTop: 12 };
