"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { apiRequest } from "@/lib/api";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import Link from "next/link";

type AssessmentKind = "ASSIGNMENT" | "QUIZ" | "TEST" | "EXAM";
type Result = { id: string; studentId: string; response: string | null; submittedAt: string | null; score: number | null; gradeLabel: string | null; feedback: string | null; markedAt: string | null; version: number };
type Assessment = { id: string; kind: AssessmentKind; status: "DRAFT" | "PUBLISHED"; title: string; instructions: string; maxScore: number; dueAt: string | null; publishedAt: string | null; subjectOffering: { subject: { name: string }; classArm: { name: string; grade: { name: string } }; term: { name: string; academicYear: { name: string } } }; result?: Omit<Result, "studentId" | "response" | "version"> & { response?: string | null; version?: number } | null; results?: Result[] };
type Student = { id: string; firstName: string; lastName: string; studentNumber?: string | null };
type Assignment = { id: string; subjectOffering: { subject: { name: string }; classArm: { id: string; name: string; grade: { name: string }; studentEnrollments: { student: Student }[] }; term: { name: string; academicYear: { name: string } } }; assessments: Assessment[] };
type Band = { label: string; minPercent: number; maxPercent: number };

function useLoad<T>(url: string, token: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await apiRequest<T>(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load assessments."); }
    finally { setLoading(false); }
  }, [token, url]);
  useEffect(() => {
    let active = true;
    void apiRequest<T>(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then((result) => { if (active) { setData(result); setError(""); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load assessments."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, url]);
  return { data, setData, error, setError, loading, load };
}

export function TeacherAssessments({ slug, token }: { slug: string; token: string }) {
  const base = `/schools/${encodeURIComponent(slug)}/assessments`;
  const { data, error, setError, loading, load } = useLoad<{ assignments: Assignment[] }>(`${base}/teacher`, token);
  const [assignmentId, setAssignmentId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const assignment = data?.assignments.find((item) => item.id === assignmentId) ?? data?.assignments[0];
  const assessment = assignment?.assessments.find((item) => item.id === selectedId) ?? assignment?.assessments[0];

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!assignment) return;
    const element = event.currentTarget;
    const form = new FormData(element); setBusy("create"); setError(""); setNotice("");
    try {
      await apiRequest(base, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ assignmentId: assignment.id, kind: form.get("kind"), title: form.get("title"), instructions: form.get("instructions"), maxScore: Number(form.get("maxScore")), dueAt: form.get("dueAt") || undefined }) });
      element.reset(); setNotice("Assessment saved as a draft."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save assessment."); }
    finally { setBusy(""); }
  }

  async function publish(id: string) {
    setBusy(id); setError("");
    try { await apiRequest(`${base}/${id}/publish`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }); setNotice("Assessment shared with the class."); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not share assessment."); }
    finally { setBusy(""); }
  }

  async function mark(event: FormEvent<HTMLFormElement>, studentId: string, result?: Result) {
    event.preventDefault(); if (!assessment) return;
    const form = new FormData(event.currentTarget); setBusy(studentId); setError("");
    try {
      await apiRequest(`${base}/${assessment.id}/results/${studentId}`, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ score: Number(form.get("score")), feedback: form.get("feedback"), version: (result?.version ?? 0) + 1 }) });
      setNotice("Result saved. The student and linked family can now see it."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save result."); }
    finally { setBusy(""); }
  }

  return <section className="assessment-panel">
    <header className="assessment-heading"><div><span className="assessment-eyebrow">ASSESSMENTS & GRADES</span><h2>Class work and results</h2><p>Create an assessment for an assigned class, share it, then record marks and feedback.</p></div><button type="button" onClick={() => void load()} disabled={loading}>Refresh</button></header>
    {error ? <p className="assessment-alert" role="alert">{error}</p> : null}{notice ? <p className="assessment-notice" role="status">{notice}</p> : null}
    {loading && !data ? <p>Loading assigned classes…</p> : !assignment ? <p className="assessment-empty">No active class assignments are available for assessments yet.</p> : <>
      <label className="assessment-field">Assigned class<DropdownSelect value={assignment.id} onValueChange={(id) => { setAssignmentId(id); setSelectedId(""); }} emptyMessage="Ask an administrator to assign a subject to your class.">{data?.assignments.map((item) => <option key={item.id} value={item.id}>{item.subjectOffering.classArm.grade.name} {item.subjectOffering.classArm.name} · {item.subjectOffering.subject.name} · {item.subjectOffering.term.academicYear.name} {item.subjectOffering.term.name}</option>)}</DropdownSelect></label>
      <form className="assessment-form" onSubmit={(event) => void create(event)}>
        <h3>Create assessment</h3><div className="assessment-form-grid">
          <label>Type<select name="kind" defaultValue="ASSIGNMENT"><option value="ASSIGNMENT">Assignment</option><option value="QUIZ">Quiz</option><option value="TEST">Test</option><option value="EXAM">Exam</option></select></label>
          <label>Maximum score<input name="maxScore" type="number" min="1" max="1000" defaultValue="100" required /></label>
          <label>Title<input name="title" maxLength={120} placeholder="e.g. Fractions and ratios" required /></label>
          <label>Due date<input name="dueAt" type="date" /></label>
          <label className="assessment-span">Instructions<textarea name="instructions" rows={4} maxLength={10000} placeholder="What should students complete or prepare?" required /></label>
        </div><button className="assessment-primary" disabled={busy === "create"}>{busy === "create" ? "Saving…" : "Save draft"}</button>
      </form>
      <div className="assessment-list-head"><h3>Class assessments</h3><span>{assignment.assessments.length} total</span></div>
      {assignment.assessments.length ? assignment.assessments.map((item) => <article className={`assessment-item${assessment?.id === item.id ? " is-selected" : ""}`} key={item.id}>
        <button className="assessment-item-select" type="button" onClick={() => setSelectedId(item.id)}><span><b>{item.title}</b><small>{item.kind} · {item.maxScore} points{item.dueAt ? ` · Due ${new Date(item.dueAt).toLocaleDateString()}` : ""}</small></span><i className={`assessment-status ${item.status.toLowerCase()}`}>{item.status === "DRAFT" ? "Draft" : "Shared"}</i></button>
        {item.status === "DRAFT" ? <button className="assessment-secondary" type="button" onClick={() => void publish(item.id)} disabled={busy === item.id}>{busy === item.id ? "Sharing…" : "Share with class"}</button> : null}
      </article>) : <p className="assessment-empty">No assessments here yet. Save a draft above to get started.</p>}
      {assessment?.status === "PUBLISHED" ? <section className="assessment-marking"><div className="assessment-list-head"><h3>{assessment.title} · class register</h3><span>{assignment.subjectOffering.classArm.studentEnrollments.length} students</span></div>
        {assignment.subjectOffering.classArm.studentEnrollments.map(({ student }) => { const result = assessment.results?.find((item) => item.studentId === student.id); return <form className="assessment-mark-row" key={student.id} onSubmit={(event) => void mark(event, student.id, result)}>
          <div className="assessment-student"><b>{student.firstName} {student.lastName}</b><small>{result?.submittedAt ? "Response submitted" : "No response recorded"}{result?.response ? ` · ${result.response.slice(0, 80)}` : ""}</small></div>
          <label className="assessment-score">Score<input aria-label={`Score for ${student.firstName} ${student.lastName}`} name="score" type="number" min="0" max={assessment.maxScore} defaultValue={result?.score ?? ""} required /></label>
          <label className="assessment-feedback">Feedback<input aria-label={`Feedback for ${student.firstName} ${student.lastName}`} name="feedback" maxLength={4000} defaultValue={result?.feedback ?? ""} placeholder="Optional feedback" /></label>
          <button className="assessment-secondary" disabled={busy === student.id}>{result?.markedAt ? "Update mark" : "Save mark"}</button>
          {result?.markedAt ? <span className="assessment-grade">{result.score}/{assessment.maxScore} · {result.gradeLabel ?? "No grade band"}</span> : null}
        </form>; })}
      </section> : null}
    </>}
  </section>;
}

export function StudentAssessments({ slug, token }: { slug: string; token: string }) {
  const base = `/schools/${encodeURIComponent(slug)}/assessments`;
  const { data, error, setError, loading, load } = useLoad<{ assessments: Assessment[] }>(`${base}/student`, token);
  const [busy, setBusy] = useState(""); const [notice, setNotice] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>, assessment: Assessment) {
    event.preventDefault(); const response = String(new FormData(event.currentTarget).get("response") ?? ""); setBusy(assessment.id); setError("");
    try { await apiRequest(`${base}/${assessment.id}/submit`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ response }) }); setNotice("Your response has been submitted."); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not submit your response."); }
    finally { setBusy(""); }
  }
  return <section className="assessment-panel"><header className="assessment-heading"><div><span className="assessment-eyebrow">YOUR LEARNING</span><h2>Assessments & results</h2><p>See shared work, submit responses, and review marks and teacher feedback.</p></div></header>
    {error ? <p className="assessment-alert" role="alert">{error}</p> : null}{notice ? <p className="assessment-notice" role="status">{notice}</p> : null}
    {loading && !data ? <p>Loading assessments…</p> : !data?.assessments.length ? <p className="assessment-empty">Your teachers haven’t shared any assessments yet.</p> : <div className="assessment-cards">{data.assessments.map((item) => <article className="assessment-student-card" key={item.id}><div className="assessment-list-head"><div><span className="assessment-eyebrow">{item.subjectOffering.subject.name} · {item.subjectOffering.term.name}</span><h3>{item.title}</h3></div><b>{item.maxScore} points</b></div><p>{item.instructions}</p>{item.dueAt ? <small>Due {new Date(item.dueAt).toLocaleDateString()}</small> : null}
      {item.result?.markedAt ? <div className="assessment-result"><b>Your result: {item.result.score}/{item.maxScore} {item.result.gradeLabel ? `· ${item.result.gradeLabel}` : ""}</b>{item.result.feedback ? <p>{item.result.feedback}</p> : null}</div> : item.result?.submittedAt ? <p className="assessment-notice">Response submitted. Waiting for your teacher to mark it.</p> : <form className="assessment-form" onSubmit={(event) => void submit(event, item)}><label>Your response<textarea name="response" rows={4} maxLength={20000} required placeholder="Write your response here…" /></label><button className="assessment-primary" disabled={busy === item.id}>{busy === item.id ? "Submitting…" : "Submit response"}</button></form>}
    </article>)}</div>}
  </section>;
}

export function FamilyAssessments({ token }: { token: string }) {
  const { data, error, loading, load } = useLoad<{ children: { school: { name: string }; studentId: string; student: { firstName: string; lastName: string }; assessments: Assessment[] }[] }>("/parent/assessments", token);
  return <section className="assessment-panel"><header className="assessment-heading"><div><span className="assessment-eyebrow">FAMILY PROGRESS</span><h2>Assessment results</h2><p>Results are shown only for children with academic access enabled on their school link.</p></div><button onClick={() => void load()} type="button" disabled={loading}>Refresh</button></header>
    {error ? <p className="assessment-alert" role="alert">{error}</p> : null}{loading && !data ? <p>Loading results…</p> : !data?.children.length ? <p className="assessment-empty">No linked children have shared academic results available.</p> : <div className="assessment-cards">{data.children.map((child) => <article className="assessment-student-card" key={`${child.school.name}-${child.studentId}`}><span className="assessment-eyebrow">{child.school.name} · {child.student.firstName} {child.student.lastName}</span>{child.assessments.length ? child.assessments.map((item) => <div className="assessment-family-row" key={item.id}><div><b>{item.subjectOffering.classArm.grade.name} {item.subjectOffering.classArm.name} · {item.subjectOffering.subject.name}</b><span>{item.title} · {item.subjectOffering.term.academicYear.name} {item.subjectOffering.term.name}</span>{item.result?.feedback ? <small>Teacher feedback: {item.result.feedback}</small> : null}</div><strong>{item.result?.markedAt ? `${item.result.score}/${item.maxScore}${item.result.gradeLabel ? ` · ${item.result.gradeLabel}` : ""}` : item.result?.submittedAt ? "Submitted" : "Not submitted"}</strong></div>) : <p className="assessment-empty">No results have been shared for this child yet.</p>}</article>)}</div>}
  </section>;
}

export function AdminAssessments({ slug, token }: { slug: string; token: string }) {
  const base = `/schools/${encodeURIComponent(slug)}/assessments`;
  const { data, error, setError, loading, load } = useLoad<{ bands: (Band & { id: string })[]; assessments: (Assessment & { summary: { submissions: number; marked: number; average: number | null } })[] }>(`${base}/admin`, token);
  const [notice, setNotice] = useState("");
  return <section className="assessment-panel"><header className="assessment-heading"><div><span className="assessment-eyebrow">SCHOOL ADMINISTRATION</span><h2>Grading and class summaries</h2><p>Set the school grading bands and review assessment progress across classes.</p></div><button type="button" onClick={() => void load()} disabled={loading}>Refresh</button></header>
    {error ? <p className="assessment-alert" role="alert">{error}</p> : null}{notice ? <p className="assessment-notice" role="status">{notice}</p> : null}
    <GradingScaleEditor key={JSON.stringify(data?.bands ?? [])} initialBands={data?.bands ?? []} base={base} token={token} onSaved={async () => { setNotice("School grading scale saved."); await load(); }} onError={setError} />
    <div className="assessment-list-head"><h3>Assessment activity</h3><span>{data?.assessments.length ?? 0} assessments</span></div>
    {loading && !data ? <p>Loading class summaries…</p> : data?.assessments.length ? <div className="assessment-table-wrap"><table className="assessment-table"><thead><tr><th>Assessment</th><th>Class</th><th>State</th><th>Submitted</th><th>Marked</th><th>Average</th></tr></thead><tbody>{data.assessments.map((item) => <tr key={item.id}><td>{item.title}<small>{item.kind} · {item.subjectOffering.subject.name}</small></td><td>{item.subjectOffering.classArm.grade.name} {item.subjectOffering.classArm.name}</td><td>{item.status === "PUBLISHED" ? "Shared" : "Draft"}</td><td>{item.summary.submissions}</td><td>{item.summary.marked}</td><td>{item.summary.average === null ? "—" : `${item.summary.average}/${item.maxScore}`}</td></tr>)}</tbody></table></div> : <p className="assessment-empty">No assessment activity has been recorded yet.</p>}
  </section>;
}

function GradingScaleEditor({ initialBands, base, token, onSaved, onError }: { initialBands: Band[]; base: string; token: string; onSaved: () => Promise<void>; onError: (message: string) => void }) {
  const [bands, setBands] = useState<Band[]>(() => initialBands.map(({ label, minPercent, maxPercent }) => ({ label, minPercent, maxPercent })));
  const [busy, setBusy] = useState(false);
  function patchBand(index: number, field: keyof Band, value: string) { setBands((current) => current.map((band, i) => i === index ? { ...band, [field]: field === "label" ? value : Number(value) } : band)); }
  async function saveScale(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); onError("");
    try { await apiRequest(`${base}/grading-scale`, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ bands }) }); await onSaved(); }
    catch (e) { onError(e instanceof Error ? e.message : "Could not save grading scale."); }
    finally { setBusy(false); }
  }
  return <form className="assessment-form" onSubmit={(event) => void saveScale(event)}><div className="assessment-list-head"><h3>Grading scale</h3><button className="assessment-secondary" type="button" onClick={() => setBands((current) => [...current, { label: "", minPercent: 0, maxPercent: 0 }])}>Add band</button></div>
    {bands.length ? bands.map((band, index) => <div className="assessment-band-row" key={index}><label>Grade label<input value={band.label} onChange={(event) => patchBand(index, "label", event.target.value)} maxLength={20} required placeholder="e.g. A" /></label><label>Minimum %<input type="number" min="0" max="100" value={band.minPercent} onChange={(event) => patchBand(index, "minPercent", event.target.value)} required /></label><label>Maximum %<input type="number" min="0" max="100" value={band.maxPercent} onChange={(event) => patchBand(index, "maxPercent", event.target.value)} required /></label><button className="assessment-remove" type="button" onClick={() => setBands((current) => current.filter((_, i) => i !== index))} aria-label={`Remove ${band.label || "grade"} band`}>Remove</button></div>) : <p className="assessment-empty">No grading bands yet. Add ranges such as A 80–100, B 70–79.</p>}
    <button className="assessment-primary" disabled={busy || bands.length === 0}>{busy ? "Saving…" : "Save grading scale"}</button>
  </form>;
}

export function AdminAssessmentsPage({ slug }: { slug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const [session, setSession] = useWorkspaceSession();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => { setSession(next); setReady(true); });
    return () => subscription.unsubscribe();
  }, [supabase, setSession]);
  return <main className="assessment-page"><header className="school-setup-header"><div><p className="setup-eyebrow">SCHOOL ADMINISTRATOR · ACADEMICS</p></div><ThemeToggle /></header>
    <Link href={`/s/${encodeURIComponent(slug)}/workspace/school-admin/dashboard`}>← School dashboard</Link>
    {!supabase ? <p>Sign in is not configured for this school workspace.</p> : !ready ? <p>Loading your school workspace…</p> : !session ? <p>Sign in to manage this school’s assessment rules.</p> : <AdminAssessments slug={slug} token={session.access_token} />}
  </main>;
}
