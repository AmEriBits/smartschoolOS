"use client";

import { LessonPlanner } from "./lesson-planner";
import { WorkspaceCurriculum } from "./curriculum-workspace";
import { WorkspaceTimetable } from "./timetable-workspace";
import { StudentAssessments } from "./assessment-workspaces";
import { StudentReportCards } from "./report-cards";
import { StudentProgress } from "./student-progress";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { PasswordInput } from "@smartschools/ui/password-input";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { clearCachedView, getCachedView, isCachedViewFresh, setCachedView } from "@/lib/view-cache";

type SharedWork = {
  id: string;
  type: "LESSON" | "TASK";
  title: string;
  content: string;
  dueAt: string | null;
  sharedAt: string | null;
};

type StudentClass = {
  id: string;
  academicYear: { id: string; name: string; startsOn: string; endsOn: string };
  classArm: {
    id: string;
    name: string;
    grade: { name: string };
    campus: { name: string };
  };
  subjects: {
    subject: { id: string; name: string; code: string | null };
    term: {
      id: string;
      name: string;
      startsOn: string;
      endsOn: string;
      academicYear: { id: string; name: string };
    };
    classwork: SharedWork[];
  }[];
};

type StudentWorkspaceData = {
  school: { id: string; name: string; slug: string };
  student: {
    id: string;
    loginId: string | null;
    firstName: string;
    lastName: string;
  };
  needsPasswordChange: boolean;
  suspension?: { notice: string; suspendedAt: string };
  disciplineNotices?: { id: string; kind: string; notice: string; suspendedAt: string; endsAt: string | null; reviewOutcome: string | null }[];
  classes: StudentClass[];
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value));
}

export function StudentWorkspace({ schoolSlug }: { schoolSlug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const authGeneration = useRef(0);
  const cacheKey = `student-workspace:${schoolSlug}`;
  const [session, setSession] = useWorkspaceSession();
  const [workspace, setWorkspace] = useState<StudentWorkspaceData | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadWorkspace = useCallback(async (accessToken: string, generation: number, userId: string) => {
    try {
      const data = await apiRequest<StudentWorkspaceData>(
        `/schools/${encodeURIComponent(schoolSlug)}/student/workspace`,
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
      setError(loadError instanceof Error ? loadError.message : "Could not load your student workspace.");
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
      setError("");
      setNotice("");
      setAuthLoading(false);
      if (nextSession) {
        const cached = getCachedView<StudentWorkspaceData>(cacheKey, nextSession.user.id) ?? null;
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

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const currentPassword = String(form.get("currentPassword") ?? "");
    const newPassword = String(form.get("newPassword") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/schools/${encodeURIComponent(schoolSlug)}/student/password`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ currentPassword, newPassword }),
        },
      );
      setNotice("Password updated. Your student workspace is ready.");
      await loadWorkspace(session.access_token, authGeneration.current, session.user.id);
      formElement.reset();
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : "Could not update your password.");
    } finally {
      setBusy(false);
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

  const signInHref = `/s/${encodeURIComponent(schoolSlug)}/workspace/student`;

  return (
    <main className="student-workspace">
      <header className="student-topbar">
        <Link className="wordmark" href="/" aria-label="SmartSchools home">
          <span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span>
          <span>smart<span className="wordmark-strong">schools</span></span>
        </Link>
        <div className="student-topbar-actions">
          {workspace ? <span className="student-school-label">{workspace.school.name} · Student</span> : null}
          <ThemeToggle />
          {session ? <button className="student-signout" onClick={() => void signOut()} type="button">Sign out</button> : null}
        </div>
      </header>

      <div className="student-content">
        <Link className="student-back-link" href={`/s/${encodeURIComponent(schoolSlug)}`}>← School workspace</Link>
        {error ? <div className="student-notice student-notice-error" role="alert">{error}</div> : null}
        {notice ? <div className="student-notice student-notice-success" role="status">{notice}</div> : null}

        {!supabase ? (
          <section className="student-empty-state" role="alert">
            <h1>Sign-in is not configured.</h1>
            <p>Contact your school administrator to restore student sign-in.</p>
          </section>
        ) : authLoading || (session && !workspace && !error) ? (
          <section className="student-empty-state" role="status"><p>Loading your classes…</p></section>
        ) : !session ? (
          <section className="student-empty-state">
            <span className="student-state-icon">↗</span>
            <h1>Sign in to your learning space.</h1>
            <p>Your school-issued Student ID and password open only your own enrolled classes and shared learning materials.</p>
            <Link className="student-primary-button" href={signInHref}>Go to student sign in</Link>
          </section>
        ) : error && !workspace ? (
          <section className="student-empty-state">
            <h1>We couldn’t load your workspace.</h1>
            <p>Check with your school administrator if your student account should have access.</p>
            <button className="student-secondary-button" onClick={() => void signOut()} type="button">Sign out</button>
          </section>
        ) : workspace?.suspension ? (
          <section className="student-empty-state" role="status">
            <h1>Learning access is temporarily suspended.</h1>
            <p>{workspace.suspension.notice}</p>
            <p>Contact your school administrator for reinstatement information.</p>
          </section>
        ) : workspace?.needsPasswordChange ? (
          <section className="student-password-card">
            <span className="student-eyebrow">FIRST SIGN IN</span>
            <h1>Set a new password.</h1>
            <p>Replace the temporary password from your school before opening your classes.</p>
            <form onSubmit={changePassword}>
              <PasswordInput autoComplete="current-password" label="Temporary password" minLength={8} name="currentPassword" required />
              <PasswordInput autoComplete="new-password" label="New password" minLength={8} name="newPassword" required />
              <PasswordInput autoComplete="new-password" label="Confirm new password" minLength={8} name="confirmPassword" required />
              <button className="student-primary-button" disabled={busy} type="submit">
                {busy ? "Updating…" : "Update password"}
              </button>
            </form>
          </section>
        ) : workspace ? (
          <>
            <section className="student-welcome">
              <div>
                <span className="student-eyebrow">YOUR LEARNING SPACE</span>
                <h1>Welcome, {workspace.student.firstName}.</h1>
                <p>Here are your enrolled classes and the lessons and tasks your teachers have shared with you.</p>
              </div>
              <div className="student-summary">
                <span><strong>{workspace.classes.length}</strong> enrolled classes</span>
                <span><strong>{workspace.classes.reduce((total, item) => total + item.subjects.reduce((sum, subject) => sum + subject.classwork.length, 0), 0)}</strong> shared items</span>
              </div>
            </section>

            {session && !workspace.needsPasswordChange && !workspace.suspension ? <WorkspaceTimetable role="student" token={session.access_token} slug={schoolSlug} /> : null}
            {session && !workspace.needsPasswordChange && !workspace.suspension ? <WorkspaceCurriculum role="student" token={session.access_token} slug={schoolSlug} /> : null}
            {session && !workspace.needsPasswordChange && !workspace.suspension ? <LessonPlanner role="student" token={session.access_token} slug={schoolSlug} /> : null}
            {session && !workspace.needsPasswordChange && !workspace.suspension ? <StudentAssessments slug={schoolSlug} token={session.access_token} /> : null}
            {session && !workspace.needsPasswordChange && !workspace.suspension ? <StudentReportCards slug={schoolSlug} token={session.access_token} /> : null}
            {session && !workspace.needsPasswordChange && !workspace.suspension ? <StudentProgress schoolSlug={schoolSlug} token={session.access_token} role="student" /> : null}
            {workspace.disciplineNotices?.length ? <section className="student-class-card">
              <h2>School notices</h2>
              <ul className="student-shared-work-list">{workspace.disciplineNotices.map((item) => <li key={item.id}>
                <span className="student-work-type">{item.kind}</span>
                <div><strong>{formatDate(item.suspendedAt)}</strong><p>{item.notice}</p>
                  {item.endsAt ? <p>Ends {formatDate(item.endsAt)}</p> : null}
                  {item.reviewOutcome ? <p>Review: {item.reviewOutcome.toLowerCase()}</p> : null}</div>
              </li>)}</ul>
            </section> : null}
            {workspace.classes.length ? (
              <div className="student-class-list">
                {workspace.classes.map((classItem, classIndex) => (
                  <CollapsibleSection
                    className="student-class-card"
                    heading={
                      <header className="student-class-heading">
                        <div>
                          <span className="student-eyebrow">{classItem.academicYear.name}</span>
                          <h2>{classItem.classArm.grade.name} · {classItem.classArm.name}</h2>
                          <p>{classItem.classArm.campus.name}</p>
                        </div>
                        <span className="student-class-dates">
                          {formatDate(classItem.academicYear.startsOn)} – {formatDate(classItem.academicYear.endsOn)}
                        </span>
                      </header>
                    }
                    key={classItem.id}
                    label={`${classItem.classArm.grade.name} ${classItem.classArm.name}`}
                    mobileCollapsed={classIndex > 0}
                  >
                    {classItem.subjects.length ? (
                      <div className="student-subject-list">
                        {classItem.subjects.map((subject, subjectIndex) => (
                          <CollapsibleSection
                            className="student-subject-card"
                            heading={
                              <header>
                                <div><h3>{subject.subject.name}</h3><span>{subject.term.academicYear.name} · {subject.term.name}</span></div>
                                <span>{subject.classwork.length} shared</span>
                              </header>
                            }
                            key={`${subject.subject.id}-${subject.term.id}`}
                            label={`${subject.subject.name} shared work`}
                            mobileCollapsed={classIndex > 0 || subjectIndex > 0}
                          >
                            {subject.classwork.length ? (
                              <ul className="student-shared-work-list">
                                {subject.classwork.map((item) => (
                                  <li key={item.id}>
                                    <span className={`student-work-type student-work-${item.type.toLowerCase()}`}>
                                      {item.type === "LESSON" ? "LESSON" : "TASK"}
                                    </span>
                                    <div>
                                      <strong>{item.title}</strong>
                                      <p>{item.content}</p>
                                      <small>
                                        {item.dueAt
                                          ? `Due ${formatDate(item.dueAt)}`
                                          : item.sharedAt
                                            ? `Shared ${formatDate(item.sharedAt)}`
                                            : "Shared with your class"}
                                      </small>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            ) : <p className="student-no-work">Your teacher hasn’t shared any lessons or tasks here yet.</p>}
                          </CollapsibleSection>
                        ))}
                      </div>
                    ) : (
                      <p className="student-no-work">Your school hasn’t connected subject assignments to this class yet.</p>
                    )}
                  </CollapsibleSection>
                ))}
              </div>
            ) : (
              <section className="student-empty-state">
                <span className="student-state-icon">✳</span>
                <h2>No class enrolments found.</h2>
                <p>Ask your school administrator to check your student record and current class enrolment.</p>
              </section>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
