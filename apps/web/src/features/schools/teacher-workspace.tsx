"use client";

import { LessonPlanner } from "./lesson-planner";
import { WorkspaceCurriculum } from "./curriculum-workspace";
import { WorkspaceTimetable } from "./timetable-workspace";

import Link from "next/link";
import { TeacherAttendance } from "./attendance-workspace";
import { TeacherAssessments } from "./assessment-workspaces";
import { TeacherReportCards } from "./report-cards";
import { StudentProgress } from "./student-progress";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { clearCachedView, getCachedView, isCachedViewFresh, setCachedView } from "@/lib/view-cache";

type Assignment = {
  id: string;
  subjectOffering: {
    subject: { id: string; name: string; code: string | null };
    term: {
      id: string;
      name: string;
      startsOn: string;
      endsOn: string;
      academicYear: { id: string; name: string };
    };
    classArm: {
      id: string;
      name: string;
      grade: { name: string };
      campus: { name: string };
      academicYear: { id: string; name: string };
      _count: { studentEnrollments: number };
    };
  };
  _count: { classwork: number };
};

type Classwork = {
  id: string;
  type: "LESSON" | "TASK";
  status: "DRAFT" | "SHARED";
  title: string;
  content: string;
  teacherGuide?: string | null;
  dueAt: string | null;
  sharedAt: string | null;
  createdAt: string;
};

type AssignmentDetail = {
  assignment: Omit<Assignment, "_count">;
  roster: {
    id: string;
    student: {
      id: string;
      firstName: string;
      lastName: string;
      studentNumber: string | null;
    };
  }[];
  classwork: Classwork[];
};

type TeacherWorkspaceBase = {
  school: { id: string; name: string; slug: string };
  teacher: { id: string; email: string };
};

type TeacherWorkspaceData = TeacherWorkspaceBase & (
  | {
    accessMode: "READ_ONLY";
    assignments: [];
    readOnlyAccess: {
      expiresAt: string;
      campuses: { id: string; name: string }[];
      includeClassRosters: boolean;
      classes: {
        id: string;
        name: string;
        grade: { name: string };
        campus: { name: string };
        academicYear: { name: string };
        students?: { id: string; firstName: string; lastName: string; studentNumber: string | null }[];
      }[];
    };
  }
  | {
    accessMode: "HOME";
    assignments: Assignment[];
    placements?: { id: string; startsAt: string; endsAt: string | null; kind: "TEMPORARY" | "SHARED"; active: boolean; school: { name: string; slug: string } }[];
    schoolAccessGrants: {
    id: string;
    expiresAt: string;
    targetSchool: { name: string; slug: string };
    campuses: { campus: { id: string; name: string } }[];
    classArms: {
      classArm: {
        id: string;
        name: string;
        grade: { name: string };
        campus: { name: string };
        academicYear: { name: string };
      };
    }[];
    includeClassRosters: boolean;
    }[];
  }
);

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value));
}

export function TeacherWorkspace({ schoolSlug }: { schoolSlug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const authGeneration = useRef(0);
  const cacheKey = `teacher-workspace:${schoolSlug}`;
  const [session, setSession] = useWorkspaceSession();
  const [workspace, setWorkspace] = useState<TeacherWorkspaceData | null>(null);
  const [selected, setSelected] = useState<AssignmentDetail | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [openingAssignmentId, setOpeningAssignmentId] = useState<string | null>(null);
  const [sharingClassworkId, setSharingClassworkId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadWorkspace = useCallback(async (accessToken: string, generation: number, userId: string) => {
    try {
      const data = await apiRequest<TeacherWorkspaceData>(
        `/schools/${encodeURIComponent(schoolSlug)}/teacher/workspace`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
      );
      if (generation !== authGeneration.current) return;
      setWorkspace(data);
      setCachedView(cacheKey, userId, data);
      setError("");
    } catch (loadError) {
      if (generation !== authGeneration.current) return;
      setWorkspace(null);
      clearCachedView(cacheKey, userId);
      setError(loadError instanceof Error ? loadError.message : "Could not load your teacher workspace.");
    }
  }, [cacheKey, schoolSlug]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === "INITIAL_SESSION") setAuthLoading(false);
      if (!setSession(nextSession)) return;
      const generation = ++authGeneration.current;
      setSelected(null);
      setError("");
      setNotice("");
      setAuthLoading(false);
      if (nextSession) {
        const cached = getCachedView<TeacherWorkspaceData>(cacheKey, nextSession.user.id) ?? null;
        setWorkspace(cached);
        if (isCachedViewFresh(cacheKey, nextSession.user.id)) return;
        void loadWorkspace(nextSession.access_token, generation, nextSession.user.id);
      } else {
        clearCachedView(cacheKey);
        setWorkspace(null);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [cacheKey, loadWorkspace, supabase, setSession]);

  async function openAssignment(assignmentId: string) {
    if (!session) return;
    setOpeningAssignmentId(assignmentId);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest<AssignmentDetail>(
        `/schools/${encodeURIComponent(schoolSlug)}/teacher/assignments/${encodeURIComponent(assignmentId)}`,
        { headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store" },
      );
      setSelected(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not open this class.");
    } finally {
      setOpeningAssignmentId(null);
    }
  }

  async function createClasswork(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !selected) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const dueAt = String(values.get("dueAt") ?? "");
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const created = await apiRequest<Classwork>(
        `/schools/${encodeURIComponent(schoolSlug)}/teacher/assignments/${encodeURIComponent(selected.assignment.id)}/classwork`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({
            type: String(values.get("type")),
            title: String(values.get("title") ?? ""),
            content: String(values.get("content") ?? ""),
            ...(dueAt ? { dueAt: new Date(`${dueAt}T23:59:59`).toISOString() } : {}),
          }),
        },
      );
      setSelected((current) => current ? { ...current, classwork: [created, ...current.classwork] } : current);
      setWorkspace((current) => current?.accessMode === "HOME" ? {
        ...current,
        assignments: current.assignments.map((assignment) =>
          assignment.id === selected.assignment.id
            ? { ...assignment, _count: { classwork: assignment._count.classwork + 1 } }
            : assignment,
        ),
      } : current);
      setNotice(`${created.type === "LESSON" ? "Lesson" : "Task"} saved to this class.`);
      form.reset();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this lesson or task.");
    } finally {
      setSaving(false);
    }
  }

  async function shareClasswork(classworkId: string) {
    if (!session || !selected) return;
    setSharingClassworkId(classworkId);
    setError("");
    setNotice("");
    try {
      const shared = await apiRequest<Pick<Classwork, "id" | "status" | "sharedAt">>(
        `/schools/${encodeURIComponent(schoolSlug)}/teacher/assignments/${encodeURIComponent(selected.assignment.id)}/classwork/${encodeURIComponent(classworkId)}/share`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({}),
        },
      );
      setSelected((current) => current ? {
        ...current,
        classwork: current.classwork.map((item) =>
          item.id === shared.id ? { ...item, status: shared.status, sharedAt: shared.sharedAt } : item,
        ),
      } : current);
      setNotice("Lesson or task shared with students in this class.");
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "Could not share this lesson or task.");
    } finally {
      setSharingClassworkId(null);
    }
  }

  async function signOut() {
    if (!supabase) return;
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) setError(signOutError.message);
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : "Could not sign out.");
    }
  }

  const assignedClasses = new Set(workspace?.assignments.map(({ subjectOffering }) => subjectOffering.classArm.id));
  const schoolAdminHref = workspace?.accessMode === "READ_ONLY"
    ? "/schools"
    : `/s/${encodeURIComponent(schoolSlug)}/workspace/school-admin/dashboard`;

  return (
    <main className="teacher-workspace">
      <header className="teacher-topbar">
        <Link className="wordmark" href="/" aria-label="SmartSchools home">
          <span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span>
          <span>smart<span className="wordmark-strong">schools</span></span>
        </Link>
        <div className="teacher-topbar-actions">
          {workspace ? <span className="teacher-school-label">{workspace.school.name} · Teacher</span> : null}
          <ThemeToggle />
          {session ? <button className="teacher-signout" onClick={() => void signOut()} type="button">Sign out</button> : null}
        </div>
      </header>

      <div className="teacher-content">
        <Link className="teacher-back-link" href={schoolAdminHref}>
          ← {workspace?.accessMode === "READ_ONLY" ? "School directory" : "School workspace"}
        </Link>
        <section className="teacher-welcome">
          <div>
            <span className="teacher-eyebrow">{workspace?.accessMode === "READ_ONLY" ? "APPROVED SCHOOL ACCESS" : "YOUR TEACHING SPACE"}</span>
            <h1>{workspace ? `Welcome, ${workspace.teacher.email.split("@")[0]}.` : "Your classes, connected."}</h1>
            <p>{workspace?.accessMode === "READ_ONLY"
              ? "This is a read-only school overview. Student and family records, class rosters, and teaching tools are not available."
              : "See your assigned teaching, get to know your class, and prepare lessons and tasks."}</p>
          </div>
          {workspace && workspace.accessMode === "HOME" ? (
            <div className="teacher-summary">
              <span><strong>{workspace.assignments.length}</strong> subject assignments</span>
              <span><strong>{assignedClasses.size}</strong> class groups</span>
            </div>
          ) : null}
        </section>

            {workspace?.accessMode === "HOME" && session ? <WorkspaceTimetable role="teacher" token={session.access_token} slug={schoolSlug} /> : null}
            {workspace?.accessMode === "HOME" && session ? <WorkspaceCurriculum role="teacher" token={session.access_token} slug={schoolSlug} /> : null}
            {workspace?.accessMode === "HOME" && session ? <LessonPlanner role="teacher" token={session.access_token} slug={schoolSlug} /> : null}
            {workspace?.accessMode === "HOME" && session ? <TeacherAssessments slug={schoolSlug} token={session.access_token} /> : null}
            {workspace?.accessMode === "HOME" && session ? <TeacherReportCards slug={schoolSlug} token={session.access_token} /> : null}
            {workspace?.accessMode === "HOME" && session ? workspace.assignments.map((assignment) => <StudentProgress key={assignment.id} schoolSlug={schoolSlug} token={session.access_token} role="teacher" assignmentId={assignment.id} />) : null}
        {error ? <div className="teacher-notice teacher-notice-error" role="alert">{error}</div> : null}
        {notice ? <div className="teacher-notice teacher-notice-success" role="status">{notice}</div> : null}

        {!supabase ? (
          <section className="teacher-empty-state" role="alert">
            <h2>Sign-in is not configured.</h2>
            <p>The school account provider is not configured for this site. Contact your school administrator.</p>
          </section>
        ) : authLoading || (session && !workspace && !error) ? (
          <section className="teacher-empty-state" role="status"><p>Loading your assigned classes…</p></section>
        ) : !session ? (
          <section className="teacher-empty-state">
            <span className="teacher-state-icon">↗</span>
            <h2>Sign in to see your classes.</h2>
            <p>Use the teacher account invited by your school administrator. Your assignments are private to your school membership.</p>
            <Link className="teacher-primary-button" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/teacher`}>Go to teacher sign in</Link>
          </section>
        ) : workspace?.accessMode === "READ_ONLY" ? (
          <CollapsibleSection
            className="teacher-read-only-card"
            heading={<><span className="teacher-eyebrow">LIMITED ACCESS</span><h2>Limited read-only access</h2></>}
            label="limited read-only access"
          >
            <p>Your organisation administrator approved access to selected class groups. This grant expires {formatDate(workspace.readOnlyAccess.expiresAt)}. You cannot teach, change records, or view family and finance information.</p>
            <div className="teacher-read-only-campuses">
              <strong>Approved campuses</strong>
              <ul>{workspace.readOnlyAccess?.campuses.map((campus) => <li key={campus.id}>{campus.name}</li>)}</ul>
            </div>
            <div className="teacher-read-only-campuses">
              <strong>Approved classes</strong>
              {workspace.readOnlyAccess.classes.map((classArm) => (
                <section key={classArm.id}>
                  <p>{classArm.grade.name} {classArm.name} · {classArm.academicYear.name} · {classArm.campus.name}</p>
                  {workspace.readOnlyAccess.includeClassRosters ? (
                    classArm.students?.length ? <ul>{classArm.students.map((student) => (
                      <li key={student.id}>{student.firstName} {student.lastName}{student.studentNumber ? ` · ${student.studentNumber}` : ""}</li>
                    ))}</ul> : <p>No students are currently enrolled.</p>
                  ) : null}
                </section>
              ))}
            </div>
          </CollapsibleSection>
        ) : workspace ? (
          <>
          <div className="teacher-dashboard-grid">
            <CollapsibleSection
              className="teacher-assignment-section"
              heading={
                <div className="teacher-section-heading">
                  <div><span className="teacher-eyebrow">YOUR TIMETABLE</span><h2>Assigned classes</h2></div>
                  <span>{workspace.assignments.length} subjects</span>
                </div>
              }
              label="assigned classes"
              mobileCollapsed={false}
            >
              {workspace.assignments.length ? (
                <div className="teacher-assignment-list">
                  {workspace.assignments.map((assignment, assignmentIndex) => {
                    const offering = assignment.subjectOffering;
                    return (
                      <CollapsibleSection
                        className={`teacher-assignment-card${selected?.assignment.id === assignment.id ? " is-selected" : ""}`}
                        heading={
                          <div className="teacher-assignment-summary">
                            <div className="teacher-assignment-card-top">
                              <span className="teacher-subject-mark">{offering.subject.name.slice(0, 1)}</span>
                              <span className="teacher-work-count">{assignment._count.classwork} prepared</span>
                            </div>
                            <h3>{offering.subject.name}</h3>
                            <p>{offering.classArm.grade.name} · {offering.classArm.name}</p>
                          </div>
                        }
                        key={assignment.id}
                        label={`${offering.subject.name} assignment`}
                        mobileCollapsed={assignmentIndex > 0}
                      >
                        <div className="teacher-assignment-meta">
                          <span>{offering.term.academicYear.name} · {offering.term.name}</span>
                          <span>{offering.classArm.campus.name}</span>
                        </div>
                        <button className="teacher-open-class" disabled={Boolean(openingAssignmentId)} onClick={() => void openAssignment(assignment.id)} type="button">
                          {openingAssignmentId === assignment.id ? "Opening…" : "Open class & roster"} <span aria-hidden="true">→</span>
                        </button>
                      </CollapsibleSection>
                    );
                  })}
                </div>
              ) : (
                <div className="teacher-empty-state teacher-empty-assignment">
                  <span className="teacher-state-icon">✳</span>
                  <h2>No subject assignments yet.</h2>
                  <p>When your school administrator assigns you to a class and subject, it will appear here.</p>
                </div>
              )}
            </CollapsibleSection>

            <section aria-live="polite" className="teacher-class-panel">
              {selected ? (
                <ClassWorkspace
                  detail={selected}
                  schoolSlug={schoolSlug}
                  token={session?.access_token ?? ""}
                  onShare={shareClasswork}
                  onSubmit={createClasswork}
                  saving={saving}
                  sharingClassworkId={sharingClassworkId}
                />
              ) : (
                <div className="teacher-class-placeholder">
                  <span className="teacher-placeholder-orbit">✳</span>
                  <span className="teacher-eyebrow">CLASSROOM PREPARATION</span>
                  <h2>Choose a class to get started.</h2>
                  <p>Open any assigned subject to see its current roster and prepare class materials.</p>
                </div>
              )}
            </section>
          </div>
          {workspace.placements?.length ? (
            <CollapsibleSection className="teacher-access-grants" label="teaching placements"
              heading={<><span className="teacher-eyebrow">ORGANISATION ACCESS</span><h2>Teaching placements</h2></>}>
              <ul>{workspace.placements.map((placement) => <li key={placement.id}>
                <div><strong>{placement.school.name}</strong><span>{formatDate(placement.startsAt)} – {placement.endsAt ? formatDate(placement.endsAt) : "Ongoing"}</span></div>
                {placement.active ? <Link href={`/s/${encodeURIComponent(placement.school.slug)}/workspace/teacher/dashboard`}>Open teaching space →</Link> : <span>Scheduled</span>}
              </li>)}</ul>
            </CollapsibleSection>
          ) : null}
          {workspace.schoolAccessGrants?.length ? (
            <CollapsibleSection
              className="teacher-access-grants"
              heading={<><span className="teacher-eyebrow">ORGANISATION ACCESS</span><h2>Approved read-only schools</h2></>}
              label="approved read-only schools"
            >
              <p>These temporary grants do not change your home-school membership or teaching permissions.</p>
              <ul>
                {workspace.schoolAccessGrants.map((grant) => (
                  <li key={grant.id}>
                    <div>
                      <strong>{grant.targetSchool.name}</strong>
                      <span>{grant.classArms.map(({ classArm }) =>
                        `${classArm.grade.name} ${classArm.name} · ${classArm.academicYear.name} · ${classArm.campus.name}`,
                      ).join(", ")}</span>
                      <span>{grant.includeClassRosters ? "Read-only rosters enabled" : "No student rosters"}</span>
                    </div>
                    <span>Expires {formatDate(grant.expiresAt)}</span>
                    <Link href={`/s/${encodeURIComponent(grant.targetSchool.slug)}/workspace/teacher/dashboard`}>View overview →</Link>
                  </li>
                ))}
              </ul>
            </CollapsibleSection>
          ) : null}
          </>
        ) : (
          <section className="teacher-empty-state">
            <h2>We couldn’t load your assignments.</h2>
            <p>Check that you have an active teacher invitation at this school, or contact the school administrator.</p>
            <button className="teacher-secondary-button" onClick={() => void signOut()} type="button">Sign out</button>
          </section>
        )}
      </div>
    </main>
  );
}

function ClassWorkspace({
  detail,
  schoolSlug,
  token,
  onShare,
  onSubmit,
  saving,
  sharingClassworkId,
}: {
  detail: AssignmentDetail;
  schoolSlug: string;
  token: string;
  onShare: (classworkId: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  saving: boolean;
  sharingClassworkId: string | null;
}) {
  const offering = detail.assignment.subjectOffering;
  return (
    <div className="teacher-class-detail">
      <div className="teacher-class-heading">
        <span className="teacher-eyebrow">CLASS OVERVIEW</span>
        <h2>{offering.classArm.grade.name} · {offering.classArm.name}</h2>
        <p>{offering.subject.name} · {offering.term.academicYear.name} · {offering.term.name}</p>
        <span className="teacher-class-campus">{offering.classArm.campus.name}</span>
      </div>

      <TeacherAttendance key={detail.assignment.id} slug={schoolSlug} assignmentId={detail.assignment.id} token={token} />

      <CollapsibleSection
        className="teacher-roster-section"
        heading={
          <div className="teacher-section-heading">
            <div><span className="teacher-eyebrow">STUDENT LIST</span><h3>Class roster</h3></div>
            <span>{detail.roster.length} students</span>
          </div>
        }
        label="class roster"
      >
        {detail.roster.length ? (
          <ol className="teacher-roster">
            {detail.roster.map(({ id, student }, index) => (
              <li key={id}>
                <span className="teacher-roster-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="teacher-student-avatar">{`${student.firstName[0] ?? ""}${student.lastName[0] ?? ""}`}</span>
                <span className="teacher-student-name">{student.firstName} {student.lastName}</span>
                <span className="teacher-student-number">{student.studentNumber || "—"}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="teacher-roster-empty">No students are enrolled in this class for this academic year yet.</p>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        className="teacher-classwork-section"
        heading={
          <div className="teacher-section-heading">
            <div><span className="teacher-eyebrow">PREPARATION</span><h3>Lessons & tasks</h3></div>
            <span>{detail.classwork.length} saved</span>
          </div>
        }
        label="lessons and tasks"
        mobileCollapsed={false}
      >
        <form className="teacher-classwork-form" onSubmit={onSubmit}>
          <label>Prepare
            <DropdownSelect defaultValue="LESSON" name="type">
              <option value="LESSON">Lesson</option>
              <option value="TASK">Class task</option>
            </DropdownSelect>
          </label>
          <label>Title
            <input maxLength={160} name="title" placeholder="e.g. Fractions and equivalent values" required />
          </label>
          <label>Lesson notes or task instructions
            <textarea maxLength={10000} minLength={1} name="content" placeholder="Add the learning goal, key points, or what students should do…" required rows={4} />
          </label>
          <label>Due date <span className="teacher-optional-label">Optional</span>
            <input name="dueAt" type="date" />
          </label>
          <p className="teacher-draft-note">Drafts are private to you. Share an item when it is ready for students in this class.</p>
          <button className="teacher-primary-button" disabled={saving} type="submit">{saving ? "Saving…" : "Save lesson or task"} <span aria-hidden="true">→</span></button>
        </form>

        {detail.classwork.length ? (
          <ul className="teacher-classwork-list">
            {detail.classwork.map((item) => (
              <li key={item.id}>
                <span className={`teacher-classwork-type teacher-classwork-${item.type.toLowerCase()}`}>{item.type === "LESSON" ? "LESSON" : "TASK"}</span>
                <div><strong>{item.title}</strong><p>{item.content}</p>{item.teacherGuide && <details><summary>Private teacher guide</summary><p style={{ whiteSpace: "pre-wrap" }}>{item.teacherGuide}</p></details>}
                  <small>{item.dueAt ? `Due ${formatDate(item.dueAt)}` : `Saved ${formatDate(item.createdAt)}`}</small>
                  <small className={`teacher-classwork-status teacher-classwork-status-${item.status.toLowerCase()}`}>
                    {item.status === "SHARED" ? "Shared with students" : "Private draft"}
                  </small>
                </div>
                {item.status === "DRAFT" ? (
                  <button
                    className="teacher-share-button"
                    disabled={Boolean(sharingClassworkId)}
                    onClick={() => onShare(item.id)}
                    type="button"
                  >
                    {sharingClassworkId === item.id ? "Sharing…" : "Share with students"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CollapsibleSection>
    </div>
  );
}
