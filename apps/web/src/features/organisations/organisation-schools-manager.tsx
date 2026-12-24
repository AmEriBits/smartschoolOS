"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";

type OrganisationSchool = {
  id: string;
  name: string;
  slug: string;
  schoolCode: string;
  location: string;
  schoolType: string;
  status: "ONBOARDING" | "ACTIVE" | "SUSPENDED";
  discoverable: boolean;
  campuses: { id: string; name: string; address: string | null; isMainSite: boolean }[];
  memberships: { email: string; status: string }[];
};

export function OrganisationSchoolsManager({ organisationSlug }: { organisationSlug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const [session, setSession] = useState<Session | null>(null);
  const [schools, setSchools] = useState<OrganisationSchool[]>([]);
  const [schoolName, setSchoolName] = useState("");
  const [firstCampusName, setFirstCampusName] = useState("Main Campus");
  const [location, setLocation] = useState("");
  const [schoolType, setSchoolType] = useState("");
  const [administratorEmail, setAdministratorEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retryingSchoolId, setRetryingSchoolId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setAdministratorEmail(data.session?.user.email ?? "");
        if (!data.session) setLoading(false);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user.email) setAdministratorEmail((current) => current || nextSession.user.email || "");
      if (!nextSession) setLoading(false);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const loadSchools = useCallback(async (accessToken: string) => {
    const result = await apiRequest<OrganisationSchool[]>(`/organisations/${encodeURIComponent(organisationSlug)}/schools`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    setSchools(result);
  }, [organisationSlug]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void loadSchools(session.access_token).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load this organisation.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [loadSchools, session]);

  async function createSchool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await apiRequest<{ name: string; schoolCode: string; administratorEmail: string; invitationStatus: string }>(
        `/organisations/${encodeURIComponent(organisationSlug)}/schools`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ schoolName, firstCampusName, location, schoolType, administratorEmail }),
        },
      );
      await loadSchools(session.access_token);
      setSchoolName("");
      setFirstCampusName("Main Campus");
      setLocation("");
      setSchoolType("");
      setAdministratorEmail(session.user.email ?? "");
      setNotice(`${created.name} was added with code ${created.schoolCode}. ${created.invitationStatus === "INVITED" ? `An administrator invitation was sent to ${created.administratorEmail}.` : created.invitationStatus === "INVITE_FAILED" ? `The invitation to ${created.administratorEmail} could not be sent. Retry it from the school card.` : "Your account is its first school administrator."}`);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not add the school.");
    } finally {
      setBusy(false);
    }
  }

  async function retryAdministratorInvitation(school: OrganisationSchool) {
    if (!session) return;
    setRetryingSchoolId(school.id);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/organisations/${encodeURIComponent(organisationSlug)}/schools/${school.id}/invite-admin`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      await loadSchools(session.access_token);
      setNotice(`An administrator invitation was sent to ${school.memberships[0]?.email}.`);
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : "Could not send the invitation.");
    } finally {
      setRetryingSchoolId("");
    }
  }

  if (loading) {
    return <div className="organisation-management-card" role="status">Loading your organisation workspace…</div>;
  }

  if (!session) {
    return (
      <div className="organisation-management-card" role="status">
        <h2>Sign in to manage this organisation.</h2>
        <p>Use the verified account that applied for this organisation.</p>
        <Link className="button button-dark" href="/schools/new">Continue to sign in</Link>
      </div>
    );
  }

  return (
    <div className="organisation-management-grid">
      <section className="organisation-management-card">
        <div className="organisation-section-heading">
          <div><span className="eyebrow">YOUR SCHOOLS</span><h2>School entities</h2></div>
          <span className="organisation-count">{loading ? "…" : schools.length}</span>
        </div>
        {error ? <p className="onboarding-message onboarding-error" role="alert">{error}</p> : null}
        {notice ? <p className="onboarding-message onboarding-success" role="status">{notice}</p> : null}
        {loading ? <p className="organisation-empty" role="status">Loading schools…</p> : schools.length ? (
          <div className="organisation-school-list">
            {schools.map((school) => (
              <article className="organisation-school-card" key={school.id}>
                <div className="organisation-school-card-top">
                  <span className="organisation-school-code">{school.schoolCode}</span>
                  <span className={`organisation-school-status status-${school.status.toLowerCase()}`}>{school.status}</span>
                </div>
                <h3>{school.name}</h3>
                <p>{school.location} · {school.schoolType}</p>
                <p className="organisation-campus-summary">
                  {school.campuses.length} campus{school.campuses.length === 1 ? "" : "es"}: {school.campuses.map((campus) => campus.name).join(", ")}
                </p>
                <div className="organisation-school-actions">
                  <Link className="text-link" href={`/s/${school.slug}/workspace/school-admin`}>
                    Open school setup <span aria-hidden="true">↗</span>
                  </Link>
                  {school.memberships[0] && ["INVITE_PENDING", "INVITE_FAILED"].includes(school.memberships[0].status) ? (
                    <button disabled={retryingSchoolId === school.id} onClick={() => void retryAdministratorInvitation(school)} type="button">
                      {retryingSchoolId === school.id ? "Sending…" : "Send / retry admin invitation"}
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : <p className="organisation-empty">No schools are linked to this organisation yet.</p>}
      </section>

      <section className="organisation-management-card">
        <span className="eyebrow">ADD A SCHOOL</span>
        <h2>Bring another school into this organisation.</h2>
        <p className="organisation-management-intro">Each school has its own setup and can have multiple campuses.</p>
        <form className="organisation-school-form" onSubmit={createSchool}>
          <label>School name<input maxLength={160} onChange={(event) => setSchoolName(event.target.value)} required value={schoolName} /></label>
          <div className="organisation-school-form-row">
            <label>First campus<input maxLength={160} onChange={(event) => setFirstCampusName(event.target.value)} required value={firstCampusName} /></label>
            <label>City or town<input maxLength={160} onChange={(event) => setLocation(event.target.value)} required value={location} /></label>
          </div>
          <label>School type
            <select onChange={(event) => setSchoolType(event.target.value)} required value={schoolType}>
              <option value="">Select type</option><option>Primary school</option><option>Secondary school</option><option>K–12 school</option><option>School group</option>
            </select>
          </label>
          <label>First school administrator email<input autoComplete="email" maxLength={254} onChange={(event) => setAdministratorEmail(event.target.value)} required type="email" value={administratorEmail} /></label>
          <button className="button button-dark organisation-school-submit" disabled={busy} type="submit">
            {busy ? "Adding school…" : "Add school"} <span aria-hidden="true">→</span>
          </button>
        </form>
      </section>
    </div>
  );
}
