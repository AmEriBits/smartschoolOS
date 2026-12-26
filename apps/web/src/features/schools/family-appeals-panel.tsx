"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { markFormSaved } from "@smartschools/ui/home-navigation-guard";
import { apiRequest } from "@/lib/api";

type Appeal = { id: string; appealStatement: string | null; appealAt: string | null; appealResponse: string | null;
  appealReviewedAt: string | null; update: { title: string; student: { firstName: string; lastName: string } } };

type SchoolMessage = { id: string; title: string; createdAt: string; student: { firstName: string; lastName: string };
  receipts: { readAt: string | null; acknowledgedAt: string | null }[] };

export function FamilyAppealsPanel({ slug, token }: { slug: string; token: string }) {
  const [messages, setMessages] = useState<SchoolMessage[]>([]);
  const [rows, setRows] = useState<Appeal[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [response, setResponse] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/schools/${encodeURIComponent(slug)}/family-appeals`;
  const load = useCallback(() => apiRequest<Appeal[]>(base, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }), [base, token]);
  useEffect(() => {
    let active = true;
    void load().then((data) => { if (active) setRows(data); }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not load appeals.");
    });
    void apiRequest<SchoolMessage[]>(`/schools/${encodeURIComponent(slug)}/family-messages`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    }).then((data) => { if (active) setMessages(data); }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not load message receipts.");
    });
    return () => { active = false; };
  }, [load, slug, token]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!selected) return;
    setBusy(true);
    try {
      await apiRequest(`${base}/${selected}/review`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ response }) });
      markFormSaved(form);
      setRows(await load()); setSelected(null); setResponse(""); setMessage("Response saved for the guardian.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save response."); }
    finally { setBusy(false); }
  }
  return <CollapsibleSection className="setup-card" label="family appeals"
    heading={<div className="setup-card-heading"><span>↗</span><div><h2>Family communication appeals</h2><p>Respond to appeals about school updates.</p></div></div>}>
    {message ? <p role="status">{message}</p> : null}
    <h3>Message receipts</h3>
    {messages.length ? <ul className="people-record-list">{messages.map((item) => <li key={item.id}>
      <strong>{item.student.firstName} {item.student.lastName} · {item.title}</strong>
      <span>{new Date(item.createdAt).toLocaleDateString()} · {item.receipts.filter((r) => r.readAt).length} read · {item.receipts.filter((r) => r.acknowledgedAt).length} acknowledged</span>
    </li>)}</ul> : <p>No family messages yet.</p>}
    <h3>Appeals</h3>
    {rows.length ? <ul className="people-record-list">{rows.map((row) => <li key={row.id}>
      <strong>{row.update.student.firstName} {row.update.student.lastName} · {row.update.title}</strong>
      <p>{row.appealStatement}</p>
      {row.appealReviewedAt ? <p>Answered · {row.appealResponse}</p> : selected === row.id ?
        <form onSubmit={(event) => void submit(event)}>
          <label>Response to guardian<textarea required minLength={8} maxLength={2000} value={response} onChange={(event) => setResponse(event.target.value)} /></label>
          <button disabled={busy}>Send response</button><button type="button" onClick={() => setSelected(null)}>Cancel</button>
        </form> : <button type="button" onClick={() => { setSelected(row.id); setResponse(""); }}>Review appeal</button>}
    </li>)}</ul> : <p>No communication appeals yet.</p>}
  </CollapsibleSection>;
}
