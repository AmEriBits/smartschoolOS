"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { markFormSaved } from "@smartschools/ui/home-navigation-guard";
import { apiRequest } from "@/lib/api";
import { transferPersonName, type Transfer } from "@/features/organisations/organisation-transfer-panel";

type Destination = { id: string; name: string; classArms: {
  id: string; name: string; grade: { name: string }; campus: { name: string }; academicYear: { name: string };
}[] };
type Person = { id: string; firstName: string; lastName: string; enrollments: { status: string }[] };

export function OutgoingTransfers({ slug, schoolId, token, students, teachers }: {
  slug: string; schoolId: string; token: string; students: Person[]; teachers: { id: string; email: string; status: string }[];
}) {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [outgoing, setOutgoing] = useState<Transfer[]>([]);
  const [kind, setKind] = useState<"STUDENT" | "TEACHER">("STUDENT");
  const [person, setPerson] = useState("");
  const [target, setTarget] = useState("");
  const [classId, setClassId] = useState("");
  const [effective, setEffective] = useState("");
  const [terms, setTerms] = useState("");
  const [reason, setReason] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/schools/${encodeURIComponent(slug)}/outgoing-transfers`;
  const headers = { Authorization: `Bearer ${token}` };
  const load = useCallback(() => apiRequest<{ destinations: Destination[]; outgoing: Transfer[] }>(`${base}/options`, {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
  }), [base, token]);
  useEffect(() => {
    let active = true;
    void load().then((data) => { if (active) { setDestinations(data.destinations); setOutgoing(data.outgoing); } })
      .catch((issue: unknown) => { if (active) setMessage(issue instanceof Error ? issue.message : "Could not load transfers."); });
    return () => { active = false; };
  }, [load]);
  async function refresh() {
    const data = await load(); setDestinations(data.destinations); setOutgoing(data.outgoing);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; setBusy(true); setMessage("");
    try {
      await apiRequest(base, { method: "POST", headers, body: JSON.stringify({
        kind, sourceSchoolId: schoolId, targetSchoolId: target, reason, agreementTerms: terms,
        effectiveAt: new Date(effective).toISOString(), sourceAgreementAccepted: agreed,
        ...(kind === "STUDENT" ? { sourceStudentId: person, ...(classId ? { targetClassArmId: classId } : {}) } : { sourceTeacherMembershipId: person }),
      }) });
      markFormSaved(form);
      setPerson(""); setReason(""); setTerms(""); setEffective(""); setAgreed(false); setClassId("");
      setMessage("Transfer proposed for receiving-school review."); await refresh();
    } catch (issue) { setMessage(issue instanceof Error ? issue.message : "Could not propose transfer."); }
    finally { setBusy(false); }
  }
  async function cancel(id: string) {
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/${id}/cancel`, { method: "POST", headers });
      setMessage("Transfer cancelled."); await refresh();
    } catch (issue) { setMessage(issue instanceof Error ? issue.message : "Could not cancel transfer."); }
    finally { setBusy(false); }
  }
  async function notify(id: string) {
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/${id}/notify-guardians`, { method: "POST", headers });
      setMessage("Family notice published."); await refresh();
    } catch (issue) { setMessage(issue instanceof Error ? issue.message : "Could not notify guardians."); }
    finally { setBusy(false); }
  }
  return <CollapsibleSection className="setup-card" label="outgoing transfers"
    heading={<div className="setup-card-heading"><span>↗</span><div><h2>Outgoing school transfers</h2><p>Propose a dated transfer and record the source agreement.</p></div></div>}>
    {message ? <p role="status">{message}</p> : null}
    <p>Historical academic records remain at the source school. Active guardian links carry to the receiving school when a student moves.</p>
    <form onSubmit={(e) => void submit(e)}>
      <label>Transfer type<DropdownSelect value={kind} onValueChange={(v) => { setKind(v as typeof kind); setPerson(""); }}>
        <option value="STUDENT">Student</option><option value="TEACHER">Teacher</option>
      </DropdownSelect></label>
      <label>Person<DropdownSelect value={person} onValueChange={setPerson} required>
        <option value="" disabled>Select person</option>
        {kind === "STUDENT" ? students.filter((s) => s.enrollments.some((e) => e.status === "ACTIVE")).map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>)
          : teachers.filter((t) => t.status === "ACTIVE").map((t) => <option key={t.id} value={t.id}>{t.email}</option>)}
      </DropdownSelect></label>
      <label>Receiving school<DropdownSelect value={target} onValueChange={(v) => { setTarget(v); setClassId(""); }} required>
        <option value="" disabled>Select school</option>
        {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </DropdownSelect></label>
      {kind === "STUDENT" ? <label>Destination class<DropdownSelect value={classId} onValueChange={setClassId}>
        <option value="">Receiving school assigns class</option>
        {destinations.find((d) => d.id === target)?.classArms.map((c) => <option key={c.id} value={c.id}>{c.grade.name} {c.name} · {c.campus.name} · {c.academicYear.name}</option>)}
      </DropdownSelect></label> : null}
      <label>Effective date (UTC)<input type="date" value={effective} onChange={(e) => setEffective(e.target.value)} required /></label>
      <label>Reason<textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={8} maxLength={500} required /></label>
      <label>Transfer agreement<textarea value={terms} onChange={(e) => setTerms(e.target.value)} minLength={20} maxLength={2000} required /></label>
      <label><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required /> I agree to these terms for the source school.</label>
      <button className="setup-button" disabled={busy || !person || !target} type="submit">Propose transfer</button>
    </form>
    <h3>Outgoing history</h3>
    <ul className="people-record-list">{outgoing.map((item) => <li key={item.id}>
      <strong>{transferPersonName(item)} → {item.targetSchool.name}</strong>
      <span>{item.status} · {item.effectiveAt?.slice(0, 10) ?? "Legacy"} {item.executedAt ? "· Completed" : ""}</span>
      {item.executionError ? <span role="alert">{item.executionError}</span> : null}
      {item.status === "PENDING" || (item.status === "ACCEPTED" && !item.executedAt) ? <button type="button" disabled={busy} onClick={() => void cancel(item.id)}>Cancel transfer</button> : null}
      {item.kind === "STUDENT" && item.status === "PENDING" && !item.guardianNotifiedAt ? <button type="button" disabled={busy} onClick={() => void notify(item.id)}>Notify guardians</button> : null}
    </li>)}</ul>
  </CollapsibleSection>;
}
