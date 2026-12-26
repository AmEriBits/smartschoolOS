"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { markFormSaved } from "@smartschools/ui/home-navigation-guard";
import { apiRequest } from "@/lib/api";

type Placement = {
  id: string; kind: "TEMPORARY" | "SHARED"; status: "PENDING" | "APPROVED" | "REJECTED";
  startsAt: string; endsAt: string | null; cancelledAt: string | null; reason: string; reviewNote: string | null;
  teacher?: { email: string; school: { name: string } };
  offering?: { subject: { name: string }; classArm: { name: string; grade: { name: string } } };
};

export function IncomingTeacherPlacements({ slug, token }: { slug: string; token: string }) {
  const [entries, setEntries] = useState<Placement[]>([]);
  const [review, setReview] = useState<{ id: string; action: "approve" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/schools/${encodeURIComponent(slug)}/incoming-teacher-placements`;
  const load = useCallback(() => apiRequest<Placement[]>(base, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }), [base, token]);
  useEffect(() => {
    let active = true;
    void load().then((rows) => { if (active) setEntries(rows); }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not load placements.");
    });
    return () => { active = false; };
  }, [load]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!review) return;
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/${review.id}/${review.action}`, {
        method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ note }),
      });
      markFormSaved(form);
      setEntries(await load()); setReview(null); setNote("");
      setMessage(review.action === "approve" ? "Placement approved." : "Placement declined.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not review placement."); }
    finally { setBusy(false); }
  }
  return <CollapsibleSection className="setup-card" label="incoming teaching placements"
    heading={<div className="setup-card-heading"><span>↗</span><div><h2>Incoming teaching placements</h2><p>Review shared teachers and temporary cover.</p></div></div>}>
    {message ? <p role="status">{message}</p> : null}
    {entries.length ? <ul className="people-record-list">{entries.map((entry) => <li key={entry.id}>
      <strong>{entry.teacher?.email ?? "Teacher"} · {entry.kind === "SHARED" ? "Shared" : "Temporary"}</strong>
      <span>From {entry.teacher?.school.name} · {entry.offering?.subject.name} {entry.offering?.classArm.grade.name} {entry.offering?.classArm.name}</span>
      <span>{entry.startsAt.slice(0, 10)} – {entry.endsAt?.slice(0, 10) ?? "Ongoing"} · {entry.cancelledAt ? "Cancelled" : entry.status}</span>
      <small>{entry.reason}</small>
      {entry.reviewNote ? <small>Review · {entry.reviewNote}</small> : null}
      {entry.status === "PENDING" && !entry.cancelledAt ? review?.id === entry.id ?
        <form onSubmit={(event) => void submit(event)}>
          <label>Review note<textarea required minLength={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
          <button className="setup-button" disabled={busy}>Confirm {review.action}</button>
          <button type="button" disabled={busy} onClick={() => { setReview(null); setNote(""); }}>Cancel</button>
        </form> : <div>
          <button type="button" onClick={() => { setReview({ id: entry.id, action: "approve" }); setNote(""); }}>Approve</button>
          <button type="button" onClick={() => { setReview({ id: entry.id, action: "reject" }); setNote(""); }}>Decline</button>
        </div> : null}
    </li>)}</ul> : <p>No teaching placements to review.</p>}
  </CollapsibleSection>;
}
