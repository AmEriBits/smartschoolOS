"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useWorkspaceSession } from "@/lib/use-workspace-session";

type Billing = { school: { name: string; slug: string }; subscription: null | { status: string; plan: { name: string; description: string | null; amountKobo: number; interval: string } }; invoices: { id: string; reference: string; description: string; amountKobo: number; dueAt: string; status: string; payments: { reference: string; method: string; status: string; paidAt: string }[] }[] };
const money = (kobo: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(kobo / 100);

export function SchoolPlatformBilling({ slug }: { slug: string }) {
  const [session] = useWorkspaceSession();
  const token = session?.access_token ?? "";
  const [data, setData] = useState<Billing | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!token) return;
    let active = true;
    void (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const reference = params.get("reference");
        if (reference) {
          const result = await apiRequest<{ status: string }>(`/schools/${encodeURIComponent(slug)}/platform-billing/paystack/verify`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ reference }) });
          if (active) setNotice(result.status === "CONFIRMED" ? "SmartSchools subscription payment confirmed." : "Payment is still awaiting provider confirmation. Refresh shortly.");
          params.delete("reference"); params.delete("trxref");
          window.history.replaceState({}, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
        }
        const result = await apiRequest<Billing>(`/schools/${encodeURIComponent(slug)}/platform-billing`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (active) setData(result);
      } catch (e) { if (active) setError(e instanceof Error ? e.message : "Could not load SmartSchools billing."); }
    })();
    return () => { active = false; };
  }, [refresh, slug, token]);
  async function pay(invoiceId: string) {
    setBusy(invoiceId); setError("");
    try {
      const result = await apiRequest<{ authorizationUrl: string }>(`/schools/${encodeURIComponent(slug)}/platform-billing/invoices/${invoiceId}/paystack/initialize`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: "{}" });
      window.location.assign(result.authorizationUrl);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open checkout."); setBusy(""); }
  }
  return <main className="student-workspace"><div className="student-content"><section className="student-welcome"><p className="student-eyebrow">SCHOOL ADMIN · SMARTSCHOOLS PLATFORM</p><h1>Subscription & billing</h1><p>This covers your school’s use of SmartSchools. It is separate from fees you collect from families.</p></section>{error ? <p className="fees-alert" role="alert">{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}<button className="fees-refresh" type="button" onClick={() => setRefresh(n => n + 1)}>Refresh billing</button>{!data ? <p role="status">Loading subscription…</p> : <><section className="student-class-card"><h2>Current plan</h2>{data.subscription ? <><strong>{data.subscription.plan.name}</strong><p>{data.subscription.plan.description || "SmartSchools platform subscription"}</p><p>{money(data.subscription.plan.amountKobo)} / {data.subscription.plan.interval.toLowerCase()} · {data.subscription.status.toLowerCase()}</p></> : <p>No platform plan has been assigned to this school yet. Contact SmartSchools support for subscription details.</p>}</section><section className="student-class-card"><h2>Invoices & payment history</h2>{!data.invoices.length ? <p>No SmartSchools platform invoices yet.</p> : data.invoices.map(invoice => <article className="progress-student" key={invoice.id}><div className="fees-row"><span><strong>{invoice.description}</strong><small>{invoice.reference} · Due {new Date(invoice.dueAt).toLocaleDateString()}</small></span><span className="fees-family-actions"><strong>{money(invoice.amountKobo)} · {invoice.status.toLowerCase()}</strong>{invoice.status === "OPEN" ? <button disabled={busy === invoice.id} onClick={() => void pay(invoice.id)}>{busy === invoice.id ? "Opening checkout…" : "Pay with Paystack"}</button> : null}</span></div>{invoice.payments.length ? <small>{invoice.payments.map(p => `${p.method.toLowerCase()} · ${p.status.toLowerCase()} · ${p.reference}`).join("; ")}</small> : null}</article>)}</section></>}</div></main>;
}
