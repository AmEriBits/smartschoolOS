"use client";

import { WorkspaceCurriculum } from "./curriculum-workspace";
import { WorkspaceTimetable } from "./timetable-workspace";

import { FamilyPushSettings, removeFamilyPushSubscription } from "./family-push-settings";
import { FamilyAttendancePanel, useFamilyAttendance } from "./attendance-workspace";

import Link from "next/link";
import { FamilyInbox } from "./family-inbox";
import { FamilyAssessments } from "./assessment-workspaces";
import { FamilyReportCards } from "./report-cards";
import { StudentProgress } from "./student-progress";
import { FamilyFees } from "./fees-workspaces";
import { useCallback, useEffect, useState } from "react";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { clearCachedView, getCachedView, isCachedViewFresh, setCachedView } from "@/lib/view-cache";

type Child = {
  school: { id: string; name: string; slug: string };
  relationshipId: string;
  relationship: string;
  permissions: Record<string, boolean>;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    studentNumber?: string | null;
    updates?: { id: string; kind: string; title: string; message: string; createdAt: string }[];
    cases?: { id: string; kind: string; notice: string; suspendedAt: string; endsAt: string | null;
      reviewedAt: string | null; reviewOutcome: string | null; appeals: { id: string; status: string; decisionNote: string | null }[] }[];
    enrollments: {
      id: string;
      academicYear: { name: string };
      classArm: { name: string; grade: { name: string }; campus: { name: string } };
    }[];
  };
};

type ParentData = { children: Child[] };

export function ParentWorkspace({ schoolSlug }: { schoolSlug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const cacheKey = `parent-workspace:${schoolSlug}`;
  const [session, setSession] = useWorkspaceSession();
  const attendance = useFamilyAttendance(session?.access_token);
  const [data, setData] = useState<ParentData | null>(null);
  const [loading, setLoading] = useState(() => Boolean(supabase));
  const [error, setError] = useState("");

  const load = useCallback(async (token: string, userId: string) => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest<ParentData>("/parent/workspace", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      setData(result);
      setCachedView(cacheKey, userId, result);
      setError("");
    } catch (requestError) {
      setData(null);
      clearCachedView(cacheKey, userId);
      setError(requestError instanceof Error ? requestError.message : "Could not load your family workspace.");
    } finally {
      setLoading(false);
    }
  }, [cacheKey]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data: result, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(result.session);
      if (result.session) {
        const cached = getCachedView<ParentData>(cacheKey, result.session.user.id) ?? null;
        setData(cached);
        if (isCachedViewFresh(cacheKey, result.session.user.id)) setLoading(false);
        else void load(result.session.access_token, result.session.user.id);
      }
      else setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active || event === "INITIAL_SESSION") return;
      if (!setSession(next)) return;
      if (next) {
        const cached = getCachedView<ParentData>(cacheKey, next.user.id) ?? null;
        setData(cached);
        if (isCachedViewFresh(cacheKey, next.user.id)) setLoading(false);
        else void load(next.access_token, next.user.id);
      } else {
        clearCachedView(cacheKey);
        setData(null);
        setLoading(false);
      }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [cacheKey, load, supabase, setSession]);

  async function signOut() {
    if (!supabase) return;
    if (session) await removeFamilyPushSubscription(session.access_token).catch(() => undefined);
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  return (
    <main className="student-workspace">
      <header className="student-topbar">
        <Link className="wordmark" href="/" aria-label="SmartSchools home">
          <span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span>
          <span>smart<span className="wordmark-strong">schools</span></span>
        </Link>
        <div className="student-topbar-actions">
          {data ? <span className="student-school-label">Family workspace</span> : null}
          <ThemeToggle />
          {session ? <button className="student-signout" onClick={() => void signOut()} type="button">Sign out</button> : null}
        </div>
      </header>
      <div className="student-content">
        <Link className="student-back-link" href={`/s/${encodeURIComponent(schoolSlug)}`}>← School workspace</Link>
        {error ? <div className="student-notice student-notice-error" role="alert">{error}</div> : null}
        {loading && !data ? <section className="student-empty-state" role="status"><p>Loading your family workspace…</p></section> : !session ? (
          <section className="student-empty-state">
            <span className="student-state-icon">♡</span>
            <h1>Stay connected to your child’s school.</h1>
            <p>Sign in with the email address invited by your school. Access is limited to verified child links.</p>
            <Link className="student-primary-button" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/parent`}>Go to parent sign in</Link>
          </section>
        ) : !data ? (
          <section className="student-empty-state">
            <h1>We couldn’t open your family workspace.</h1>
            <p>Ask the school to check your invitation and child link.</p>
            <button className="student-secondary-button" onClick={() => void signOut()} type="button">Sign out</button>
          </section>
        ) : (
          <>
            <section className="student-welcome">
              <div>
                <span className="student-eyebrow">FAMILY WORKSPACE</span>
                <h1>Welcome back.</h1>
                <p>See your children across schools, with each school’s permissions kept separate.</p>
              </div>
              <div className="student-summary"><span><strong>{data.children.length}</strong> linked {data.children.length === 1 ? "student" : "students"}</span>
                <button className="student-secondary-button" type="button" disabled={loading || !session}
                  onClick={() => { if (session) void load(session.access_token, session.user.id); }}>Refresh updates</button>
              </div>
            </section>
            {session ? <WorkspaceTimetable role="parent" token={session.access_token} /> : null}
            {session ? <WorkspaceCurriculum role="parent" token={session.access_token} /> : null}
            {session ? <FamilyPushSettings token={session.access_token} userId={session.user.id} /> : null}
            {session ? <FamilyInbox token={session.access_token} /> : null}
            {session ? <FamilyAssessments token={session.access_token} /> : null}
            {session ? <FamilyReportCards token={session.access_token} /> : null}
            {session ? <FamilyFees slug={schoolSlug} token={session.access_token} /> : null}
            {session ? <StudentProgress schoolSlug={schoolSlug} token={session.access_token} role="parent" /> : null}
            {data.children.length ? <div className="student-class-list">
              {data.children.map((child, childIndex) => (
                <CollapsibleSection
                  className="student-class-card"
                  heading={
                    <header className="student-class-heading">
                      <div>
                        <span className="student-eyebrow">{child.relationship}</span>
                        <h2>{child.student.firstName} {child.student.lastName}</h2>
                        <p><Link href={`/s/${encodeURIComponent(child.school.slug)}`}>{child.school.name}</Link></p>
                        {child.permissions.academic && child.student.studentNumber ? <p>Student ID · {child.student.studentNumber}</p> : null}
                      </div>
                    </header>
                  }
                  key={child.relationshipId}
                  label={`${child.student.firstName} ${child.student.lastName} information`}
                  mobileCollapsed={childIndex > 0}
                >
                  {child.permissions.communication ? (
                    <section aria-label={`Updates for ${child.student.firstName}`}>
                      {child.student.cases?.length ? <div>
                        <h3>Discipline decisions and appeals</h3>
                        {child.student.cases.map((record) => <FamilyDisciplineCase key={record.id} record={record}
                          token={session?.access_token ?? ""} onChanged={() => { if (session) void load(session.access_token, session.user.id); }} />)}
                      </div> : null}

                    </section>
                  ) : null}
                  {child.permissions.academic ? <FamilyAttendancePanel data={attendance.data} error={attendance.error}
                    schoolSlug={child.school.slug} studentId={child.student.id} /> : null}
                  {child.permissions.academic ? child.student.enrollments.length ? (
                    <ul className="student-shared-work-list">
                      {child.student.enrollments.map((enrollment) => <li key={enrollment.id}>
                        <span className="student-work-type">CLASS</span>
                        <div><strong>{enrollment.classArm.grade.name} · {enrollment.classArm.name}</strong><p>{enrollment.academicYear.name} · {enrollment.classArm.campus.name}</p></div>
                      </li>)}
                    </ul>
                  ) : <p className="student-no-work">No current class enrolment is available.</p> : null}
                </CollapsibleSection>
              ))}
            </div> : <section className="student-empty-state"><h2>No active child links yet.</h2><p>Your school needs to verify and activate a guardian relationship before information appears here.</p></section>}
          </>
        )}
      </div>
    </main>
  );
}

type FamilyCase = NonNullable<Child["student"]["cases"]>[number];

function FamilyDisciplineCase({ record, token, onChanged }: { record: FamilyCase; token: string; onChanged: () => void }) {
  const [statement, setStatement] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await apiRequest(`/parent/discipline/${record.id}/appeals`, {
        method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ statement }),
      });
      setStatement(""); setMessage("Appeal submitted."); onChanged();
    } catch (issue) { setMessage(issue instanceof Error ? issue.message : "Could not submit appeal."); }
    finally { setBusy(false); }
  }
  const appeal = record.appeals[0];
  return <article className="student-no-work">
    <strong>{record.kind.toLowerCase()} · {new Date(record.suspendedAt).toLocaleDateString()}</strong>
    <p>{record.notice}</p>
    {record.endsAt ? <p>Ends {new Date(record.endsAt).toLocaleString()}</p> : null}
    {record.reviewedAt ? <p>Review outcome · {record.reviewOutcome}</p> : null}
    {appeal ? <p>Appeal · {appeal.status}{appeal.decisionNote ? ` · ${appeal.decisionNote}` : ""}</p> : null}
    {!appeal && !record.reviewedAt && record.kind !== "WITHDRAWAL" ? <form onSubmit={(event) => void submit(event)}>
      <label>Appeal statement<textarea value={statement} onChange={(e) => setStatement(e.target.value)} minLength={8} maxLength={2000} required /></label>
      <button className="student-secondary-button" disabled={busy || !token} type="submit">Submit appeal</button>
    </form> : null}
    {message ? <p role="status">{message}</p> : null}
  </article>;
}
