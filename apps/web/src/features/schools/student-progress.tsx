"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Summary = {
  student: { id: string; firstName: string; lastName: string; studentNumber?: string | null };
  attendance: { present: number; absent: number; late: number; excused: number; total: number };
  assessments: { published: number; submitted: number; marked: number; pending: number; averagePercent: number | null };
  curriculum: { covered: number; total: number; percent: number | null };
  reportCard: null | { subjects: { subject: string; scorePercent: number | null; gradeLabel: string | null; teacherComment: string | null }[] };
};
type ParentStudentProgress = { student: Summary["student"]; enrollment: { classArm: { name: string; grade: string }; academicYear: string } | null; term?: { name: string } | null; summary: Summary | null };
type Response = { classArm?: { name: string; grade: string }; term?: { name: string } | null; students?: ParentStudentProgress[] | Summary[]; summary?: Summary | null; enrollment?: { classArm: { name: string; grade: string }; academicYear: string } | null };

function Metrics({ item }: { item: Summary }) {
  return <div className="progress-metrics">
    <article><strong>{item.attendance.total ? `${Math.round(((item.attendance.present + item.attendance.late + item.attendance.excused) / item.attendance.total) * 100)}%` : "—"}</strong><span>Attendance</span><small>{item.attendance.present} present · {item.attendance.absent} absent · {item.attendance.late} late · {item.attendance.excused} excused</small></article>
    <article><strong>{item.assessments.averagePercent === null ? "—" : `${item.assessments.averagePercent}%`}</strong><span>Assessment average</span><small>{item.assessments.marked} marked · {item.assessments.pending} awaiting marks</small></article>
    <article><strong>{item.curriculum.percent === null ? "—" : `${item.curriculum.percent}%`}</strong><span>Curriculum covered</span><small>{item.curriculum.covered} of {item.curriculum.total} topics</small></article>
  </div>;
}

function PublishedReport({ item }: { item: Summary }) {
  if (!item.reportCard) return null;
  return <div className="progress-report"><strong>Published report card</strong>{item.reportCard.subjects.map((subject) => <p key={subject.subject}>{subject.subject}: {subject.gradeLabel ?? (subject.scorePercent === null ? "No score" : `${subject.scorePercent}%`)}{subject.teacherComment ? ` · ${subject.teacherComment}` : ""}</p>)}</div>;
}

export function StudentProgress({ schoolSlug, token, role, assignmentId }: { schoolSlug: string; token: string; role: "student" | "parent" | "teacher"; assignmentId?: string }) {
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const suffix = role === "teacher" ? `/teacher?assignmentId=${encodeURIComponent(assignmentId ?? "")}` : `/${role}`;
    void apiRequest<Response>(`/schools/${encodeURIComponent(schoolSlug)}/progress${suffix}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(setData).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Progress could not be loaded."));
  }, [assignmentId, role, schoolSlug, token]);
  return <section className="student-class-card" aria-label="Student progress">
    <p className="student-eyebrow">Progress</p><h2>Learning snapshot</h2>
    {error ? <p role="status">{error}</p> : !data ? <p role="status">Loading progress…</p> : role === "parent" ? ((data.students ?? []).length ? (data.students as ParentStudentProgress[]).map((item) => <div key={item.student.id} className="progress-student"><h3>{item.student.firstName} {item.student.lastName}</h3>{item.enrollment ? <p>{item.enrollment.classArm.grade} · {item.enrollment.classArm.name} · {item.term?.name}</p> : <p>No active class placement.</p>}{item.summary ? <><Metrics item={item.summary} /><PublishedReport item={item.summary} /></> : null}</div>) : <p>No linked children have academic access enabled.</p>) : role === "student" ? (data.summary ? <><p>{data.enrollment?.classArm.grade} · {data.enrollment?.classArm.name} · {data.term?.name}</p><Metrics item={data.summary} /><PublishedReport item={data.summary} /></> : <p>No active class placement yet.</p>) : <><h3>{data.classArm?.grade} · {data.classArm?.name}{data.term ? ` · ${data.term.name}` : ""}</h3>{(data.students as Summary[] | undefined)?.map((item) => <div className="progress-student" key={item.student.id}><h4>{item.student.firstName} {item.student.lastName}</h4><Metrics item={item} /><PublishedReport item={item} /></div>)}</>}
  </section>;
}

export function AdminProgressPage({ slug }: { slug: string }) {
  const [token, setToken] = useState("");
  useEffect(() => {
    let active = true;
    void import("@/lib/supabase").then(({ getSupabaseBrowserClient }) => getSupabaseBrowserClient()?.auth.getSession()).then((result) => { if (active) setToken(result?.data.session?.access_token ?? ""); });
    return () => { active = false; };
  }, []);
  return token ? <AdminStudentProgress schoolSlug={slug} token={token} /> : <main className="student-workspace"><div className="student-content"><section className="student-empty-state"><h1>Student progress</h1><p>Sign in as a school administrator to view class progress.</p></section></div></main>;
}

export function AdminStudentProgress({ schoolSlug, token }: { schoolSlug: string; token: string }) {
  const [classes, setClasses] = useState<{ id: string; name: string; grade: { name: string }; academicYear: { name: string } }[]>([]);
  const [selected, setSelected] = useState("");
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void apiRequest<{ classArms: typeof classes }>(`/schools/${encodeURIComponent(schoolSlug)}/setup`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then((result) => { setClasses(result.classArms); setSelected(result.classArms[0]?.id ?? ""); }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Classes could not be loaded.")); }, [schoolSlug, token]);
  useEffect(() => { if (!selected) return; void apiRequest<Response>(`/schools/${encodeURIComponent(schoolSlug)}/progress/admin?classArmId=${encodeURIComponent(selected)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then(setData).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Progress could not be loaded.")); }, [schoolSlug, selected, token]);
  return <main className="student-workspace"><div className="student-content"><section className="student-welcome"><p className="student-eyebrow">School admin</p><h1>Student progress</h1><p>Review attendance, assessment results and curriculum coverage for a class.</p></section><section className="student-class-card"><label htmlFor="progress-class">Class</label><select id="progress-class" value={selected} onChange={(event) => setSelected(event.target.value)}>{classes.map((item) => <option key={item.id} value={item.id}>{item.grade.name} · {item.name} · {item.academicYear.name}</option>)}</select>{error ? <p role="alert">{error}</p> : null}{!data ? <p role="status">Choose a class to load progress.</p> : <><h2>{data.classArm?.grade} · {data.classArm?.name}{data.term ? ` · ${data.term.name}` : ""}</h2>{(data.students ?? []).length ? (data.students as Summary[]).map((item) => <div className="progress-student" key={item.student.id}><h3>{item.student.firstName} {item.student.lastName}</h3><Metrics item={item} /><PublishedReport item={item} /></div>) : <p>No active students in this class.</p>}</>}</section></div></main>;
}
