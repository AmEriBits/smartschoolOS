"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";

type Receipt = { readAt: string | null; acknowledgedAt: string | null; appealAt: string | null; appealResponse: string | null };
type Message = { id: string; disciplineId: string | null; title: string; message: string; kind: string; createdAt: string;
  student: { firstName: string; lastName: string }; receipt: Receipt | null };
type Inbox = { messages: Message[]; nextCursor: string | null; unread: number };

export function FamilyInbox({ token }: { token: string }) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [appealing, setAppealing] = useState<string | null>(null);
  const [statement, setStatement] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const headers = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);
  useEffect(() => {
    let active = true;
    void apiRequest<Inbox>("/parent/inbox", { headers: headers(), cache: "no-store" })
      .then((data) => { if (active) setInbox(data); })
      .catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : "Could not load inbox."); });
    return () => { active = false; };
  }, [headers]);
  async function respond(id: string, action: "read" | "acknowledge" | "appeal") {
    setBusy(true); setMessage("");
    try {
      const receipt = await apiRequest<Receipt>(`/parent/inbox/${id}/${action}`, {
        method: "POST", headers: headers(), ...(action === "appeal" ? { body: JSON.stringify({ statement }) } : {}),
      });
      setInbox((previous) => previous ? { ...previous, unread: Math.max(0, previous.unread - (previous.messages.find((m) => m.id === id)?.receipt?.readAt ? 0 : 1)),
        messages: previous.messages.map((m) => m.id === id ? { ...m, receipt } : m) } : previous);
      if (action === "appeal") { setAppealing(null); setStatement(""); setMessage("Appeal submitted to the school."); }
      if (action === "acknowledge") setMessage("Acknowledgement recorded.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update message."); }
    finally { setBusy(false); }
  }
  async function more() {
    if (!inbox?.nextCursor) return;
    setBusy(true);
    try {
      const next = await apiRequest<Inbox>(`/parent/inbox?cursor=${encodeURIComponent(inbox.nextCursor)}`, { headers: headers(), cache: "no-store" });
      setInbox((previous) => previous ? { ...next, messages: [...previous.messages, ...next.messages] } : next);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load more messages."); }
    finally { setBusy(false); }
  }
  function appeal(event: FormEvent<HTMLFormElement>, id: string) { event.preventDefault(); void respond(id, "appeal"); }
  return <section className="student-empty-state" aria-label="Family notification inbox">
    <h2>Notification inbox {inbox ? `· ${inbox.unread} unread` : ""}</h2>
    <p>School updates for your linked children. Acknowledgement confirms receipt only.</p>
    {message ? <p role="status">{message}</p> : null}
    {inbox?.messages.length ? <ul className="student-shared-work-list">{inbox.messages.map((item) => <li key={item.id}>
      <div><strong>{item.title}</strong><p>{item.student.firstName} {item.student.lastName} · {new Date(item.createdAt).toLocaleDateString()} · {item.receipt?.readAt ? "Read" : "Unread"}</p>
        <button className="student-secondary-button" disabled={busy} type="button" onClick={() => {
          if (opened === item.id) setOpened(null);
          else { setOpened(item.id); if (!item.receipt?.readAt) void respond(item.id, "read"); }
        }}>{opened === item.id ? "Close" : "Open message"}</button>
        {opened === item.id ? <div>
          <p>{item.message}</p>
          {item.receipt?.acknowledgedAt ? <p>Acknowledged</p> : <button className="student-secondary-button" disabled={busy} type="button" onClick={() => void respond(item.id, "acknowledge")}>Acknowledge receipt</button>}
          {item.receipt?.appealAt ? <p>Appeal {item.receipt.appealResponse ? `answered · ${item.receipt.appealResponse}` : "awaiting school response"}</p> :
            item.disciplineId ? <p>For a formal discipline appeal, use the child’s discipline decisions below.</p> :
            appealing === item.id ? <form onSubmit={(event) => appeal(event, item.id)}>
              <label>Appeal statement<textarea required minLength={8} maxLength={2000} value={statement} onChange={(event) => setStatement(event.target.value)} /></label>
              <button disabled={busy}>Submit appeal</button><button type="button" onClick={() => { setAppealing(null); setStatement(""); }}>Cancel</button>
            </form> : <button className="student-secondary-button" type="button" onClick={() => { setAppealing(item.id); setStatement(""); }}>Appeal update</button>}
        </div> : null}
      </div>
    </li>)}</ul> : inbox ? <p>No notifications yet.</p> : <p>Loading inbox…</p>}
    {inbox?.nextCursor ? <button className="student-secondary-button" disabled={busy} type="button" onClick={() => void more()}>Load older messages</button> : null}
  </section>;
}
