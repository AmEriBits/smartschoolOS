"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { useWorkspaceSession } from "@/lib/use-workspace-session";

type Status = "NOT_STARTED" | "IN_PROGRESS" | "COVERED";
type TopicDraft = { title: string; objectives: string };
type Topic = TopicDraft & { id: string; sequence: number; status?: Status; notes?: string;
  coverage?: { offeringId: string; status: Status }[] };
type Plan = { id: string; title: string; overview: string; status: "DRAFT" | "PUBLISHED"; revision: number;
  gradeId: string; subjectId: string; termId: string; grade: { name: string }; subject: { name: string }; term: { name: string }; topics: Topic[] };
type Offering = { id: string; subjectId: string; termId: string; classArm: { gradeId: string; name: string; campus: { name: string } } };
type AdminData = { grades: { id: string; name: string }[]; subjects: { id: string; name: string }[];
  terms: { id: string; name: string; academicYear: { name: string } }[]; plans: Plan[]; offerings: Offering[] };
type ViewPlan = { id: string; offeringId: string; assignmentId?: string; title: string; overview: string; subject: string;
  className: string; campus: string; term: string; topics: Topic[] };
const emptyTopic = (): TopicDraft => ({ title: "", objectives: "" });
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
const errorText = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";
const statusLabel = (s: Status) => ({ NOT_STARTED: "Not started", IN_PROGRESS: "In progress", COVERED: "Covered" })[s];

export function AdminCurriculum({ slug }: { slug: string }) {
  const [client] = useState(getSupabaseBrowserClient);
  const [session, setSession] = useWorkspaceSession();
  const [data, setData] = useState<AdminData | null>(null);
  const [editing, setEditing] = useState<Plan | "new" | null>(null);
  const [gradeId, setGrade] = useState("");
  const [subjectId, setSubject] = useState("");
  const [termId, setTerm] = useState("");
  const [title, setTitle] = useState("");
  const [overview, setOverview] = useState("");
  const [topics, setTopics] = useState<TopicDraft[]>([emptyTopic()]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const base = `/schools/${encodeURIComponent(slug)}/curriculum`;
  useEffect(() => {
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, [client, setSession]);
  useEffect(() => {
    if (!session) return;
    let active = true;
    void apiRequest<AdminData>(base + "/admin", { headers: headers(session.access_token), cache: "no-store" })
      .then(result => { if (active) setData(result); }).catch(e => { if (active) setMessage(errorText(e)); });
    return () => { active = false; };
  }, [base, session]);
  async function reload() {
    if (!session) return;
    setData(await apiRequest<AdminData>(base + "/admin", { headers: headers(session.access_token), cache: "no-store" }));
  }
  function edit(plan: Plan | "new") {
    setEditing(plan); setMessage("");
    setGrade(plan === "new" ? "" : plan.gradeId); setSubject(plan === "new" ? "" : plan.subjectId);
    setTerm(plan === "new" ? "" : plan.termId); setTitle(plan === "new" ? "" : plan.title);
    setOverview(plan === "new" ? "" : plan.overview);
    setTopics(plan === "new" ? [emptyTopic()] : plan.topics.map(t => ({ title: t.title, objectives: t.objectives })));
  }
  function changeTopic(index: number, patch: Partial<TopicDraft>) {
    setTopics(prev => prev.map((t, i) => i === index ? { ...t, ...patch } : t));
  }
  function moveTopic(index: number, offset: number) {
    setTopics(prev => {
      const next = [...prev]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; return next;
    });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!session || !editing) return;
    setBusy(true); setMessage("");
    try {
      const body = { title, overview, topics: topics.map(t => ({ title: t.title.trim(), objectives: t.objectives })) };
      await apiRequest(editing === "new" ? base : `${base}/${editing.id}`, {
        method: editing === "new" ? "POST" : "PUT", headers: headers(session.access_token),
        body: JSON.stringify(editing === "new" ? { ...body, gradeId, subjectId, termId } : { ...body, revision: editing.revision }),
      });
      setEditing(null); await reload(); setMessage("Curriculum draft saved.");
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  async function publish(plan: Plan) {
    if (!session || !window.confirm("Publish this syllabus? Published topics are fixed in v1.")) return;
    setBusy(true); setMessage("");
    try {
      await apiRequest(`${base}/${plan.id}/publish`, { method: "POST", headers: headers(session.access_token),
        body: JSON.stringify({ revision: plan.revision }) });
      await reload(); setMessage("Curriculum published to connected workspaces.");
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  return <main className="tt-page">
    <Link href={`/s/${encodeURIComponent(slug)}/workspace/school-admin/dashboard`}>← School dashboard</Link>
    <header className="tt-heading"><div><span className="tt-kicker">ACADEMICS · SCHOOL ADMIN</span><h1>Curriculum library</h1>
      <p>Plan term syllabuses by grade and subject, publish topics and monitor class coverage.</p></div>
      {data && !editing && <button className="curr-button" onClick={() => edit("new")}>New curriculum</button>}</header>
    {message && <p className="tt-message" role="status">{message}</p>}
    {!session && <p>Sign in through your school administrator workspace to continue.</p>}
    {editing && <section className="tt-card"><h2>{editing === "new" ? "Create curriculum" : "Edit draft"}</h2>
      <form className="curr-form" onSubmit={e => void save(e)}>
        <div className="curr-fields">
          <label>Grade<select required disabled={editing !== "new"} value={gradeId} onChange={e => setGrade(e.target.value)}>
            <option value="">Choose grade</option>{data?.grades.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label>Subject<select required disabled={editing !== "new"} value={subjectId} onChange={e => setSubject(e.target.value)}>
            <option value="">Choose subject</option>{data?.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Term<select required disabled={editing !== "new"} value={termId} onChange={e => setTerm(e.target.value)}>
            <option value="">Choose term</option>{data?.terms.map(t => <option key={t.id} value={t.id}>{t.academicYear.name} · {t.name}</option>)}</select></label>
        </div>
        <label>Syllabus title<input required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label>Overview<textarea maxLength={5000} value={overview} onChange={e => setOverview(e.target.value)} /></label>
        <h3>Topics and learning objectives</h3>
        {topics.map((t, i) => <div className="curr-topic-edit" key={i}>
          <label>Topic {i + 1}<input required maxLength={160} value={t.title} onChange={e => changeTopic(i, { title: e.target.value })} /></label>
          <label>Learning objectives<textarea maxLength={3000} value={t.objectives} onChange={e => changeTopic(i, { objectives: e.target.value })} /></label>
          <div className="tt-actions"><button type="button" disabled={!i} onClick={() => moveTopic(i, -1)}>Move up</button>
            <button type="button" disabled={i === topics.length - 1} onClick={() => moveTopic(i, 1)}>Move down</button>
            <button type="button" onClick={() => setTopics(prev => prev.filter((_, n) => n !== i))}>Remove</button></div>
        </div>)}
        <div className="tt-actions"><button type="button" disabled={topics.length >= 200} onClick={() => setTopics(prev => [...prev, emptyTopic()])}>Add topic</button>
          <button disabled={busy}>Save draft</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div>
      </form></section>}
    {data && !editing && <section className="curr-grid">{data.plans.length ? data.plans.map(p => {
      const classes = data.offerings.filter(o => o.subjectId === p.subjectId && o.termId === p.termId && o.classArm.gradeId === p.gradeId);
      return <article className="tt-card" key={p.id}><span className="tt-kicker">{p.grade.name} · {p.subject.name} · {p.term.name}</span>
        <h2>{p.title}</h2><p>{p.status} · {p.topics.length} topics</p><p>{p.overview}</p>
        <ol className="curr-topics">{p.topics.map(t => <li key={t.id}><strong>{t.title}</strong><p>{t.objectives}</p></li>)}</ol>
        {p.status === "PUBLISHED" && classes.map(c => {
          const covered = p.topics.filter(t => t.coverage?.some(x => x.offeringId === c.id && x.status === "COVERED")).length;
          return <div className="curr-progress" key={c.id}><span>{c.classArm.name} · {c.classArm.campus.name}</span>
            <strong>{covered}/{p.topics.length} covered</strong><progress max={p.topics.length || 1} value={covered} /></div>;
        })}
        {p.status === "DRAFT" && <div className="tt-actions"><button onClick={() => edit(p)}>Edit draft</button>
          <button disabled={busy || !p.topics.length} onClick={() => void publish(p)}>Publish</button></div>}
      </article>;
    }) : <p>No curricula yet. Create a syllabus to get started.</p>}</section>}
  </main>;
}

function TopicProgress({ topic, assignmentId, slug, token, onSaved }: { topic: Topic; assignmentId: string; slug: string; token: string; onSaved: (status: Status, notes: string) => void }) {
  const [status, setStatus] = useState<Status>(topic.status ?? "NOT_STARTED");
  const [notes, setNotes] = useState(topic.notes ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setMessage("");
    try {
      await apiRequest(`/schools/${encodeURIComponent(slug)}/curriculum/teacher/${assignmentId}/topics/${topic.id}`, {
        method: "PUT", headers: headers(token), body: JSON.stringify({ status, notes }),
      });
      onSaved(status, notes); setMessage("Coverage saved.");
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  return <li><strong>{topic.title}</strong><p>{topic.objectives}</p>
    <div className="curr-fields"><label>Coverage<select value={status} onChange={e => setStatus(e.target.value as Status)}>
      {(["NOT_STARTED", "IN_PROGRESS", "COVERED"] as Status[]).map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></label>
      <label>Teaching notes<textarea maxLength={3000} value={notes} onChange={e => setNotes(e.target.value)} /></label></div>
    <button disabled={busy} onClick={() => void save()}>Save coverage</button>{message && <small role="status">{message}</small>}
  </li>;
}

export function WorkspaceCurriculum({ role, slug, token }: { role: "teacher" | "student" | "parent"; slug?: string; token: string }) {
  const [plans, setPlans] = useState<ViewPlan[]>([]);
  const [children, setChildren] = useState<{ relationshipId: string; child: string; school: string; plans: ViewPlan[] }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const path = role === "parent" ? "/parent/curriculum" : `/schools/${encodeURIComponent(slug ?? "")}/curriculum/${role}`;
    void apiRequest<ViewPlan[] | typeof children>(path, { headers: headers(token), cache: "no-store" })
      .then(result => { if (!active) return; if (role === "parent") setChildren(result as typeof children); else setPlans(result as ViewPlan[]); })
      .catch(e => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [role, slug, token]);
  function renderPlans(items: ViewPlan[]) {
    return items.length ? items.map(p => <details className="curr-plan" key={p.offeringId}>
      <summary><strong>{p.subject} · {p.className}</strong> <span>{p.term}</span></summary>
      <h3>{p.title}</h3><p>{p.overview}</p>
      <p>{p.topics.filter(t => t.status === "COVERED").length}/{p.topics.length} topics covered</p>
      <ol className="curr-topics">{p.topics.map(t => role === "teacher" && slug && p.assignmentId ?
        <TopicProgress key={t.id} topic={t} slug={slug} token={token} assignmentId={p.assignmentId}
          onSaved={(status, notes) => setPlans(prev => prev.map(plan => plan.offeringId === p.offeringId ?
            { ...plan, topics: plan.topics.map(topic => topic.id === t.id ? { ...topic, status, notes } : topic) } : plan))} /> :
        <li key={t.id}><strong>{t.title}</strong><p>{t.objectives}</p><small>{statusLabel(t.status ?? "NOT_STARTED")}</small></li>)}</ol>
    </details>) : <p>No published syllabuses available yet.</p>;
  }
  return <section className="tt-card tt-workspace"><span className="tt-kicker">ACADEMICS</span><h2>Curriculum & syllabus</h2>
    {error ? <p role="alert">{error}</p> : role === "parent" ? children.length ? children.map(c =>
      <div key={c.relationshipId}><h3>{c.child} · {c.school}</h3>{renderPlans(c.plans)}</div>) : <p>No linked academic syllabuses available.</p> : renderPlans(plans)}
  </section>;
}
