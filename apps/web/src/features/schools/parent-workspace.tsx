"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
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
    studentNumber: string | null;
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
  const [session, setSession] = useState<Session | null>(null);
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
      setSession(next);
      if (event === "TOKEN_REFRESHED") return;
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
  }, [cacheKey, load, supabase]);

  async function signOut() {
    if (!supabase) return;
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
              <div className="student-summary"><span><strong>{data.children.length}</strong> linked {data.children.length === 1 ? "student" : "students"}</span></div>
            </section>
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
