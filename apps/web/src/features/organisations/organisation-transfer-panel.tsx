"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { markFormSaved } from "@smartschools/ui/home-navigation-guard";
import { apiRequest } from "@/lib/api";

type School = {
  id: string; name: string; status: string;
  classArms: { id: string; name: string; grade: { name: string }; academicYear: { name: string }; campus: { name: string } }[];
};
type Options = {
  students: { id: string; schoolId: string; firstName: string; lastName: string }[];
  teachers: { id: string; schoolId: string; email: string }[];
};
export type Transfer = {
  id: string; kind: "STUDENT" | "TEACHER"; status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";
  reason: string; reviewNote: string | null; createdAt: string;
  effectiveAt: string | null; agreementTerms: string | null; guardianNotifiedAt: string | null;
  sourceAgreedAt: string | null; agreementAcceptedAt: string | null; executedAt: string | null; executionError: string | null;
  sourceSchool: { name: string }; targetSchool: { name: string };
  sourceStudent: { firstName: string; lastName: string } | null;
  sourceTeacher: { email: string } | null;
  targetClass: { name: string; grade: { name: string }; academicYear: { name: string } } | null;
};

export function transferPersonName(transfer: Transfer) {
  return transfer.sourceStudent
    ? `${transfer.sourceStudent.firstName} ${transfer.sourceStudent.lastName}`
    : transfer.sourceTeacher?.email ?? "School member";
}

export function OrganisationTransferPanel({ slug, token, schools }: { slug: string; token: string; schools: School[] }) {
  const [options, setOptions] = useState<Options | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [kind, setKind] = useState<"STUDENT" | "TEACHER">("STUDENT");
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [person, setPerson] = useState("");
  const [classId, setClassId] = useState("");
  const [reason, setReason] = useState("");
  const [effective, setEffective] = useState("");
  const [terms, setTerms] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const base = `/organisations/${encodeURIComponent(slug)}/transfers`;
  const load = useCallback(async () => {
    const headers = { Authorization: `Bearer ${token}` };
    return Promise.all([
      apiRequest<Options>(`${base}/options`, { headers, cache: "no-store" }),
      apiRequest<Transfer[]>(base, { headers, cache: "no-store" }),
    ]);
  }, [base, token]);

  useEffect(() => {
    let active = true;
    void load().then(([nextOptions, nextTransfers]) => {
      if (active) {
        setOptions(nextOptions);
        setTransfers(nextTransfers);
      }
    }).catch((issue: unknown) => {
      if (active) setError(issue instanceof Error ? issue.message : "Could not load transfers.");
    });
    return () => { active = false; };
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest(base, { method: "POST", headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind, sourceSchoolId: source, targetSchoolId: target, reason,
          effectiveAt: new Date(effective).toISOString(), agreementTerms: terms, sourceAgreementAccepted: agreed,
          ...(kind === "STUDENT" ? { sourceStudentId: person, ...(classId ? { targetClassArmId: classId } : {}) } : { sourceTeacherMembershipId: person }) }) });
      markFormSaved(form);
      setPerson(""); setClassId(""); setReason(""); setTerms(""); setEffective(""); setAgreed(false);
      setNotice("Transfer requested. The receiving school must review it.");
      const [nextOptions, nextTransfers] = await load();
      setOptions(nextOptions); setTransfers(nextTransfers);
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not request transfer."); }
    finally { setBusy(false); }
  }

  async function cancel(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest(`${base}/${id}/cancel`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      setNotice("Transfer request cancelled.");
      const [nextOptions, nextTransfers] = await load();
      setOptions(nextOptions); setTransfers(nextTransfers);
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not cancel transfer."); }
    finally { setBusy(false); }
  }

  const activeSchools = schools.filter((school) => school.status === "ACTIVE");
  const targetSchool = activeSchools.find((school) => school.id === target);
  return (
    <CollapsibleSection className="organisation-management-card"
      heading={<><span className="eyebrow">PEOPLE MOVEMENT</span><h2>School transfers</h2></>}
      label="school transfers">
      <p className="organisation-management-intro">Request a permanent move between schools in this organisation. The receiving school must accept before the move takes effect.</p>
      {error ? <p className="onboarding-message onboarding-error" role="alert">{error}</p> : null}
      {notice ? <p className="onboarding-message onboarding-success" role="status">{notice}</p> : null}
      {activeSchools.length < 2 ? <p>Two active schools are required.</p> : options ? (
        <form className="organisation-school-form" onSubmit={(event) => void submit(event)}>
          <label>Transfer type<DropdownSelect value={kind} onValueChange={(value) => { setKind(value as typeof kind); setPerson(""); setClassId(""); }}>
            <option value="STUDENT">Student</option><option value="TEACHER">Teacher</option>
          </DropdownSelect></label>
          <label>Current school<DropdownSelect value={source} onValueChange={(value) => { setSource(value); setPerson(""); if (target === value) { setTarget(""); setClassId(""); } }} required>
            <option value="" disabled>Select current school</option>
            {activeSchools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
          </DropdownSelect></label>
          <label>{kind === "STUDENT" ? "Student" : "Teacher"}<DropdownSelect value={person} onValueChange={setPerson} required disabled={!source}>
            <option value="" disabled>Select a person</option>
            {kind === "STUDENT"
              ? options.students.filter((entry) => entry.schoolId === source).map((entry) => <option key={entry.id} value={entry.id}>{entry.firstName} {entry.lastName}</option>)
              : options.teachers.filter((entry) => entry.schoolId === source).map((entry) => <option key={entry.id} value={entry.id}>{entry.email}</option>)}
          </DropdownSelect></label>
          <label>Receiving school<DropdownSelect value={target} onValueChange={(value) => { setTarget(value); setClassId(""); }} required>
            <option value="" disabled>Select receiving school</option>
            {activeSchools.filter((school) => school.id !== source).map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
          </DropdownSelect></label>
          {kind === "STUDENT" ? <label>Destination class<DropdownSelect value={classId} onValueChange={setClassId} disabled={!targetSchool}>
            <option value="">Receiving school assigns class</option>
            {targetSchool?.classArms.map((arm) => <option key={arm.id} value={arm.id}>{arm.grade.name} {arm.name} · {arm.campus.name} · {arm.academicYear.name}</option>)}
          </DropdownSelect></label> : <p>Teaching assignments at the receiving school are set up after acceptance.</p>}
          <label>Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={8} maxLength={500} required rows={3} /></label>
          <label>Effective date (UTC)<input type="date" value={effective} onChange={(e) => setEffective(e.target.value)} required /></label>
          {kind === "STUDENT" ? <p>Academic history stays at the source school. Active guardian links carry to the receiving school.</p> : null}
          <label>Transfer agreement<textarea value={terms} onChange={(e) => setTerms(e.target.value)} minLength={20} maxLength={2000} required /></label>
          <label><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required /> I agree to these terms on behalf of the source school.</label>
          <button className="button button-dark" disabled={busy || !source || !target || !person} type="submit">Request transfer</button>
        </form>
      ) : <p>Loading transfer options…</p>}
      <h3>Transfer history</h3>
      {transfers.length ? <ul className="people-record-list">{transfers.map((entry) => (
        <li key={entry.id}>
          <strong>{transferPersonName(entry)} · {entry.kind.toLowerCase()}</strong>
          <span>{entry.sourceSchool.name} → {entry.targetSchool.name} · {entry.status.toLowerCase()}</span>
          <small>{entry.reason}{entry.reviewNote ? ` · ${entry.reviewNote}` : ""}</small>
          <span>Effective {entry.effectiveAt?.slice(0, 10) ?? "Legacy request"} · {entry.executedAt ? "Completed" : entry.status === "ACCEPTED" ? "Scheduled" : entry.status}</span>
          {entry.agreementTerms ? <small>Agreement · {entry.agreementTerms}</small> : null}
          {entry.executionError ? <p role="alert">{entry.executionError}</p> : null}
          {entry.kind === "STUDENT" && entry.status === "PENDING" && !entry.guardianNotifiedAt ? <small>Family notice pending. Link an eligible guardian in the source school.</small> : null}
          {entry.status === "PENDING" || (entry.status === "ACCEPTED" && !entry.executedAt) ? <button className="people-inline-button" disabled={busy} onClick={() => void cancel(entry.id)} type="button">Cancel request</button> : null}
        </li>
      ))}</ul> : <p>No transfer requests yet.</p>}
    </CollapsibleSection>
  );
}
