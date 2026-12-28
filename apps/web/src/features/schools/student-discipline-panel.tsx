"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { markFormSaved } from "@smartschools/ui/home-navigation-guard";
import { apiRequest } from "@/lib/api";

type Student = { id: string; firstName: string; lastName: string; enrollments: { status: string }[] };
type Kind = "WARNING" | "SUSPENSION" | "EXPULSION" | "WITHDRAWAL";
type Case = {
  id: string; kind: Kind; category: string | null; incidentAt: string | null; suspendedAt: string;
  endsAt: string | null; reviewDueAt: string | null; reinstatedAt: string | null;
  reviewedAt: string | null; reviewOutcome: string | null; reason: string; notice: string;
  student: { id: string; firstName: string; lastName: string };
  notification?: { recipients: number; sent: number; delivered?: number };
  appeals: { id: string; statement: string; status: string; createdAt: string }[];
};

export function StudentDisciplinePanel({ slug, token, students, onChanged }: {
  slug: string; token: string; students: Student[]; onChanged: () => void;
}) {
  const [cases, setCases] = useState<Case[]>([]);
  const [studentId, setStudentId] = useState("");
  const [kind, setKind] = useState<Kind>("SUSPENSION");
  const [category, setCategory] = useState("");
  const [incident, setIncident] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [due, setDue] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [reviewId, setReviewId] = useState("");
  const [reinstateId, setReinstateId] = useState("");
  const [reinstateReason, setReinstateReason] = useState("");
  const [outcome, setOutcome] = useState<"UPHELD" | "OVERTURNED">("UPHELD");
  const [notes, setNotes] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/schools/${encodeURIComponent(slug)}/discipline/cases`;
  const headers = { Authorization: `Bearer ${token}` };
  const load = useCallback(() => apiRequest<Case[]>(base, {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
  }), [base, token]);
  useEffect(() => {
    let active = true;
    void load().then((result) => { if (active) setCases(result); }).catch((issue: unknown) => {
      if (active) setError(issue instanceof Error ? issue.message : "Could not load cases.");
    });
    return () => { active = false; };
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; setBusy(true); setError(""); setMessage("");
    try {
      await apiRequest(base, { method: "POST", headers, body: JSON.stringify({
        studentId, kind, category, incidentAt: new Date(incident).toISOString(),
        startsAt: kind === "SUSPENSION" ? new Date(start).toISOString() : new Date().toISOString(),
        ...(kind === "SUSPENSION" ? { endsAt: new Date(end).toISOString() } : {}),
        ...(due ? { reviewDueAt: new Date(due).toISOString() } : {}), reason, notice,
      }) });
      markFormSaved(form);
      setCases(await load()); setMessage("Case recorded and family update queued.");
      setStudentId(""); setCategory(""); setReason(""); setNotice(""); setIncident(""); setStart(""); setEnd(""); setDue(""); onChanged();
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not record case."); }
    finally { setBusy(false); }
  }
  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; setBusy(true); setError(""); setMessage("");
    try {
      await apiRequest(`${base}/${reviewId}/review`, { method: "POST", headers, body: JSON.stringify({ outcome, notes, notice: reviewNotice }) });
      markFormSaved(form);
      setCases(await load()); setMessage("Review decision recorded."); setReviewId(""); setNotes(""); setReviewNotice(""); onChanged();
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not record review."); }
    finally { setBusy(false); }
  }
  async function reinstate(id: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      await apiRequest(`/schools/${encodeURIComponent(slug)}/people/students/${id}/discipline/reinstate`, {
        method: "POST", headers, body: JSON.stringify({ reason: reinstateReason }),
      });
      setCases(await load()); setMessage("Student reinstated."); setReinstateId(""); setReinstateReason(""); onChanged();
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not reinstate student."); }
    finally { setBusy(false); }
  }
  return <CollapsibleSection className="setup-card" label="student discipline"
    heading={<div className="setup-card-heading"><span>↺</span><div><h2>Student discipline and departures</h2><p>Record decisions, review appeals and maintain enrolment history.</p></div></div>}>
    {error ? <p role="alert">{error}</p> : null}{message ? <p role="status">{message}</p> : null}
    <form onSubmit={(event) => void create(event)}>
      <label>Student<DropdownSelect value={studentId} onValueChange={setStudentId} required>
        <option value="" disabled>Select a student</option>
        {students.filter((s) => s.enrollments.some((e) => e.status === "ACTIVE")).map((s) =>
          <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>)}
      </DropdownSelect></label>
      <label>Decision<DropdownSelect value={kind} onValueChange={(value) => setKind(value as Kind)}>
        <option value="WARNING">Warning</option><option value="SUSPENSION">Disciplinary suspension</option>
        <option value="EXPULSION">Expulsion</option><option value="WITHDRAWAL">Voluntary withdrawal</option>
      </DropdownSelect></label>
      <label>Incident category<input value={category} onChange={(e) => setCategory(e.target.value)} minLength={2} maxLength={80} required /></label>
      <label>Incident date and time<input type="datetime-local" value={incident} onChange={(e) => setIncident(e.target.value)} required /></label>
      {kind === "SUSPENSION" ? <>
        <label>Suspension starts<input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        <label>Suspension ends<input type="datetime-local" value={end} min={start} onChange={(e) => setEnd(e.target.value)} required /></label>
      </> : null}
      <label>Review due <small>Optional</small><input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      <label>Internal reason and supporting notes<textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={8} maxLength={2000} required /></label>
      <label>Message for the family<textarea value={notice} onChange={(e) => setNotice(e.target.value)} minLength={8} maxLength={1000} required /></label>
      <p>{kind === "EXPULSION" || kind === "WITHDRAWAL" ? "This ends active enrolment and student sign-in immediately." : "Suspensions preserve enrolment. Dates use your device’s local time."}</p>
      <button className="setup-button" type="submit" disabled={busy || !studentId}>Record decision</button>
    </form>
    <h3>Case history and reviews</h3>
    {cases.length ? <ul className="people-record-list">{cases.map((item) => <li key={item.id}>
      <strong>{item.student.firstName} {item.student.lastName} · {item.kind.toLowerCase()}</strong>
      <span>{item.category ?? "Legacy record"} · {new Date(item.suspendedAt).toLocaleString()}</span>
      {item.endsAt ? <span>Ends {new Date(item.endsAt).toLocaleString()}</span> : null}
      {item.reviewDueAt ? <span>Review due {new Date(item.reviewDueAt).toLocaleString()}</span> : null}
      <small>Internal notes · {item.reason}</small><span>Family notice · {item.notice}</span>
      {item.reviewedAt ? <span>Review · {item.reviewOutcome}</span> : null}
      {item.notification ? <span>Family email · {item.notification.sent}/{item.notification.recipients} accepted · {item.notification.delivered ?? 0} delivered</span> : null}
      {item.appeals.map((appeal) => <p key={appeal.id}>Appeal · {appeal.status} · {appeal.statement}</p>)}
      {!item.reviewedAt ? <button className="people-inline-button" type="button" onClick={() => setReviewId(item.id)}>Review decision</button> : null}
      {item.kind === "SUSPENSION" && !item.reinstatedAt ? <button className="people-inline-button" type="button" disabled={busy}
        onClick={() => setReinstateId(item.id)}>Reinstate early</button> : null}
      {reinstateId === item.id ? <form onSubmit={(event) => { event.preventDefault(); void reinstate(item.student.id); }}>
        <label>Reinstatement reason<textarea value={reinstateReason} onChange={(e) => setReinstateReason(e.target.value)} minLength={8} maxLength={500} required /></label>
        <button className="setup-button" disabled={busy} type="submit">Confirm reinstatement</button>
        <button className="people-inline-button" type="button" onClick={() => setReinstateId("")}>Cancel</button>
      </form> : null}
      {reviewId === item.id ? <form onSubmit={(event) => void review(event)}>
        <label>Outcome<DropdownSelect value={outcome} onValueChange={(value) => setOutcome(value as "UPHELD" | "OVERTURNED")}>
          <option value="UPHELD">Uphold</option><option value="OVERTURNED">Overturn</option>
        </DropdownSelect></label>
        <label>Internal review notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} minLength={8} maxLength={1000} required /></label>
        <label>Decision message for family<textarea value={reviewNotice} onChange={(e) => setReviewNotice(e.target.value)} minLength={8} maxLength={1000} required /></label>
        <button className="setup-button" disabled={busy} type="submit">Confirm review</button>
        <button className="people-inline-button" type="button" onClick={() => setReviewId("")}>Cancel</button>
      </form> : null}
    </li>)}</ul> : <p>No discipline cases recorded.</p>}
  </CollapsibleSection>;
}
