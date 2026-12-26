"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { PasswordInput } from "@smartschools/ui/password-input";
import type { Session } from "@supabase/supabase-js";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { clearCachedView, getCachedView, setCachedView } from "@/lib/view-cache";
import type { School } from "@/lib/schools";
import type { WorkspaceId } from "@/lib/workspaces";

type Workspace = {
  id: WorkspaceId;
  label: string;
};

type MembershipAccess = {
  allowed: true;
  role: string;
  accessMode?: "HOME" | "READ_ONLY";
  schoolStatus: "ONBOARDING" | "ACTIVE";
  activationRequired: boolean;
  newlyAccepted: boolean;
  readOnlyAccess?: { expiresAt: string; campuses: { id: string; name: string }[] };
  school: Pick<School, "name" | "slug" | "location" | "schoolCode">;
};

type Props = {
  school: School | null;
  schoolSlug: string;
  workspace: Workspace;
};

export function WorkspaceSignIn({ school, schoolSlug, workspace }: Props) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const accessCacheKey = `workspace-access:${schoolSlug}:${workspace.id}`;
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<MembershipAccess | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordSet, setPasswordSet] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const verifiedToken = useRef<string | null>(null);

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setAccess(data.session
        ? getCachedView<MembershipAccess>(accessCacheKey, data.session.user.id) ?? null
        : null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "INITIAL_SESSION") return;
      setSession(nextSession);
      if (event === "TOKEN_REFRESHED") return;
      setAccess(nextSession
        ? getCachedView<MembershipAccess>(accessCacheKey, nextSession.user.id) ?? null
        : null);
      setError("");
      verifiedToken.current = null;
      if (!nextSession) clearCachedView(accessCacheKey);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [accessCacheKey, supabase]);

  useEffect(() => {
    if (!session || verifiedToken.current === session.access_token) return;
    verifiedToken.current = session.access_token;
    let active = true;

    void apiRequest<MembershipAccess>(
      "/invitations/accept",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ schoolSlug, role: workspace.id }),
      },
    )
    .then((result) => {
      if (active) {
        setAccess(result);
        setCachedView(accessCacheKey, session.user.id, result);
      }
      })
      .catch((requestError: unknown) => {
        if (active) {
        clearCachedView(accessCacheKey, session.user.id);
        setAccess(null);
          setError(requestError instanceof Error ? requestError.message : "Could not verify school membership.");
        }
      });

    return () => {
      active = false;
    };
  }, [accessCacheKey, schoolSlug, session, workspace.id]);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    setBusy(true);
    setError("");
    setAccess(null);
    try {
      const loginEmail = workspace.id === "student"
        ? `student.${email.trim().toLowerCase()}@students.smartschools.invalid`
        : email.trim();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });
      if (signInError) throw signInError;
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) setError(signOutError.message);
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : "Could not sign out.");
    }
  }

  async function handleSetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setPasswordSet(true);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not set your password.");
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) {
    return (
      <div className="sign-in-access-card" role="alert">
        <span className="sign-in-access-icon">!</span>
        <div>
          <strong>Authentication is not configured.</strong>
          <p>The public Supabase URL and anon key must be set for this web app.</p>
        </div>
      </div>
    );
  }

  if (access) {
    return (
      <div className="sign-in-access-card" role="status">
        <span className="sign-in-access-icon">✓</span>
        <div>
          <strong>{access.accessMode === "READ_ONLY" ? "Read-only school access verified." : "School membership verified."}</strong>
          <p>
            {access.school.name} · {access.school.location} · School code {access.school.schoolCode}.{" "}
            {access.accessMode === "READ_ONLY"
              ? `You can view school and campus summaries only (${access.readOnlyAccess?.campuses.map((campus) => campus.name).join(", ")}). This access expires ${access.readOnlyAccess ? new Date(access.readOnlyAccess.expiresAt).toLocaleDateString() : "automatically"}.`
              : access.newlyAccepted && !passwordSet
              ? "Set a password to finish securing your school account."
              : access.activationRequired
                ? "Your administrator invitation is accepted. The school is still in onboarding and is not publicly active yet."
                : workspace.id === "teacher"
                  ? "Your teacher access is verified. Open your workspace to view your assigned classes."
                  : workspace.id === "student"
                    ? "Your student access is verified. Open your workspace to see your classes and shared work."
                : "Your account is authorized for this role. The operational workspace will be introduced in a later build phase."}
          </p>
          {access.newlyAccepted && !passwordSet ? (
            <form className="sign-in-password-form" onSubmit={handleSetPassword}>
              <PasswordInput
                autoComplete="new-password"
                label="Create a password"
                minLength={8}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                value={newPassword}
              />
              {error ? <p className="sign-in-error" role="alert">{error}</p> : null}
              <button className="button button-dark" disabled={busy} type="submit">
                {busy ? "Saving…" : "Set password"}
              </button>
            </form>
          ) : null}
          {workspace.id === "school-admin" && (!access.newlyAccepted || passwordSet) ? (
            <div className="admin-access-actions">
              <Link className="button button-dark" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/school-admin/dashboard`}>
                Open administrator dashboard <span aria-hidden="true">→</span>
              </Link>
              <Link className="admin-setup-shortcut" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/school-admin/setup`}>
                Continue school setup
              </Link>
            </div>
          ) : null}
          {workspace.id === "teacher" &&
          (!access.newlyAccepted || passwordSet) &&
          !access.activationRequired ? (
            <div className="admin-access-actions">
              <Link className="button button-dark" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/teacher/dashboard`}>
                Open teacher workspace <span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : null}
          {workspace.id === "student" &&
          (!access.newlyAccepted || passwordSet) &&
          !access.activationRequired ? (
            <div className="admin-access-actions">
              <Link className="button button-dark" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/student/dashboard`}>
                Open student workspace <span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : null}
          {workspace.id === "parent" && !access.activationRequired ? (
            <div className="admin-access-actions">
              <Link className="button button-dark" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/parent/dashboard`}>
                Open family workspace <span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : null}
          <button className="sign-in-secondary-action" onClick={() => void handleSignOut()} type="button">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {authLoading ? (
        <div className="sign-in-access-card" role="status">
          <span className="sign-in-access-icon">…</span>
          <div><strong>Checking your account…</strong></div>
        </div>
      ) : session ? (
        <div className="sign-in-access-card" role={error ? "alert" : "status"}>
          <span className="sign-in-access-icon">{error ? "!" : "…"}</span>
          <div>
            <strong>{error ? "Access could not be verified." : "Verifying school membership…"}</strong>
            {error ? <p>{error}</p> : null}
            <button className="sign-in-secondary-action" onClick={() => void handleSignOut()} type="button">
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="sign-in-auth-context">
            {school?.discoverable === false
              ? `Private portal for ${school.name}. Sign in with an account invited by the school; your role is verified against its membership records.`
              : `Use your ${school?.name ?? "school"} account. Your role is checked against its membership records.`}
          </p>
          <form className="sign-in-form" onSubmit={handleSignIn}>
            <label>
              {workspace.id === "student" ? "Student ID" : "Email address"}
              <input
                autoComplete={workspace.id === "student" ? "username" : "email"}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={workspace.id === "student" ? "STU-…" : undefined}
                required
                type={workspace.id === "student" ? "text" : "email"}
                value={email}
              />
            </label>
            <PasswordInput
              autoComplete="current-password"
              label="Password"
              onChange={(event) => setPassword(event.target.value)}
              required
              value={password}
            />
            {error ? <p className="sign-in-error" role="alert">{error}</p> : null}
            {workspace.id === "student" ? (
              <p className="sign-in-security-note">Use the Student ID and temporary password issued by your school.</p>
            ) : null}
            <button className="button button-dark" disabled={busy} type="submit">
              {busy ? "Verifying…" : "Sign in securely"} <span aria-hidden="true">→</span>
            </button>
          </form>
        </>
      )}
    </>
  );
}
