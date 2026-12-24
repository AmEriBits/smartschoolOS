"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { LoadingScreen } from "@smartschools/ui/loading-screen";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";

type Application = {
  id: string;
  organisationName: string;
  schoolName: string;
  firstCampusName: string;
  schoolAddress: string;
  location: string;
  schoolType: string;
  ownershipType: string;
  contactName: string;
  contactPhone: string;
  registrationNumber: string | null;
  contactEmail: string;
  administratorEmail: string;
  createdAt: string;
};

type School = {
  id: string;
  name: string;
  slug: string;
  schoolCode: string;
  location: string;
  status: "ONBOARDING" | "ACTIVE" | "SUSPENDED";
  discoverable: boolean;
  createdAt: string;
  memberships: { email: string; status: string }[];
  organisation: { id: string; name: string; slug: string };
  campuses: { id: string; name: string; address: string | null; isMainSite: boolean }[];
};

type SchoolStatusFilter = "ALL" | School["status"];

type SchoolDetail = Omit<School, "memberships"> & {
  application: {
    id: string;
    status: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    registrationNumber: string | null;
    reviewedAt: string | null;
    createdAt: string;
  } | null;
  memberships: {
    id: string;
    email: string;
    role: "SCHOOL_ADMIN" | "TEACHER" | "STUDENT" | "PARENT";
    status: string;
    createdAt: string;
    acceptedAt: string | null;
  }[];
  students: {
    id: string;
    studentNumber: string | null;
    firstName: string;
    lastName: string;
    loginMembership: { id: string; status: string; email: string | null } | null;
    enrollments: {
      academicYear: { name: string };
      classArm: { name: string; grade: { name: string } };
    }[];
  }[];
  academicYears: {
    id: string;
    name: string;
    status: string;
    startsOn: string;
    endsOn: string;
    terms: { id: string; name: string; order: number }[];
  }[];
  grades: { id: string; name: string; displayOrder: number }[];
  classArms: {
    id: string;
    name: string;
    grade: { name: string };
    campus: { name: string };
    academicYear: { name: string };
  }[];
  subjects: { id: string; name: string; code: string | null }[];
  subjectOfferings: {
    id: string;
    subject: { name: string };
    classArm: { name: string; grade: { name: string } };
    term: { name: string; academicYear: { name: string } };
  }[];
  summary: {
    teachers: number;
    students: number;
    parents: number;
    campuses: number;
    classArms: number;
    subjectOfferings: number;
  };
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" }).format(new Date(value));
}

export default function PlatformConsolePage() {
  const [supabase] = useState(getSupabaseBrowserClient);
  const [session, setSession] = useState<Session | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [applicationDetail, setApplicationDetail] = useState<Application | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolSearch, setSchoolSearch] = useState("");
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<SchoolStatusFilter>("ALL");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [schoolDetail, setSchoolDetail] = useState<SchoolDetail | null>(null);
  const [schoolDetailLoading, setSchoolDetailLoading] = useState(false);

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (!active || settled) return;
      settled = true;
      setSession(null);
      setAuthLoading(false);
    }, 5000);
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      settled = true;
      window.clearTimeout(timeout);
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAccountMenuOpen(false);
      setError("");
      setNotice("");
      setLoading(Boolean(nextSession));
      if (!nextSession) {
        setApplications([]);
        setSchools([]);
      }
    });

    return () => {
      active = false;
      window.clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    const syncSection = () => {
      const section = window.location.hash.slice(1);
      setActiveSection(["overview", "schools", "onboarding"].includes(section) ? section : "overview");
    };
    syncSection();
    window.addEventListener("hashchange", syncSection);
    return () => window.removeEventListener("hashchange", syncSection);
  }, []);

  const fetchDashboard = useCallback(async (accessToken: string) => {
    const [nextApplications, nextSchools] = await Promise.all([
      apiRequest<Application[]>("/platform/school-applications", accessToken, {
        cache: "no-store",
      }),
      apiRequest<School[]>("/platform/schools", accessToken, {
        cache: "no-store",
      }),
    ]);
    return { applications: nextApplications, schools: nextSchools };
  }, []);

  useEffect(() => {
    if (!session) return;

    let active = true;
    void fetchDashboard(session.access_token)
      .then(({ applications: nextApplications, schools: nextSchools }) => {
        if (!active) return;
        setApplications(nextApplications);
        setSchools(nextSchools);
        setError("");
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Could not load platform records.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchDashboard, session]);

  const loadDashboard = useCallback(async (accessToken: string) => {
    setLoading(true);
    setError("");
    try {
      const { applications: nextApplications, schools: nextSchools } =
        await fetchDashboard(accessToken);
      setApplications(nextApplications);
      setSchools(nextSchools);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load platform records.");
    } finally {
      setLoading(false);
    }
  }, [fetchDashboard]);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    setBusyId("sign-in");
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : "Sign-in failed.");
    } finally {
      setBusyId("");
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

  async function loadApplicationDetail(application: Application) {
    if (!session) return;
    setBusyId(`details-${application.id}`);
    setError("");
    try {
      const detail = await apiRequest<Application>(
        `/platform/school-applications/${application.id}`,
        session.access_token,
        { cache: "no-store" },
      );
      setApplicationDetail(detail);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load application details.");
    } finally {
      setBusyId("");
    }
  }

  async function reviewApplication(application: Application, action: "approve" | "reject") {
    if (!session) return;
    const reason =
      action === "reject"
        ? window.prompt("Enter a reason to share with the applicant:")
        : undefined;
    if (action === "reject" && !reason?.trim()) return;

    setBusyId(application.id);
    setError("");
    setNotice("");
    let actionError = "";
    try {
      if (action === "approve") {
        const result = await apiRequest<{
          schoolCode: string;
          administratorEmail: string;
          invitationStatus: "INVITED" | "ALREADY_AUTHENTICATED" | "INVITE_FAILED";
        }>(
          `/platform/school-applications/${application.id}/approve`,
          session.access_token,
          { method: "POST" },
        );
        setNotice(
          result.invitationStatus === "INVITED"
            ? `School approved. Code ${result.schoolCode} was assigned and an invitation was sent to ${result.administratorEmail}.`
            : result.invitationStatus === "INVITE_FAILED"
              ? `School approved. Code ${result.schoolCode} was assigned, but the invitation to ${result.administratorEmail} failed. Retry it from the school list.`
              : `School approved. Code ${result.schoolCode} was assigned; ${result.administratorEmail} is already the verified first administrator.`,
        );
      } else {
        await apiRequest(
          `/platform/school-applications/${application.id}/reject`,
          session.access_token,
          { method: "POST", body: JSON.stringify({ reason }) },
        );
        setNotice("The application was rejected and the reason was recorded.");
      }
    } catch (requestError) {
      actionError = requestError instanceof Error ? requestError.message : "Could not review this application.";
    } finally {
      await loadDashboard(session.access_token);
      if (!actionError) setApplicationDetail(null);
      if (actionError) setError(actionError);
      setBusyId("");
    }
  }

  async function retryInvitation(school: School) {
    if (!session) return;
    setBusyId(school.id);
    setError("");
    setNotice("");
    let actionError = "";
    try {
      await apiRequest(
        `/platform/schools/${school.id}/invite-admin`,
        session.access_token,
        { method: "POST" },
      );
      setNotice(`Administrator invitation sent for ${school.name}.`);
    } catch (requestError) {
      actionError = requestError instanceof Error ? requestError.message : "Could not send the administrator invitation.";
    } finally {
      await loadDashboard(session.access_token);
      if (actionError) setError(actionError);
      setBusyId("");
    }
  }

  async function openSchool(school: School) {
    if (!session) return;
    setSchoolDetailLoading(true);
    setError("");
    try {
      const detail = await apiRequest<SchoolDetail>(`/platform/schools/${school.id}`, session.access_token, { cache: "no-store" });
      setSchoolDetail(detail);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not open this school.");
    } finally {
      setSchoolDetailLoading(false);
    }
  }

  async function suspendOrReactivateSchool(school: School, action: "suspend" | "reactivate") {
    if (!session) return;
    setBusyId(school.id);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/platform/schools/${school.id}/${action}`, session.access_token, { method: "POST" });
      setNotice(`${school.name} was ${action === "suspend" ? "suspended" : "reactivated"}.`);
      await loadDashboard(session.access_token);
      if (schoolDetail?.id === school.id) await openSchool(school);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : `Could not ${action} this school.`);
    } finally {
      setBusyId("");
    }
  }

  async function activateSchool(school: School) {
    if (!session) return;
    setBusyId(school.id);
    setError("");
    setNotice("");
    let actionError = "";
    try {
      await apiRequest(
        `/platform/schools/${school.id}/activate`,
        session.access_token,
        { method: "POST" },
      );
      setNotice(`${school.name} is active and discoverable.`);
    } catch (requestError) {
      actionError = requestError instanceof Error ? requestError.message : "Could not activate this school.";
    } finally {
      await loadDashboard(session.access_token);
      if (actionError) setError(actionError);
      setBusyId("");
    }
  }

  const activeSchools = schools.filter((school) => school.status === "ACTIVE").length;
  const onboardingSchools = schools.filter((school) => school.status === "ONBOARDING").length;
  const suspendedSchools = schools.filter((school) => school.status === "SUSPENDED").length;
  const searchTerm = schoolSearch.trim().toLocaleLowerCase();
  const filteredSchools = schools.filter((school) => {
    const matchesStatus = schoolStatusFilter === "ALL" || school.status === schoolStatusFilter;
    const searchableValues = [
      school.name,
      school.location,
      school.slug,
      school.schoolCode,
      school.organisation.name,
      ...school.campuses.map((campus) => campus.name),
      ...school.memberships.map((membership) => membership.email),
    ];
    const matchesSearch = !searchTerm || searchableValues.some((value) => value.toLocaleLowerCase().includes(searchTerm));
    return matchesStatus && matchesSearch;
  });
  const schoolStatusFilters: { id: SchoolStatusFilter; label: string; count: number }[] = [
    { id: "ALL", label: "All schools", count: schools.length },
    { id: "ONBOARDING", label: "Onboarding", count: onboardingSchools },
    { id: "ACTIVE", label: "Active", count: activeSchools },
    { id: "SUSPENDED", label: "Suspended", count: suspendedSchools },
  ];

  return (
    <main className="console-shell">
      <aside className={`console-sidebar ${session ? "" : "console-sidebar-signed-out"}`}>
        <Link className="console-brand" href="/" aria-label="SmartSchools Platform Console">
          <span className="console-brand-mark brand-symbol" aria-hidden="true" />
          <span>smart<span>schools</span><small>PLATFORM CONSOLE</small></span>
        </Link>
        {session ? (
          <>
            <div className="console-nav-label">PLATFORM</div>
            <nav className="console-nav" aria-label="Platform navigation">
              <a className={activeSection === "overview" ? "console-nav-active" : ""} href="#overview" onClick={() => setActiveSection("overview")}><span>◫</span> Overview</a>
              <a className={activeSection === "schools" ? "console-nav-active" : ""} href="#schools" onClick={() => setActiveSection("schools")}><span>⌂</span> Schools <b>{schools.length}</b></a>
              <a className={activeSection === "onboarding" ? "console-nav-active" : ""} href="#onboarding" onClick={() => setActiveSection("onboarding")}><span>↗</span> Onboarding <b>{applications.length}</b></a>
            </nav>
            <div className="console-sidebar-context">
              <div className="console-sidebar-context-heading">
                <span>Platform health</span>
                <i />
              </div>
              <strong>All systems operational</strong>
              <div className="console-sidebar-context-meta">
                <span>Active</span><b>{activeSchools}</b>
                <span>Pending</span><b>{applications.length}</b>
              </div>
            </div>
          </>
        ) : null}
        <div className="console-sidebar-bottom">
          {session ? (
            <div className="console-user">
              <span className="console-user-avatar">
                {(session.user.email ?? "OP").slice(0, 2).toUpperCase()}
              </span>
              <span>
                <strong>{session.user.email}</strong>
                <small>Authenticated operator</small>
              </span>
            </div>
          ) : (
            <Link className="console-back-link" href="http://localhost:3000">← Back to SmartSchools</Link>
          )}
        </div>
      </aside>

      <section className="console-main" id="overview">
        <header className="console-topbar">
          <div className="console-breadcrumb">Platform <span>/</span> Overview</div>
          <div className="console-topbar-actions">
            <ThemeToggle />
            <span className="console-preview-chip"><i /> {session ? "Live records" : "Secure sign-in"}</span>
            {session ? (
              <div className="console-account">
                <button
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  className="console-top-avatar console-account-button"
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  type="button"
                >
                  {(session.user.email ?? "OP").slice(0, 2).toUpperCase()}
                </button>
                {accountMenuOpen ? (
                  <div className="console-account-menu" role="menu">
                    <div className="console-account-summary">
                      <strong>Platform operator</strong>
                      <span>{session.user.email}</span>
                    </div>
                    <button onClick={() => void handleSignOut()} role="menuitem" type="button">
                      Sign out
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </header>

        <div className="console-content">
          <div className="console-welcome-row">
            <div>
              <span className="console-eyebrow">SMARTSCHOOLS OPERATIONS</span>
              <h1>Platform overview</h1>
              <p>Review applications, provision schools, and manage their activation.</p>
            </div>
          </div>

          {!supabase ? (
            <div className="console-notice" role="alert">
              <span>!</span>
              <p>Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to sign in.</p>
            </div>
          ) : authLoading ? (
            <LoadingScreen title="Checking secure session" message="Verifying your platform operator access…" compact />
          ) : !session ? (
            <div className="console-auth-layout">
              <section className="console-auth-intro">
                <span className="console-eyebrow">SMARTSCHOOLS OPERATIONS</span>
                <h2>Platform access</h2>
                <p>Authorized operators review applications and activate schools across the SmartSchools network.</p>
              </section>
              <section className="console-panel console-auth-panel">
                <span className="console-eyebrow">AUTHORIZED OPERATORS ONLY</span>
                <h2>Sign in to continue</h2>
                <p>Use your operator account. School administrator accounts do not have platform access.</p>
                <form className="console-auth-form" onSubmit={handleSignIn}>
                  <label>Email address<input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>
                  <label>Password<input autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></label>
                  {error ? <p className="console-error" role="alert">{error}</p> : null}
                  <button className="console-primary-action" disabled={busyId === "sign-in"} type="submit">
                    {busyId === "sign-in" ? "Signing in…" : "Sign in securely"}
                  </button>
                </form>
              </section>
            </div>
          ) : (
            <>
              {error ? <div className="console-notice console-notice-error" role="alert"><span>!</span><p>{error}</p></div> : null}
              {notice ? <div className="console-notice console-notice-success" role="status"><span>✓</span><p>{notice}</p></div> : null}
              {error.includes("authorized SmartSchools platform operator") ? (
                <div className="console-notice"><span>i</span><p>Ask an existing operator to authorize this Supabase account before continuing.</p></div>
              ) : null}

              <section className="console-metrics" aria-label="Platform metrics">
                <article className="console-metric-card">
                  <div><span>Schools in platform</span><b>↗</b></div>
                  <strong>{schools.length}</strong>
                  <small><i className="metric-dot blue" /> Tenant records under management</small>
                </article>
                <article className="console-metric-card">
                  <div><span>Active schools</span><b>↗</b></div>
                  <strong>{activeSchools}</strong>
                  <small><i className="metric-dot green" /> Publicly discoverable tenants</small>
                </article>
                <article className="console-metric-card">
                  <div><span>In onboarding</span><b>↗</b></div>
                  <strong>{onboardingSchools}</strong>
                  <small><i className="metric-dot gold" /> Private tenant setup</small>
                </article>
                <article className="console-metric-card">
                  <div><span>Awaiting review</span><b>↗</b></div>
                  <strong>{applications.length}</strong>
                  <small><i className="metric-dot blue" /> Awaiting an operator decision</small>
                </article>
              </section>

              <div className="console-content-grid">
                <section className="console-panel console-schools" id="onboarding">
                  <div className="console-panel-heading">
                    <div><span className="console-eyebrow">APPLICATION REVIEW</span><h2>School applications</h2></div>
                    <span className="console-panel-count">{applications.length} pending</span>
                  </div>
                  {loading ? <p className="console-empty">Loading applications…</p> : applications.length ? (
                    <div className="console-table-wrap console-application-table-wrap">
                      <table className="console-application-table">
                        <thead><tr><th>School</th><th>Applicant</th><th>Submitted</th><th>Review</th></tr></thead>
                        <tbody>
                          {applications.map((application) => (
                            <tr key={application.id}>
                              <td>
                                <div className="console-school-name">
                                  <span className="console-school-avatar">{application.schoolName.slice(0, 2).toUpperCase()}</span>
                                  <span><strong>{application.schoolName}</strong><small>{application.organisationName} · {application.firstCampusName}, {application.location} · {application.schoolType}</small></span>
                                </div>
                              </td>
                              <td className="console-applicant-email">{application.contactEmail}</td>
                              <td className="console-date">{formatDate(application.createdAt)}</td>
                              <td>
                                <div className="console-row-actions">
                                  <button
                                    disabled={busyId === `details-${application.id}`}
                                    onClick={() => void loadApplicationDetail(application)}
                                    type="button"
                                  >
                                    {busyId === `details-${application.id}` ? "Loading…" : "Review details"}
                                  </button>
                                  <button disabled={busyId === application.id} onClick={() => void reviewApplication(application, "approve")} type="button">Approve</button>
                                  <button className="console-danger-action" disabled={busyId === application.id} onClick={() => void reviewApplication(application, "reject")} type="button">Reject</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="console-empty">{error ? "Applications could not be loaded." : "No applications are waiting for review."}</p>
                  )}
                  {applicationDetail ? (
                    <article className="console-application-detail" aria-labelledby="application-detail-heading">
                      <div className="console-panel-heading">
                        <div>
                          <span className="console-eyebrow">APPLICATION DETAILS</span>
                          <h3 id="application-detail-heading">{applicationDetail.schoolName}</h3>
                        </div>
                        <button className="console-text-button" onClick={() => setApplicationDetail(null)} type="button">Close</button>
                      </div>
                      <dl className="console-application-detail-grid">
                        <div><dt>Organisation</dt><dd>{applicationDetail.organisationName}</dd></div>
                        <div><dt>Ownership</dt><dd>{applicationDetail.ownershipType}</dd></div>
                        <div><dt>Registration number</dt><dd>{applicationDetail.registrationNumber || "Not provided"}</dd></div>
                        <div><dt>School type</dt><dd>{applicationDetail.schoolType}</dd></div>
                        <div><dt>First campus</dt><dd>{applicationDetail.firstCampusName}</dd></div>
                        <div><dt>Address</dt><dd>{applicationDetail.schoolAddress}, {applicationDetail.location}</dd></div>
                        <div><dt>Representative</dt><dd>{applicationDetail.contactName}</dd></div>
                        <div><dt>Representative email</dt><dd>{applicationDetail.contactEmail}</dd></div>
                        <div><dt>Representative phone</dt><dd>{applicationDetail.contactPhone}</dd></div>
                        <div><dt>School administrator</dt><dd>{applicationDetail.administratorEmail}</dd></div>
                        <div><dt>Submitted</dt><dd>{formatDate(applicationDetail.createdAt)}</dd></div>
                      </dl>
                      <div className="console-row-actions">
                        <button
                          disabled={busyId === applicationDetail.id}
                          onClick={() => void reviewApplication(applicationDetail, "approve")}
                          type="button"
                        >Approve and provision</button>
                        <button
                          className="console-danger-action"
                          disabled={busyId === applicationDetail.id}
                          onClick={() => void reviewApplication(applicationDetail, "reject")}
                          type="button"
                        >Reject application</button>
                      </div>
                    </article>
                  ) : null}
                  <p className="console-sample-caption">Approval provisions an organisation, its first school and campus, then invites the school administrator.</p>
                </section>

                <section className="console-panel console-schools" id="schools">
                  <div className="console-panel-heading">
                    <div><span className="console-eyebrow">TENANT CONTROL</span><h2>Schools</h2></div>
                    <span className="console-panel-count">{schools.length} total</span>
                  </div>
                  <div className="console-directory-controls">
                    <label className="console-search">
                      <span aria-hidden="true">⌕</span>
                      <input
                        aria-label="Search schools"
                        onChange={(event) => setSchoolSearch(event.target.value)}
                        placeholder="Search by school, location, code or admin"
                        type="search"
                        value={schoolSearch}
                      />
                    </label>
                    <div className="console-status-filters" aria-label="Filter schools by status" role="group">
                      {schoolStatusFilters.map((filter) => (
                        <button
                          aria-pressed={schoolStatusFilter === filter.id}
                          className={schoolStatusFilter === filter.id ? "is-selected" : ""}
                          key={filter.id}
                          onClick={() => setSchoolStatusFilter(filter.id)}
                          type="button"
                        >
                          {filter.label} <span>{filter.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {loading ? <p className="console-empty">Loading schools…</p> : filteredSchools.length ? (
                    <div className="console-table-wrap">
                      <table>
                        <thead><tr><th>School</th><th>Status</th><th>Administrator</th><th>Actions</th></tr></thead>
                        <tbody>
                          {filteredSchools.map((school) => {
                            const administrator = school.memberships[0];
                            return (
                              <tr key={school.id}>
                                <td>
                                  <div className="console-school-name">
                                    <span className="console-school-avatar">{school.name.slice(0, 2).toUpperCase()}</span>
                                    <span><strong>{school.name}</strong><small>{school.organisation.name} · {school.campuses.length} campus{school.campuses.length === 1 ? "" : "es"} · {school.location ?? school.slug} · {school.schoolCode}</small></span>
                                  </div>
                                </td>
                                <td><span className={`console-status status-${school.status.toLowerCase()}`}><i />{school.status}</span></td>
                                <td>
                                  <div className="console-admin-details">
                                    <strong>{administrator?.email ?? "Not assigned"}</strong>
                                    <small>{administrator?.status ?? "No administrator invitation"}</small>
                                  </div>
                                </td>
                                <td>
                                  <div className="console-row-actions">
                                    <button onClick={() => void openSchool(school)} type="button">View school</button>
                                    {administrator?.status === "INVITE_FAILED" || administrator?.status === "INVITE_PENDING" ? (
                                      <button disabled={busyId === school.id} onClick={() => void retryInvitation(school)} type="button">Send / retry invite</button>
                                    ) : null}
                                    {school.status === "ONBOARDING" && administrator?.status === "ACTIVE" ? (
                                      <button disabled={busyId === school.id} onClick={() => void activateSchool(school)} type="button">Activate</button>
                                    ) : null}
                                    {school.status === "ACTIVE" ? (
                                      <button className="console-danger-action" disabled={busyId === school.id} onClick={() => void suspendOrReactivateSchool(school, "suspend")} type="button">Suspend</button>
                                    ) : null}
                                    {school.status === "SUSPENDED" ? (
                                      <button disabled={busyId === school.id} onClick={() => void suspendOrReactivateSchool(school, "reactivate")} type="button">Reactivate</button>
                                    ) : null}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="console-empty">
                      {schools.length ? (
                        <>No schools match these filters. <button className="console-reset-filters" onClick={() => { setSchoolSearch(""); setSchoolStatusFilter("ALL"); }} type="button">Clear filters</button></>
                      ) : error ? "Schools could not be loaded." : "No schools have been provisioned yet."}
                    </p>
                  )}
                  {schoolDetailLoading ? <p className="console-empty">Loading school records…</p> : null}
                  {schoolDetail ? (
                    <article className="console-school-detail" aria-labelledby="school-detail-heading">
                      <div className="console-school-detail-header">
                        <div className="console-school-detail-title">
                          <span className="console-school-avatar">{schoolDetail.name.slice(0, 2).toUpperCase()}</span>
                          <div>
                            <span className="console-eyebrow">SCHOOL MANAGEMENT</span>
                            <h3 id="school-detail-heading">{schoolDetail.name}</h3>
                            <p>{schoolDetail.organisation.name} · {schoolDetail.location} · {schoolDetail.schoolCode}</p>
                          </div>
                        </div>
                        <button className="console-text-button" onClick={() => setSchoolDetail(null)} type="button">Close</button>
                      </div>

                      <div className="console-school-detail-status">
                        <span className={`console-status status-${schoolDetail.status.toLowerCase()}`}><i />{schoolDetail.status}</span>
                        <span>{schoolDetail.discoverable ? "Public directory visible" : "Not publicly discoverable"}</span>
                      </div>

                      <div className="console-school-summary">
                        <article><strong>{schoolDetail.summary.teachers}</strong><span>Teachers</span></article>
                        <article><strong>{schoolDetail.summary.students}</strong><span>Students</span></article>
                        <article><strong>{schoolDetail.summary.parents}</strong><span>Parents</span></article>
                        <article><strong>{schoolDetail.summary.campuses}</strong><span>Campuses</span></article>
                        <article><strong>{schoolDetail.summary.classArms}</strong><span>Class arms</span></article>
                        <article><strong>{schoolDetail.summary.subjectOfferings}</strong><span>Offerings</span></article>
                      </div>

                      <div className="console-school-detail-grid">
                        <section>
                          <div className="console-panel-heading"><div><span className="console-eyebrow">PEOPLE</span><h3>People</h3></div></div>
                          <div className="console-person-list">
                            {schoolDetail.memberships.filter((membership) => membership.role !== "STUDENT").map((membership) => (
                              <div className="console-person-row" key={membership.id}>
                                <span className="console-person-avatar">{membership.email.slice(0, 2).toUpperCase()}</span>
                                <div><strong>{membership.email}</strong><small>{membership.role.replaceAll("_", " ")}</small></div>
                                <span className={`console-status status-${membership.status === "ACTIVE" ? "active" : "onboarding"}`}><i />{membership.status}</span>
                              </div>
                            ))}
                            {schoolDetail.students.map((student) => (
                              <div className="console-person-row" key={student.id}>
                                <span className="console-person-avatar">{`${student.firstName[0] ?? ""}${student.lastName[0] ?? ""}`.toUpperCase()}</span>
                                <div>
                                  <strong>{student.firstName} {student.lastName}</strong>
                                  <small>{student.studentNumber ? `Student · ${student.studentNumber}` : "Student"}{student.enrollments[0] ? ` · ${student.enrollments[0].academicYear.name} ${student.enrollments[0].classArm.grade.name} ${student.enrollments[0].classArm.name}` : ""}</small>
                                </div>
                                <span className={`console-status status-${student.loginMembership?.status === "ACTIVE" ? "active" : "onboarding"}`}><i />{student.loginMembership?.status ?? "NO LOGIN"}</span>
                              </div>
                            ))}
                            {!schoolDetail.memberships.length && !schoolDetail.students.length ? <p className="console-empty">No people have been added yet.</p> : null}
                          </div>
                        </section>

                        <section>
                          <div className="console-panel-heading"><div><span className="console-eyebrow">ACADEMICS</span><h3>School structure</h3></div></div>
                          <dl className="console-school-detail-list">
                            <div><dt>Campuses</dt><dd>{schoolDetail.campuses.map((campus) => campus.name).join(", ") || "None"}</dd></div>
                            <div><dt>Academic years</dt><dd>{schoolDetail.academicYears.map((year) => year.name).join(", ") || "None"}</dd></div>
                            <div><dt>Class arms</dt><dd>{schoolDetail.classArms.map((arm) => `${arm.grade.name} ${arm.name}`).join(", ") || "None"}</dd></div>
                            <div><dt>Subjects</dt><dd>{schoolDetail.subjects.map((subject) => subject.name).join(", ") || "None"}</dd></div>
                          </dl>
                        </section>
                      </div>

                      <div className="console-school-detail-actions">
                        {schoolDetail.memberships.find((membership) => membership.role === "SCHOOL_ADMIN")?.status !== "ACTIVE" ? (
                          <button disabled={busyId === schoolDetail.id} onClick={() => void retryInvitation(schoolDetail)} type="button">Send / retry administrator invite</button>
                        ) : null}
                        {schoolDetail.status === "ONBOARDING" ? (
                          <button disabled={busyId === schoolDetail.id} onClick={() => void activateSchool(schoolDetail)} type="button">Activate school</button>
                        ) : null}
                        {schoolDetail.status === "ACTIVE" ? (
                          <button className="console-danger-action" disabled={busyId === schoolDetail.id} onClick={() => void suspendOrReactivateSchool(schoolDetail, "suspend")} type="button">Suspend school</button>
                        ) : null}
                        {schoolDetail.status === "SUSPENDED" ? (
                          <button disabled={busyId === schoolDetail.id} onClick={() => void suspendOrReactivateSchool(schoolDetail, "reactivate")} type="button">Reactivate school</button>
                        ) : null}
                        <a className="console-detail-link" href={`http://localhost:3003/s/${schoolDetail.slug}`} target="_blank" rel="noreferrer">Open public school</a>
                      </div>
                    </article>
                  ) : null}
                  <p className="console-sample-caption">Only active, discoverable schools appear in the public directory.</p>
                </section>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
