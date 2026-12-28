"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";

type Student = { id: string; firstName: string; lastName: string };
type ClassArm = { id: string; name: string; grade: { name: string }; academicYear: { name: string } };
type School = { id: string; name: string; location: string; slug: string };
type Outgoing = { id: string; destinationName: string; status: string; student: Student; decisionNote: string | null };
type Incoming = { id: string; status: string; school: { name: string }; student: Student };
type Report = { format: string; generatedAt: string; school: { name: string }; student: { firstName: string; lastName: string };
  enrollments: unknown[]; attendance: { date: string; kind: string; period: number; subject: string | null; status: string }[] };

function saveFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExternalTransfers({ slug, token, students, classes, onChanged }: {
  slug: string; token: string; students: Student[]; classes: ClassArm[]; onChanged: () => void
}) {
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [policy, setPolicy] = useState<boolean | null>(null);
  const [exportStudent, setExportStudent] = useState("");
  const [selected, setSelected] = useState("");
  const [action, setAction] = useState<"accept" | "complete" | "cancel" | "reject">("accept");
  const base = `/schools/${encodeURIComponent(slug)}`;
  const headers = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const reload = useCallback(async () => {
    const options = { headers: headers(), cache: "no-store" as const };
    const [out, inc] = await Promise.all([
      apiRequest<Outgoing[]>(`${base}/external-transfers`, options),
      apiRequest<Incoming[]>(`${base}/external-transfers/incoming`, options),
    ]);
    setOutgoing(out); setIncoming(inc);
  }, [base, headers]);
  useEffect(() => {
    let active = true;
    void apiRequest<School[]>(`${base}/external-transfers/options`, { headers: headers(), cache: "no-store" })
      .then(s => { if (active) setSchools(s); }).catch((e: unknown) => { if (active) setMessage(e instanceof Error ? e.message : "Could not load schools."); });
    void apiRequest<{ requireExternalTransferAcknowledgement: boolean }>(`${base}/external-transfers/policy`, { headers: headers() })
      .then(p => { if (active) setPolicy(p.requireExternalTransferAcknowledgement); })
      .catch((e: unknown) => { if (active) setMessage(e instanceof Error ? e.message : "Could not load policy."); });
    const options = { headers: headers(), cache: "no-store" as const };
    void Promise.all([apiRequest<Outgoing[]>(`${base}/external-transfers`, options),
      apiRequest<Incoming[]>(`${base}/external-transfers/incoming`, options)])
      .then(([out, inc]) => { if (active) { setOutgoing(out); setIncoming(inc); } })
      .catch((e: unknown) => { if (active) setMessage(e instanceof Error ? e.message : "Could not load transfers."); });
    return () => { active = false; };
  }, [base, headers]);
  async function findSchools(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try { setSchools(await apiRequest<School[]>(`${base}/external-transfers/options?search=${encodeURIComponent(search)}`, { headers: headers() })); }
    catch (err) { setMessage(err instanceof Error ? err.message : "Could not find schools."); } finally { setBusy(false); }
  }
  async function request(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const data = new FormData(form);
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/external-transfers`, { method: "POST", headers: headers(), body: JSON.stringify({
        studentId: data.get("studentId"), destinationSchoolId: data.get("destinationSchoolId"), reason: data.get("reason"),
      }) });
      form.reset(); await reload(); setMessage("Transfer proposed. The receiving school can now review it.");
    } catch (err) { setMessage(err instanceof Error ? err.message : "Could not propose transfer."); } finally { setBusy(false); }
  }
  async function savePolicy(required: boolean) {
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/external-transfers/policy`, { method: "POST", headers: headers(),
        body: JSON.stringify({ requireExternalTransferAcknowledgement: required }) });
      setPolicy(required); setMessage("Transfer policy saved.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save policy."); } finally { setBusy(false); }
  }
  function choose(id: string, next: "accept" | "complete" | "cancel" | "reject") { setSelected(id); setAction(next); setMessage(""); }
  async function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const data = new FormData(e.currentTarget); setBusy(true); setMessage("");
    try {
      const body = { decisionNote: data.get("note"), ...(action === "accept" ? { classArmId: data.get("classArmId") } : {}),
        ...(action === "complete" ? { releaseApproved: data.get("releaseApproved") === "on" } : {}) };
      await apiRequest(`${base}/external-transfers/${selected}/${action}`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
      setSelected(""); await reload(); onChanged(); setMessage("Transfer updated.");
    } catch (err) { setMessage(err instanceof Error ? err.message : "Could not update transfer."); } finally { setBusy(false); }
  }
  async function download(id: string, saved: boolean, csv = false) {
    setBusy(true); setMessage("");
    try {
      const report = await apiRequest<Report>(saved ? `${base}/external-transfers/${id}/report` : `${base}/students/${id}/academic-record`, { headers: headers() });
      if (csv) {
        const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
        const rows = [["Date", "Register", "Period", "Subject", "Status"], ...report.attendance.map(a =>
          [a.date.slice(0, 10), a.kind, a.period, a.subject, a.status])];
        saveFile(`attendance-${id}.csv`, rows.map(row => row.map(quote).join(",")).join("\n"), "text/csv");
      } else saveFile(`academic-record-${id}.json`, JSON.stringify(report, null, 2), "application/json");
    } catch (err) { setMessage(err instanceof Error ? err.message : "Could not download record."); } finally { setBusy(false); }
  }
  return <section className="setup-card external-transfers">
    <p className="setup-eyebrow">SMARTSCHOOLS NETWORK</p>
    <h2>Transfers between organisations</h2>
    <p>Propose a transfer to another SmartSchools school. The receiving school chooses a class before the source releases the academic record.</p>
    {message ? <p role="status">{message}</p> : null}
    <form onSubmit={e => void findSchools(e)} className="attendance-controls">
      <label>Find receiving school<input value={search} onChange={e => setSearch(e.target.value)} placeholder="School name" /></label>
      <button disabled={busy}>Search</button>
    </form>
    <form onSubmit={e => void request(e)}>
      <label>Student<select name="studentId" required defaultValue=""><option value="" disabled>Select student</option>
        {students.map(s => <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>)}</select></label>
      <label>Receiving school<select name="destinationSchoolId" required defaultValue=""><option value="" disabled>Select school</option>
        {schools.map(s => <option key={s.id} value={s.id}>{s.name} · {s.location}</option>)}</select></label>
      <label>Reason<textarea name="reason" required minLength={8} maxLength={500} /></label>
      <button className="setup-button" disabled={busy || !schools.length}>Propose transfer</button>
    </form>
    <h3>Transfer approval policy</h3>
    {policy !== null ? <label><input type="checkbox" checked={policy} disabled={busy}
      onChange={e => void savePolicy(e.target.checked)} /> Require at least one linked guardian to acknowledge the proposal before release</label> : null}
    <p>Receiving-school acceptance and source-school release approval are always required.</p>
    <h3>Outgoing transfers</h3>
    {outgoing.length ? <ul className="people-record-list">{outgoing.map(t => <li key={t.id}>
      <div><strong>{t.student.firstName} {t.student.lastName} → {t.destinationName}</strong><p>{t.status}</p></div>
      {t.status === "ACCEPTED" ? <button type="button" onClick={() => choose(t.id, "complete")}>Release & complete</button> : null}
      {["PENDING", "ACCEPTED"].includes(t.status) ? <button type="button" onClick={() => choose(t.id, "cancel")}>Cancel</button> : null}
      {t.status === "COMPLETED" ? <button type="button" disabled={busy} onClick={() => void download(t.id, true)}>Download record</button> : null}
    </li>)}</ul> : <p>No outgoing transfers.</p>}
    <h3>Incoming transfers</h3>
    {incoming.length ? <ul className="people-record-list">{incoming.map(t => <li key={t.id}>
      <div><strong>{t.student.firstName} {t.student.lastName} · {t.school.name}</strong><p>{t.status}</p></div>
      {t.status === "PENDING" ? <>
        <button type="button" onClick={() => choose(t.id, "accept")}>Review placement</button>
        <button type="button" onClick={() => choose(t.id, "reject")}>Decline</button>
      </> : null}
      {t.status === "COMPLETED" ? <button type="button" disabled={busy} onClick={() => void download(t.id, true)}>Download record</button> : null}
    </li>)}</ul> : <p>No incoming transfers.</p>}
    {selected ? <form onSubmit={e => void decide(e)}>
      <h3>{action === "accept" ? "Accept placement" : action === "complete" ? "Release academic record" : action === "reject" ? "Decline transfer" : "Cancel transfer"}</h3>
      {action === "accept" ? <label>Destination class<select name="classArmId" required defaultValue=""><option value="" disabled>Select class</option>
        {classes.map(c => <option key={c.id} value={c.id}>{c.grade.name} {c.name} · {c.academicYear.name}</option>)}</select></label> : null}
      {action === "complete" ? <label><input name="releaseApproved" type="checkbox" required /> I confirm the required family approval to release this record has been obtained.</label> : null}
      <label>Decision note<textarea name="note" required minLength={8} maxLength={500} /></label>
      <button className="setup-button" disabled={busy}>Confirm</button>
      <button type="button" onClick={() => setSelected("")}>Close</button>
    </form> : null}
    <h3>Academic record export</h3>
    <p>Download available enrolment and attendance history. Grades and report cards are not included yet.</p>
    <label>Student<select value={exportStudent} onChange={e => setExportStudent(e.target.value)}>
      <option value="">Select student to download</option>{students.map(s => <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>)}
    </select></label>
    {selected ? null : <p>Completed transfers retain the released record as a snapshot.</p>}
    <button type="button" disabled={busy} onClick={() => void reload().catch(e => setMessage(String(e)))}>Refresh transfers</button>
    <button type="button" disabled={busy || !exportStudent} onClick={() => void download(exportStudent, false)}>Download academic record</button>
    <button type="button" disabled={busy || !exportStudent} onClick={() => void download(exportStudent, false, true)}>Export attendance CSV</button>
  </section>;
}
