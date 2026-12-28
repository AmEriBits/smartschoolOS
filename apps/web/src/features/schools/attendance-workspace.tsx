"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { apiRequest } from "@/lib/api";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { getSupabaseBrowserClient } from "@/lib/supabase";

type Status = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
type Kind = "DAILY" | "LESSON";
type Student = { id: string; firstName: string; lastName: string };
type Mark = { id: string; studentId: string; status: Status; version: number; student: Student };
type Sheet = { id: string; kind: Kind; date: string; period: number; marks: Mark[];
  classArm?: { name: string; grade: { name: string } }; subjectOffering?: { subject: { name: string } } | null };
type Event = { id: string; action: string; createdAt: string; actorEmail: string | null; details: { reason?: string; previous?: string; next?: string } };
const statuses: Status[] = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
const errorText = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";

export function TeacherAttendance({ slug, assignmentId, token, scheduled }: { slug: string; assignmentId: string; token: string;
  scheduled?: { entryId: string; date: string; period: number } }) {
  const [date, setDate] = useState(scheduled?.date ?? today());
  const [kind, setKind] = useState<Kind>("LESSON");
  const [period, setPeriod] = useState(scheduled?.period ?? 1);
  const [roster, setRoster] = useState<Student[] | null>(null);
  const [session, setSession] = useState<Sheet | null>(null);
  const [marks, setMarks] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const path = `/schools/${encodeURIComponent(slug)}/teacher/assignments/${assignmentId}/attendance`;
  function reset() { setRoster(null); setSession(null); setMarks({}); setMessage(""); }
  async function load() {
    setBusy(true); reset();
    try {
      const query = new URLSearchParams({ date, kind, period: String(kind === "DAILY" ? 0 : period) });
      if (scheduled) query.set("entryId", scheduled.entryId);
      const result = await apiRequest<{ roster: Student[]; session: Sheet | null }>(`${path}?${query}`, { headers: headers(token), cache: "no-store" });
      setRoster(result.roster); setSession(result.session);
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!roster || roster.some(s => !marks[s.id])) return;
    setBusy(true); setMessage("");
    try {
      const result = await apiRequest<Sheet>(path, { method: "POST", headers: headers(token),
        body: JSON.stringify({ date, kind, period: kind === "DAILY" ? 0 : period, ...(scheduled ? { entryId: scheduled.entryId } : {}),
          marks: roster.map(s => ({ studentId: s.id, status: marks[s.id] })) }) });
      setSession(result); setMessage("Attendance submitted. Absence updates have been queued for linked families.");
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  return <section className="attendance-panel" aria-label="Take attendance">
    <span className="attendance-kicker">CLASS REGISTER</span><h3>Take attendance</h3>
    <p>Record the school day or a specific lesson. Submitting an absent mark notifies linked guardians.</p>
    <fieldset disabled={busy} className="attendance-controls">
      <label>Date<input type="date" disabled={!!scheduled} value={date} onChange={e => { setDate(e.target.value); reset(); }} /></label>
      <label>Register<select disabled={!!scheduled} value={kind} onChange={e => { setKind(e.target.value as Kind); reset(); }}>
        <option value="LESSON">Lesson</option><option value="DAILY">Daily</option></select></label>
      {kind === "LESSON" ? <label>Period<input type="number" disabled={!!scheduled} min={1} max={30} value={period} onChange={e => { setPeriod(Number(e.target.value)); reset(); }} /></label> : null}
      <button type="button" onClick={() => void load()} disabled={!date || (kind === "LESSON" && (period < 1 || period > 30))}>Open register</button>
    </fieldset>
    {message ? <p role="status">{message}</p> : null}
    {session ? <><p><strong>Submitted register</strong></p><ul className="attendance-list">{session.marks.map(m =>
      <li key={m.id}><span>{m.student.firstName} {m.student.lastName}</span><strong>{label(m.status)}</strong></li>)}</ul>
      <p>Contact a school administrator to correct a submitted mark.</p></> :
      roster ? roster.length ? <form onSubmit={submit}>
        <button type="button" className="attendance-quiet" disabled={busy} onClick={() => setMarks(Object.fromEntries(roster.map(s => [s.id, "PRESENT"])))}>Mark all present</button>
        <ul className="attendance-list">{roster.map(s => <li key={s.id}><span>{s.firstName} {s.lastName}</span>
          <select aria-label={`Attendance for ${s.firstName} ${s.lastName}`} required value={marks[s.id] ?? ""}
            disabled={busy} onChange={e => setMarks(prev => ({ ...prev, [s.id]: e.target.value as Status }))}>
            <option value="">Choose status</option>{statuses.map(st => <option key={st} value={st}>{label(st)}</option>)}</select></li>)}</ul>
        <button disabled={busy || roster.some(s => !marks[s.id])}>Submit register</button>
      </form> : <p>No students are enrolled in this class.</p> : null}
  </section>;
}

export function AdminAttendance({ slug }: { slug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const [session, setSession] = useWorkspaceSession();
  const [ready, setReady] = useState(false);
  const [date, setDate] = useState(today);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [history, setHistory] = useState<{ id: string; events: Event[] } | null>(null);
  const [editing, setEditing] = useState<Mark | null>(null);
  const [status, setStatus] = useState<Status>("PRESENT");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/schools/${encodeURIComponent(slug)}/attendance`;
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next); setReady(true);
    });
    return () => subscription.unsubscribe();
  }, [supabase, setSession]);
  async function load() {
    if (!session) return;
    setBusy(true); setMessage(""); setHistory(null); setEditing(null);
    try { setSheets(await apiRequest<Sheet[]>(`${base}?date=${date}`, { headers: headers(session.access_token), cache: "no-store" })); }
    catch (e) { setSheets(null); setMessage(errorText(e)); } finally { setBusy(false); }
  }
  async function showHistory(id: string) {
    if (!session) return;
    setBusy(true);
    try { setHistory({ id, events: await apiRequest<Event[]>(`${base}/${id}/history`, { headers: headers(session.access_token) }) }); }
    catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  async function correct(e: FormEvent) {
    e.preventDefault();
    if (!session || !editing) return;
    setBusy(true); setMessage("");
    try {
      const updated = await apiRequest<Mark>(`${base}/marks/${editing.id}/correct`, { method: "POST", headers: headers(session.access_token),
        body: JSON.stringify({ status, reason, version: editing.version }) });
      setSheets(prev => prev?.map(s => ({ ...s, marks: s.marks.map(m => m.id === updated.id ? { ...m, ...updated } : m) })) ?? null);
      setEditing(null); setHistory(null); setMessage("Correction saved and recorded in the audit history.");
    } catch (err) { setMessage(errorText(err)); } finally { setBusy(false); }
  }
  return <main className="attendance-page">
    <header className="school-setup-header">
      <div><p className="setup-eyebrow">SCHOOL ADMINISTRATOR · OPERATIONS</p></div>
      <ThemeToggle />
    </header>
    <Link href={`/s/${encodeURIComponent(slug)}/workspace/school-admin/dashboard`}>← School dashboard</Link>
    <h1>Attendance</h1><p>Review daily and lesson registers, correct marks and inspect their history.</p>
    {!ready && supabase ? <p>Loading session…</p> : !session ?
      <Link href={`/s/${encodeURIComponent(slug)}/workspace/school-admin`}>Sign in to the school workspace</Link> : <>
      <form className="attendance-controls" onSubmit={e => { e.preventDefault(); void load(); }}>
        <label>Register date<input type="date" required value={date} onChange={e => { setDate(e.target.value); setSheets(null); setHistory(null); setEditing(null); }} /></label>
        <button disabled={busy}>Review registers</button>
      </form>
      {message ? <p role="status">{message}</p> : null}
      {sheets?.length === 0 ? <p>No registers submitted for this date.</p> : null}
      {sheets?.map(s => <section className="attendance-panel" key={s.id}>
        <span className="attendance-kicker">{s.kind === "DAILY" ? "DAILY" : `LESSON · PERIOD ${s.period}`}</span>
        <h2>{s.classArm?.grade.name} · {s.classArm?.name} {s.subjectOffering ? `· ${s.subjectOffering.subject.name}` : ""}</h2>
        <p>{statuses.map(st => `${label(st)} ${s.marks.filter(m => m.status === st).length}`).join(" · ")}</p>
        <ul className="attendance-list">{s.marks.map(m => <li key={m.id}><span>{m.student.firstName} {m.student.lastName}</span>
          <strong>{label(m.status)}</strong><button type="button" className="attendance-quiet" disabled={busy} onClick={() => {
            setEditing(m); setStatus(m.status); setReason(""); }}>Correct</button></li>)}</ul>
        <button type="button" className="attendance-quiet" disabled={busy} onClick={() => void showHistory(s.id)}>View audit history</button>
        {history?.id === s.id ? <ul>{history.events.map(ev => <li key={ev.id}>{new Date(ev.createdAt).toLocaleString()} · {ev.action} · {ev.actorEmail ?? "System"}
          {ev.details?.reason ? ` · ${ev.details.previous} → ${ev.details.next}: ${ev.details.reason}` : ""}</li>)}</ul> : null}
        {editing && s.marks.some(m => m.id === editing.id) ? <form className="attendance-controls" onSubmit={e => void correct(e)}>
          <label>Corrected status<select value={status} onChange={e => setStatus(e.target.value as Status)}>{statuses.map(st => <option key={st} value={st}>{label(st)}</option>)}</select></label>
          <label>Reason<input required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <button disabled={busy || status === editing.status || !reason.trim()}>Save correction</button>
          <button type="button" className="attendance-quiet" onClick={() => setEditing(null)}>Cancel</button>
        </form> : null}
      </section>)}
      </>}
  </main>;
}

type FamilyMark = { id: string; status: Status; date: string; kind: Kind; period: number; subject: string | null };
export type FamilyAttendance = { schoolSlug: string; studentId: string; marks: FamilyMark[] };
export function useFamilyAttendance(token: string | undefined) {
  const [data, setData] = useState<FamilyAttendance[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!token) return;
    let active = true;
    void apiRequest<FamilyAttendance[]>("/parent/attendance", { headers: headers(token), cache: "no-store" })
      .then(result => { if (active) { setData(result); setError(""); } })
      .catch((e: unknown) => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [token]);
  return { data, error };
}

export function FamilyAttendancePanel({ data, error, schoolSlug, studentId }: {
  data: FamilyAttendance[] | null; error: string; schoolSlug: string; studentId: string
}) {
  const marks = data?.find(c => c.schoolSlug === schoolSlug && c.studentId === studentId)?.marks ?? [];
  return <section className="attendance-panel"><h3>Attendance</h3>
    {error ? <p role="alert">{error}</p> : !data ? <p>Loading attendance…</p> : <>
      <p>Last 30 days of recent records</p>
      {(["DAILY", "LESSON"] as const).map(kind => <p key={kind}><strong>{label(kind)}</strong> · {statuses.map(st =>
        `${label(st)} ${marks.filter(m => m.kind === kind && m.status === st).length}`).join(" · ")}</p>)}
      {marks.length ? <ul className="attendance-list">{marks.map(m => <li key={m.id}><span>{m.date.slice(0, 10)} · {m.kind === "DAILY" ? "School day" : `${m.subject ?? "Lesson"} · Period ${m.period}`}</span><strong>{label(m.status)}</strong></li>)}</ul> : <p>No attendance records yet.</p>}
    </>}
  </section>;
}

type Summary = { date: string; registers: number; counts: Record<Kind, Record<Status, number>> };
export function AttendanceDashboardSummary({ slug, token }: { slug: string; token: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void apiRequest<Summary>(`/schools/${encodeURIComponent(slug)}/attendance/summary?date=${today()}`, {
      headers: headers(token), cache: "no-store",
    }).then(result => { if (active) setSummary(result); })
      .catch((e: unknown) => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [slug, token]);
  return <section className="attendance-panel">
    <span className="attendance-kicker">TODAY’S REGISTERS</span>
    <h2>Attendance overview</h2>
    {error ? <p role="alert">{error}</p> : !summary ? <p>Loading summary…</p> : <>
      <p>{summary.registers} submitted registers</p>
      {(["DAILY", "LESSON"] as const).map(kind => <p key={kind}><strong>{label(kind)}</strong> · {statuses.map(st =>
        `${label(st)} ${summary.counts[kind][st]}`).join(" · ")}</p>)}
    </>}
    <Link className="attendance-link" href={`/s/${encodeURIComponent(slug)}/workspace/school-admin/attendance`}>Review attendance →</Link>
  </section>;
}
