"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { markFormSaved } from "@smartschools/ui/home-navigation-guard";
import { apiRequest } from "@/lib/api";

type Options = {
  teachers: { id: string; email: string; schoolId: string; school: { name: string } }[];
  offerings: { id: string; schoolId: string; school: { name: string }; subject: { name: string }; classArm: { name: string; grade: { name: string } }; term: { name: string } }[];
  placements: { id: string; startsAt: string; endsAt: string | null; kind: "TEMPORARY" | "SHARED"; status: "PENDING" | "APPROVED" | "REJECTED"; reviewNote: string | null; teacher?: { email: string }; offering?: { subject: { name: string } }; cancelledAt: string | null; school: { name: string }; assignment: { teacher: { email: string }; subjectOffering: { subject: { name: string } } } | null }[];
};

export function TeacherPlacementsPanel({ slug, token }: { slug: string; token: string }) {
  const [data, setData] = useState<Options | null>(null);
  const [teacherId, setTeacher] = useState("");
  const [offeringId, setOffering] = useState("");
  const [kind, setKind] = useState<"TEMPORARY" | "SHARED">("TEMPORARY");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/organisations/${encodeURIComponent(slug)}/teacher-placements`;
  const load = useCallback(() => apiRequest<Options>(base, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }), [base, token]);
  useEffect(() => {
    let active = true;
    void load().then((result) => { if (active) setData(result); }).catch((issue: unknown) => { if (active) setMessage(issue instanceof Error ? issue.message : "Could not load placements."); });
    return () => { active = false; };
  }, [load]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; setBusy(true); setMessage("");
    try {
      await apiRequest(base, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({
        teacherId, offeringId, kind, startsAt: new Date(`${start}T00:00:00Z`).toISOString(), ...(kind === "TEMPORARY" ? { endsAt: new Date(`${end}T23:59:59.999Z`).toISOString() } : {}), reason,
      }) });
      markFormSaved(form);
      setData(await load()); setReason(""); setMessage("Placement submitted for receiving-school approval.");
    } catch (issue) { setMessage(issue instanceof Error ? issue.message : "Could not schedule placement."); }
    finally { setBusy(false); }
  }
  async function cancel(id: string) {
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/${id}/cancel`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      setData(await load()); setMessage("Placement cancelled.");
    } catch (issue) { setMessage(issue instanceof Error ? issue.message : "Could not cancel placement."); }
    finally { setBusy(false); }
  }
  const teacher = data?.teachers.find((item) => item.id === teacherId);
  return <CollapsibleSection className="organisation-management-card" label="teaching placements"
    heading={<><span className="eyebrow">PEOPLE MOVEMENT</span><h2>Teaching placements</h2></>}>
    <p>Request temporary cover or ongoing shared teaching. The receiving school must approve before teaching begins. Dates use UTC.</p>
    {message ? <p role="status">{message}</p> : null}
    {data ? <>
      <form onSubmit={(event) => void submit(event)}>
        <label>Teacher<DropdownSelect value={teacherId} onValueChange={(id) => { setTeacher(id); setOffering(""); }} required>
          <option value="" disabled>Select teacher</option>
          {data.teachers.map((item) => <option key={item.id} value={item.id}>{item.email} · {item.school.name}</option>)}
        </DropdownSelect></label>
        <label>Subject offering<DropdownSelect value={offeringId} onValueChange={setOffering} required>
          <option value="" disabled>Select destination offering</option>
          {data.offerings.filter((item) => teacher && item.schoolId !== teacher.schoolId).map((item) => <option key={item.id} value={item.id}>{item.school.name} · {item.subject.name} · {item.classArm.grade.name} {item.classArm.name} · {item.term.name}</option>)}
        </DropdownSelect></label>
        <label>Placement type<DropdownSelect value={kind} onValueChange={(value) => setKind(value as "TEMPORARY" | "SHARED")}>
          <option value="TEMPORARY">Temporary placement</option><option value="SHARED">Shared teacher</option>
        </DropdownSelect></label>
        <label>Start date<input type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        {kind === "TEMPORARY" ? <label>Last day<input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} required /></label> : null}
        <label>Reason<textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={8} maxLength={500} required /></label>
        <button className="button button-dark" disabled={busy} type="submit">Request placement</button>
      </form>
      <h3>Placement history</h3>
      {data.placements.map((item) => <article className="organisation-grant-row" key={item.id}>
        <div><strong>{item.teacher?.email ?? item.assignment?.teacher.email ?? "Teacher"} · {item.kind === "SHARED" ? "Shared" : "Temporary"}</strong><span>{item.school.name} · {item.offering?.subject.name ?? item.assignment?.subjectOffering.subject.name ?? "Subject unavailable"}</span>{item.reviewNote ? <span>Review · {item.reviewNote}</span> : null}
          <span>{item.startsAt.slice(0, 10)} – {item.endsAt?.slice(0, 10) ?? "Ongoing"} · {item.cancelledAt ? "Cancelled" : item.status}</span></div>
        {!item.cancelledAt && item.status !== "REJECTED" && (!item.endsAt || new Date(item.endsAt) > new Date()) ? <button type="button" disabled={busy} onClick={() => void cancel(item.id)}>Cancel placement</button> : null}
      </article>)}
    </> : null}
  </CollapsibleSection>;
}
