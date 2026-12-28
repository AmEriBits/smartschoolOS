"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { TeacherAttendance } from "./attendance-workspace";

type Period = { id: string; name: string; start: string; end: string; number: number };
type Entry = { id: string; periodId: string; assignmentId: string; day: number; room: string };
type Cover = { entryId: string; date: string; assignmentId: string };
type Draft = { periods: Period[]; entries: Entry[]; covers: Cover[] };
type Plan = { termId: string; revision: number; draft: Partial<Draft>; published: Partial<Draft> | null; publishedAt: string | null };
type Assignment = { id: string; teacher: { email: string }; subjectOffering: { termId: string; subject: { name: string };
  classArm: { name: string; grade: { name: string }; campus: { name: string } } } };
type AdminData = { terms: { id: string; name: string; academicYear: { name: string } }[]; assignments: Assignment[]; plans: Plan[] };
type Lesson = Entry & { period: Period; term: { name: string; startsOn: string; endsOn: string }; subject: string;
  className: string; campus: string; teacher: string; assignedToViewer: boolean; coverDatesForViewer: string[]; covers: { date: string; teacher: string; assignmentId: string }[] };
const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const blank = (): Draft => ({ periods: [], entries: [], covers: [] });
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
const messageOf = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";
const assignmentName = (a: Assignment) => `${a.subjectOffering.classArm.grade.name} ${a.subjectOffering.classArm.name} · ${a.subjectOffering.subject.name} · ${a.teacher.email}`;

export function AdminTimetable({ slug }: { slug: string }) {
  const [client] = useState(getSupabaseBrowserClient);
  const [session, setSession] = useWorkspaceSession();
  const [data, setData] = useState<AdminData | null>(null);
  const [term, setTerm] = useState("");
  const [draft, setDraft] = useState<Draft>(blank);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const loadedUser = useRef<string | null>(null);
  const [periodName, setPeriodName] = useState("");
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("08:45");
  const [periodId, setPeriodId] = useState("");
  const [assignmentId, setAssignmentId] = useState("");
  const [day, setDay] = useState(1);
  const [room, setRoom] = useState("");
  const [coverEntry, setCoverEntry] = useState("");
  const [coverDate, setCoverDate] = useState("");
  const [coverTeacher, setCoverTeacher] = useState("");
  const base = `/schools/${encodeURIComponent(slug)}/timetable`;
  const plan = data?.plans.find(p => p.termId === term);
  const assignments = data?.assignments.filter(a => a.subjectOffering.termId === term) ?? [];
  useEffect(() => {
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, next) => { setSession(next); setReady(true); });
    return () => subscription.unsubscribe();
  }, [client, setSession]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!session) { loadedUser.current = null; return; }
    if (loadedUser.current === session.user.id) return;
    let active = true;
    void apiRequest<AdminData>(base + "/admin", { headers: headers(session.access_token), cache: "no-store" })
      .then(result => {
        if (!active) return;
        loadedUser.current = session.user.id;
        setData(result);
        const first = result.terms[0]?.id ?? "";
        setTerm(first);
        const p = result.plans.find(x => x.termId === first);
        setDraft({ ...blank(), ...p?.draft });
      }).catch(e => { if (active) setMessage(messageOf(e)); });
    return () => { active = false; };
  }, [base, session]);
  function changeTerm(id: string) {
    if (dirty && !window.confirm("Discard unsaved timetable changes?")) return;
    setTerm(id); setDraft({ ...blank(), ...data?.plans.find(p => p.termId === id)?.draft });
    setDirty(false); setPeriodId(""); setAssignmentId(""); setCoverEntry(""); setMessage("");
  }
  function edit(next: Draft) { setDraft(next); setDirty(true); setMessage(""); }
  function addPeriod(e: FormEvent) {
    e.preventDefault();
    if (start >= end) { setMessage("End time must be after start time."); return; }
    const number = Math.max(0, ...draft.periods.map(p => p.number)) + 1;
    if (number > 30) { setMessage("A timetable supports up to 30 periods."); return; }
    edit({ ...draft, periods: [...draft.periods, { id: crypto.randomUUID(), name: periodName.trim(), start, end, number }] });
    setPeriodName("");
  }
  function addLesson(e: FormEvent) {
    e.preventDefault();
    edit({ ...draft, entries: [...draft.entries, { id: crypto.randomUUID(), periodId, assignmentId, day, room: room.trim() }] });
    setRoom("");
  }
  function addCover(e: FormEvent) {
    e.preventDefault();
    edit({ ...draft, covers: [...draft.covers, { entryId: coverEntry, date: coverDate, assignmentId: coverTeacher }] });
    setCoverEntry(""); setCoverTeacher(""); setCoverDate("");
  }
  async function persist(publish: boolean) {
    if (!session || !term) return;
    setBusy(true); setMessage("");
    try {
      let result = plan;
      if (dirty || !result) {
        result = await apiRequest<Plan>(`${base}/${term}`, { method: "PUT", headers: headers(session.access_token),
          body: JSON.stringify({ ...draft, revision: plan?.revision ?? 0 }) });
        const saved = result;
        setData(prev => prev && ({ ...prev, plans: [...prev.plans.filter(p => p.termId !== term), saved] }));
        setDirty(false);
      }
      if (publish && result) {
        result = await apiRequest<Plan>(`${base}/${term}/publish`, { method: "POST", headers: headers(session.access_token),
          body: JSON.stringify({ revision: result.revision }) });
        const published = result;
        setData(prev => prev && ({ ...prev, plans: [...prev.plans.filter(p => p.termId !== term), published] }));
      }
      setMessage(publish ? "Timetable published to workspaces." : "Draft saved.");
    } catch (e) { setMessage(messageOf(e)); } finally { setBusy(false); }
  }
  return <main className="tt-page">
    <Link href={`/s/${encodeURIComponent(slug)}/workspace/school-admin/dashboard`}>← School dashboard</Link>
    <header className="tt-heading"><div><span className="tt-kicker">ACADEMICS · SCHOOL ADMIN</span><h1>Timetable studio</h1>
      <p>Build a weekly schedule, arrange cover and publish it to your school.</p></div>
      {plan?.publishedAt ? <span className="tt-badge">Published</span> : <span className="tt-badge">Draft</span>}</header>
    {!client || ready && !session ? <p>Sign in to your school administrator workspace to continue.</p> : null}
    {message ? <p className="tt-message" role="status">{message}</p> : null}
    {data ? <>
      <section className="tt-card"><label>Academic term<select value={term} onChange={e => changeTerm(e.target.value)}>
        <option value="" disabled>Select a term</option>{data.terms.map(t => <option key={t.id} value={t.id}>{t.academicYear.name} · {t.name}</option>)}
      </select></label>{!data.terms.length ? <p>Create an academic year and term in School setup first.</p> : null}</section>
      {term ? <fieldset disabled={busy} className="tt-editor">
        <section className="tt-card"><h2>1. Periods</h2><p>Define the times used throughout this term.</p>
          <form className="tt-form" onSubmit={addPeriod}>
            <label>Period name<input required maxLength={60} value={periodName} onChange={e => setPeriodName(e.target.value)} placeholder="Period 1" /></label>
            <label>Start<input required type="time" value={start} onChange={e => setStart(e.target.value)} /></label>
            <label>End<input required type="time" value={end} onChange={e => setEnd(e.target.value)} /></label><button>Add period</button>
          </form>
          <ul className="tt-list">{draft.periods.map(p => <li key={p.id}><span>{p.name} · {p.start}–{p.end}</span>
            <button type="button" onClick={() => {
              if (draft.entries.some(e => e.periodId === p.id)) { setMessage("Remove lessons using this period first."); return; }
              edit({ ...draft, periods: draft.periods.filter(x => x.id !== p.id) });
            }}>Remove</button></li>)}</ul>
        </section>
        <section className="tt-card"><h2>2. Weekly lessons</h2><p>Choose an existing subject and teacher assignment. Rooms are identified within the class campus.</p>
          <form className="tt-form" onSubmit={addLesson}>
            <label>Day<select value={day} onChange={e => setDay(Number(e.target.value))}>{days.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></label>
            <label>Period<select required value={periodId} onChange={e => setPeriodId(e.target.value)}><option value="">Choose period</option>
              {draft.periods.map(p => <option key={p.id} value={p.id}>{p.name} · {p.start}</option>)}</select></label>
            <label>Teaching assignment<select required value={assignmentId} onChange={e => setAssignmentId(e.target.value)}><option value="">Choose assignment</option>
              {assignments.map(a => <option key={a.id} value={a.id}>{assignmentName(a)}</option>)}</select></label>
            <label>Room<input maxLength={80} value={room} onChange={e => setRoom(e.target.value)} placeholder="e.g. Room 12" /></label>
            <button disabled={!periodId || !assignmentId}>Add lesson</button>
          </form>
          <div className="tt-week">{days.map((d, i) => <section key={d}><h3>{d}</h3>
            {draft.entries.filter(e => e.day === i + 1).sort((a,b) => (draft.periods.find(p => p.id === a.periodId)?.start ?? "").localeCompare(draft.periods.find(p => p.id === b.periodId)?.start ?? "")).map(e => {
              const p = draft.periods.find(x => x.id === e.periodId); const a = data.assignments.find(x => x.id === e.assignmentId);
              return <article className="tt-lesson" key={e.id}><small>{p?.start}–{p?.end}</small><strong>{a ? assignmentName(a) : "Assignment unavailable"}</strong>
                <span>{e.room || "Room not set"}</span><button type="button" onClick={() => edit({ ...draft,
                  entries: draft.entries.filter(x => x.id !== e.id), covers: draft.covers.filter(c => c.entryId !== e.id) })}>Remove</button></article>;
            })}{!draft.entries.some(e => e.day === i + 1) ? <small>No lessons</small> : null}</section>)}</div>
        </section>
        <section className="tt-card"><h2>3. Substitute cover</h2><p>Assign a different teacher for one dated lesson.</p>
          <form className="tt-form" onSubmit={addCover}>
            <label>Lesson<select required value={coverEntry} onChange={e => setCoverEntry(e.target.value)}><option value="">Choose lesson</option>
              {draft.entries.map(e => <option key={e.id} value={e.id}>{days[e.day - 1]} · {draft.periods.find(p => p.id === e.periodId)?.start} · {assignments.find(a => a.id === e.assignmentId) ? assignmentName(assignments.find(a => a.id === e.assignmentId)!) : ""}</option>)}</select></label>
            <label>Date<input type="date" required value={coverDate} onChange={e => setCoverDate(e.target.value)} /></label>
            <label>Cover teacher<select required value={coverTeacher} onChange={e => setCoverTeacher(e.target.value)}><option value="">Choose teacher</option>
              {data.assignments.map(a => <option key={a.id} value={a.id}>{a.teacher.email} · {a.subjectOffering.subject.name}</option>)}</select></label>
            <button disabled={!coverEntry || !coverTeacher || !coverDate}>Add cover</button>
          </form>
          <ul className="tt-list">{draft.covers.map((c, i) => <li key={c.entryId + c.date}><span>{c.date} · {data.assignments.find(a => a.id === c.assignmentId)?.teacher.email}</span>
            <button type="button" onClick={() => edit({ ...draft, covers: draft.covers.filter((_, n) => n !== i) })}>Remove</button></li>)}</ul>
        </section>
        <div className="tt-actions"><button type="button" disabled={!dirty} onClick={() => void persist(false)}>Save draft</button>
          <button type="button" disabled={!draft.entries.length} onClick={() => void persist(true)}>Publish timetable</button>
          <span>{dirty ? "Unsaved changes" : "Draft up to date"}</span></div>
      </fieldset> : null}
    </> : null}
  </main>;
}

export function WorkspaceTimetable({ role, slug, token }: { role: "teacher" | "student" | "parent"; slug?: string; token: string }) {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [children, setChildren] = useState<{ child: string; school: string; entries: Lesson[] }[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<{ lesson: Lesson; date: string } | null>(null);
  const [mode, setMode] = useState<"week" | "day">("week");
  const [date, setDate] = useState(() => {
    const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });
  useEffect(() => {
    let active = true;
    const path = role === "parent" ? "/parent/timetables" : `/schools/${encodeURIComponent(slug ?? "")}/timetable/${role}`;
    void apiRequest<Lesson[] | { child: string; school: string; entries: Lesson[] }[]>(path, { headers: headers(token), cache: "no-store" })
      .then(result => { if (!active) return; if (role === "parent") setChildren(result as typeof children); else setLessons(result as Lesson[]); })
      .catch(e => { if (active) setError(messageOf(e)); });
    return () => { active = false; };
  }, [role, slug, token]);
  const selectedDate = new Date(date + "T12:00:00Z");
  const dayNumber = selectedDate.getUTCDay() || 7;
  function dateForDay(day: number) {
    const d = new Date(selectedDate);
    d.setUTCDate(d.getUTCDate() - dayNumber + day);
    return d.toISOString().slice(0, 10);
  }
  function renderLessons(items: Lesson[]) {
    return <div className="tt-week">{days.map((name, i) => {
      if (mode === "day" && i + 1 !== dayNumber) return null;
      const lessonDate = dateForDay(i + 1);
      const list = items.filter(l => l.day === i + 1 && lessonDate >= l.term.startsOn.slice(0,10) &&
        lessonDate <= l.term.endsOn.slice(0,10) && (role !== "teacher" ||
          (l.assignedToViewer && !l.covers.some(c => c.date === lessonDate)) || l.coverDatesForViewer.includes(lessonDate)))
        .sort((a,b) => a.period.start.localeCompare(b.period.start));
      return <section key={name}><h3>{name}</h3><small>{lessonDate}</small>{list.length ? list.map(l => {
        const cover = l.covers.find(c => c.date === lessonDate);
        return <article className="tt-lesson" key={l.id}><small>{l.period.start}–{l.period.end} · {l.term.name}</small>
          <strong>{l.subject}</strong><span>{l.className} · {l.room || l.campus}</span>
          <span>{cover ? cover.teacher + " (cover)" : l.teacher}</span>
          {role === "teacher" && <button type="button" onClick={() => setSelected({ lesson: l, date: lessonDate })}>Take lesson attendance</button>}
        </article>;
      }) : <small>No lessons</small>}</section>;
    })}</div>;
  }
  return <section className="tt-card tt-workspace"><span className="tt-kicker">PUBLISHED SCHEDULE</span><h2>Timetable</h2>
    <div className="tt-form"><label>View<select value={mode} onChange={e => { setMode(e.target.value as "week" | "day"); setSelected(null); }}>
      <option value="week">Weekly pattern</option><option value="day">Selected day</option></select></label>
      {<label>{mode === "day" ? "Date" : "Week containing"}<input type="date" value={date} onChange={e => { if (e.target.value) { setDate(e.target.value); setSelected(null); } }} /></label>}</div>
    {error ? <p role="alert">{error}</p> : role === "parent" ? children.length ? children.map(c => <div key={c.school + c.child}><h3>{c.child} · {c.school}</h3>{renderLessons(c.entries)}</div>) : <p>No linked schedules available.</p>
      : lessons.length ? renderLessons(lessons) : <p>No published lessons available yet.</p>}
    {selected && slug && <TeacherAttendance key={selected.lesson.id + selected.date} slug={slug} token={token}
      assignmentId={selected.lesson.assignmentId} scheduled={{ entryId: selected.lesson.id, date: selected.date, period: selected.lesson.period.number }} />}
  </section>;
}
