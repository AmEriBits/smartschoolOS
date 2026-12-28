"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AiTeachingAssistant } from "./ai-teaching-assistant";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";

type Status = "DRAFT" | "READY" | "COMPLETED";
type Resource = { id: string; name: string; description: string; contentType: string; sizeBytes: number };
type Assignment = { id: string; subject: string; className: string; term: string; topics: { id: string; title: string; objectives: string }[] };
type Lesson = { id: string; assignmentId: string; topicId: string | null; title: string; objectives: string; teacherNotes: string;
  studentSummary: string; lessonDate: string | null; durationMinutes: number; status: Status; sharedAt: string | null; revision: number;
  resources: { resource: Resource }[] };
type TeacherData = { assignments: Assignment[]; lessons: Lesson[]; resources: Resource[] };
type StudentLesson = { id: string; title: string; objectives: string; studentSummary: string; lessonDate: string | null;
  durationMinutes: number; assignment: { subjectOffering: { subject: { name: string }; classArm: { name: string } } };
  resources: { resource: Resource }[] };
type Draft = { assignmentId: string; topicId: string; title: string; objectives: string; teacherNotes: string; studentSummary: string;
  lessonDate: string; durationMinutes: number; status: Status; shared: boolean; resourceIds: string[] };
const blank = (): Draft => ({ assignmentId: "", topicId: "", title: "", objectives: "", teacherNotes: "", studentSummary: "",
  lessonDate: "", durationMinutes: 45, status: "DRAFT", shared: false, resourceIds: [] });
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
const errorText = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";

export function LessonPlanner({ slug, token, role }: { slug: string; token: string; role: "teacher" | "student" }) {
  const [data, setData] = useState<TeacherData | null>(null);
  const [studentLessons, setStudentLessons] = useState<StudentLesson[]>([]);
  const [draft, setDraft] = useState<Draft>(blank);
  const [editing, setEditing] = useState<Lesson | "new" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [description, setDescription] = useState("");
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const base = `/schools/${encodeURIComponent(slug)}/lesson-planner`;
  useEffect(() => {
    let active = true;
    void apiRequest<TeacherData | StudentLesson[]>(`${base}/${role}`, { headers: headers(token), cache: "no-store" })
      .then(result => { if (!active) return; if (role === "teacher") setData(result as TeacherData); else setStudentLessons(result as StudentLesson[]); })
      .catch(e => { if (active) setMessage(errorText(e)); });
    return () => { active = false; };
  }, [base, role, token]);
  async function reload() {
    if (role === "teacher") setData(await apiRequest<TeacherData>(base + "/teacher", { headers: headers(token), cache: "no-store" }));
  }
  function start(lesson: Lesson | "new") {
    setMessage(""); setEditing(lesson);
    setDraft(lesson === "new" ? blank() : { assignmentId: lesson.assignmentId, topicId: lesson.topicId ?? "", title: lesson.title,
      objectives: lesson.objectives, teacherNotes: lesson.teacherNotes, studentSummary: lesson.studentSummary,
      lessonDate: lesson.lessonDate?.slice(0, 10) ?? "", durationMinutes: lesson.durationMinutes, status: lesson.status,
      shared: !!lesson.sharedAt, resourceIds: lesson.resources.map(r => r.resource.id) });
  }
  function patch(value: Partial<Draft>) { setDraft(prev => ({ ...prev, ...value })); }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true); setMessage("");
    try {
      const body = { ...draft, topicId: draft.topicId || undefined, lessonDate: draft.lessonDate || undefined };
      await apiRequest(editing === "new" ? base + "/lessons" : `${base}/lessons/${editing.id}`, {
        method: editing === "new" ? "POST" : "PUT", headers: headers(token),
        body: JSON.stringify(editing === "new" ? body : { ...body, revision: editing.revision }),
      });
      setEditing(null); await reload(); setMessage("Lesson plan saved.");
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  async function upload(e: FormEvent) {
    e.preventDefault();
    const client = getSupabaseBrowserClient();
    if (!file || !client) { setMessage("Choose a file and check the Supabase configuration."); return; }
    setBusy(true); setMessage("");
    try {
      const prepared = await apiRequest<{ id: string; path: string; token: string; contentType: string; bucket: string }>(base + "/resources/prepare", {
        method: "POST", headers: headers(token), body: JSON.stringify({ name: file.name, description, sizeBytes: file.size }),
      });
      const { error } = await client.storage.from(prepared.bucket).uploadToSignedUrl(prepared.path, prepared.token, file,
        { contentType: prepared.contentType });
      if (error) throw new Error("Upload failed. Check the resource bucket configuration.");
      await apiRequest(`${base}/resources/${prepared.id}/finish`, { method: "POST", headers: headers(token) });
      setFile(null); setDescription(""); setFileKey(k => k + 1); await reload(); setMessage("Resource added to your library.");
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  async function download(id: string) {
    try {
      const result = await apiRequest<{ url: string }>(`${base}/resources/${id}/${role}-download`, { method: "POST", headers: headers(token) });
      window.location.assign(result.url);
    } catch (e) { setMessage(errorText(e)); }
  }
  const selected = data?.assignments.find(a => a.id === draft.assignmentId);
  function resourceList(resources: Resource[]) {
    return <ul className="curr-topics">{resources.map(r => <li key={r.id}><strong>{r.name}</strong>
      {r.description && <p>{r.description}</p>}<button type="button" onClick={() => void download(r.id)}>Download</button></li>)}</ul>;
  }
  return <details className="tt-card tt-workspace lesson-workspace">
    <summary><span className="tt-kicker">TEACHING & LEARNING</span><h2>{role === "teacher" ? "Lesson planner & resources" : "Shared lesson materials"}</h2></summary>
    {message && <p role="status" className="tt-message">{message}</p>}
    {role === "student" ? studentLessons.length ? studentLessons.map(l => <article className="curr-plan" key={l.id}>
      <span className="tt-kicker">{l.assignment.subjectOffering.subject.name} · {l.assignment.subjectOffering.classArm.name}</span>
      <h3>{l.title}</h3><p>{l.studentSummary}</p><p>{l.objectives}</p>{resourceList(l.resources.map(r => r.resource))}
    </article>) : <p>No lessons have been shared with your class yet.</p> : <>
      <p>Create lesson plans from published curriculum topics and share student materials with your class.</p>
      {!editing && data && <AiTeachingAssistant slug={slug} token={token} assignments={data.assignments}
        onLesson={(assignmentId, topicId, proposal) => {
          setMessage("Review and save this private lesson draft."); setEditing("new");
          setDraft({ ...blank(), assignmentId, topicId, title: proposal.title, objectives: proposal.objectives,
            studentSummary: proposal.studentSummary, teacherNotes: proposal.teacherNotes });
        }} />}
      {editing ? <section className="curr-plan"><h3>{editing === "new" ? "New lesson plan" : "Edit lesson plan"}</h3>
        <form className="curr-form" onSubmit={e => void save(e)}>
          <label>Teaching assignment<select required disabled={editing !== "new"} value={draft.assignmentId}
            onChange={e => patch({ assignmentId: e.target.value, topicId: "" })}><option value="">Choose class and subject</option>
            {data?.assignments.map(a => <option key={a.id} value={a.id}>{a.className} · {a.subject} · {a.term}</option>)}</select></label>
          <label>Curriculum topic<select value={draft.topicId} onChange={e => {
            const topic = selected?.topics.find(t => t.id === e.target.value);
            patch({ topicId: e.target.value, ...(topic && !draft.title ? { title: topic.title, objectives: topic.objectives } : {}) });
          }}><option value="">No linked topic</option>{selected?.topics.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label>Lesson title<input required maxLength={160} value={draft.title} onChange={e => patch({ title: e.target.value })} /></label>
          <label>Learning objectives<textarea maxLength={5000} value={draft.objectives} onChange={e => patch({ objectives: e.target.value })} /></label>
          <div className="curr-fields"><label>Lesson date<input type="date" value={draft.lessonDate} onChange={e => patch({ lessonDate: e.target.value })} /></label>
            <label>Duration in minutes<input type="number" required min={1} max={480} value={draft.durationMinutes} onChange={e => patch({ durationMinutes: Number(e.target.value) })} /></label>
            <label>Preparation status<select value={draft.status} onChange={e => patch({ status: e.target.value as Status })}>
              <option value="DRAFT">Draft</option><option value="READY">Ready</option><option value="COMPLETED">Completed</option></select></label></div>
          <label>Private teacher notes<textarea maxLength={20000} value={draft.teacherNotes} onChange={e => patch({ teacherNotes: e.target.value })} /></label>
          <label>Student summary<textarea maxLength={10000} value={draft.studentSummary} onChange={e => patch({ studentSummary: e.target.value })} /></label>
          <fieldset><legend>Attach library resources</legend>{data?.resources.length ? data.resources.map(r => <label className="curr-check" key={r.id}>
            <input type="checkbox" checked={draft.resourceIds.includes(r.id)} onChange={e => patch({ resourceIds: e.target.checked ?
              [...draft.resourceIds, r.id] : draft.resourceIds.filter(id => id !== r.id) })} />{r.name}</label>) : <p>Upload a resource below first.</p>}</fieldset>
          <label className="curr-check"><input type="checkbox" checked={draft.shared} onChange={e => patch({ shared: e.target.checked })} />
            Share summary and attachments with students</label>
          <div className="tt-actions"><button disabled={busy}>Save lesson</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div>
        </form>
      </section> : <><button className="curr-button" onClick={() => start("new")}>Create lesson plan</button>
        {data?.lessons.length ? data.lessons.map(l => {
          const a = data.assignments.find(x => x.id === l.assignmentId);
          return <article className="curr-plan" key={l.id}><span className="tt-kicker">{l.status} · {l.sharedAt ? "SHARED" : "PRIVATE"}</span>
            <h3>{l.title}</h3><p>{a?.className} · {a?.subject} · {l.lessonDate?.slice(0, 10) ?? "No date"}</p>
            <button className="curr-button" onClick={() => start(l)}>Edit lesson</button></article>;
        }) : <p>No lesson plans yet.</p>}</>}
      <section className="curr-plan"><h3>Teaching resource library</h3><p>PDF, Word and PowerPoint files up to 20 MB.</p>
        <form className="curr-form" onSubmit={e => void upload(e)}>
          <label>File<input key={fileKey} type="file" required accept=".pdf,.doc,.docx,.ppt,.pptx" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
          <label>Description<input maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} /></label>
          <button disabled={busy || !file}>Upload resource</button>
        </form>
        {resourceList(data?.resources ?? [])}
      </section>
    </>}
  </details>;
}
