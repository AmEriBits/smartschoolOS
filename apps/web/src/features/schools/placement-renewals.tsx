"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { apiRequest } from "@/lib/api";

type Offering = { id: string; subject: { name: string }; classArm: { name: string; grade: { name: string } }; term: { name: string; startsOn: string } };
type Source = { id: string; current: Offering; targets: Offering[] };
type Rule = { id: string; sourcePlacementId: string; targetOfferingId: string; dueAt: string; generatedPlacementId: string | null; cancelledAt: string | null; lastError: string | null };
type Options = { sources: Source[]; rules: Rule[] };

export function PlacementRenewals({ slug, token }: { slug: string; token: string }) {
  const [data, setData] = useState<Options | null>(null);
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/schools/${encodeURIComponent(slug)}/placement-renewals`;
  const headers = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const load = useCallback(() => apiRequest<Options>(base, { headers: headers(), cache: "no-store" }), [base, headers]);
  useEffect(() => {
    let active = true;
    void load().then(result => { if (active) setData(result); })
      .catch((e: unknown) => { if (active) setMessage(e instanceof Error ? e.message : "Could not load renewals."); });
    return () => { active = false; };
  }, [load]);
  async function schedule(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      await apiRequest(base, { method: "POST", headers: headers(), body: JSON.stringify({ sourcePlacementId: source, targetOfferingId: target }) });
      setData(await load()); setSource(""); setTarget(""); setMessage("Renewal scheduled. The receiving school will review the generated placement.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not schedule renewal."); } finally { setBusy(false); }
  }
  async function cancel(id: string) {
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/${id}/cancel`, { method: "POST", headers: headers() });
      setData(await load()); setMessage("Renewal cancelled.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not cancel renewal."); } finally { setBusy(false); }
  }
  const selected = data?.sources.find(s => s.id === source);
  return <CollapsibleSection className="setup-card" label="next-term placement renewals"
    heading={<div className="setup-card-heading"><span>↻</span><div><h2>Next-term renewals</h2><p>Schedule a new placement request for a matching future offering.</p></div></div>}>
    {message ? <p role="status">{message}</p> : null}
    <p>Requests are generated up to seven days before the next term and still require placement approval.</p>
    <form onSubmit={e => void schedule(e)}>
      <label>Current placement<select required value={source} onChange={e => { setSource(e.target.value); setTarget(""); }}>
        <option value="">Select placement</option>{data?.sources.map(s => <option key={s.id} value={s.id}>
          {s.current.subject.name} · {s.current.classArm.grade.name} {s.current.classArm.name} · {s.current.term.name}</option>)}</select></label>
      <label>Next offering<select required value={target} onChange={e => setTarget(e.target.value)}><option value="">Select offering</option>
        {selected?.targets.map(t => <option key={t.id} value={t.id}>{t.subject.name} · {t.classArm.grade.name} {t.classArm.name} · {t.term.name} · {t.term.startsOn.slice(0, 10)}</option>)}</select></label>
      <button className="setup-button" disabled={busy || !source || !target}>Schedule renewal</button>
    </form>
    {data?.rules.length ? <ul className="people-record-list">{data.rules.map(r => <li key={r.id}>
      <span>Due {r.dueAt.slice(0, 10)} · {r.cancelledAt ? "Cancelled" : r.generatedPlacementId ? "Request generated" : "Scheduled"}</span>
      {r.lastError ? <span>{r.lastError}</span> : null}
      {!r.cancelledAt && !r.generatedPlacementId ? <button type="button" disabled={busy} onClick={() => void cancel(r.id)}>Cancel</button> : null}
    </li>)}</ul> : null}
  </CollapsibleSection>;
}
