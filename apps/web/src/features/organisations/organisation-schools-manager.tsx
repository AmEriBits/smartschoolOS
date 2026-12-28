"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { clearCachedView, getCachedView, isCachedViewFresh, setCachedView } from "@/lib/view-cache";
import { TeacherPlacementsPanel } from "./teacher-placements-panel";
import { OrganisationLifecycleReport } from "./lifecycle-report";
import { OrganisationTransferPanel } from "./organisation-transfer-panel";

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
  classArms: {
    id: string;
    name: string;
    grade: { name: string };
    campus: { id: string; name: string };
    academicYear: { name: string };
  }[];
  memberships: { email: string; status: string }[];
};

type OrganisationWorkspace = {
  organisation: { name: string; slug: string };
  capabilities: {
    canAddCampuses: boolean;
    canRequestSchools: boolean;
    canManageAdministrators: boolean;
  };
  schools: OrganisationSchool[];
  pendingApplications: { id: string; schoolName: string; status: string; createdAt: string }[];
  teacherAccess: {
    teachers: { id: string; email: string; school: { id: string; name: string } }[];
    grants: {
      id: string;
      reason: string;
      expiresAt: string;
      teacherMembership: { id: string; email: string; school: { id: string; name: string } };
      targetSchool: { id: string; name: string };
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
  } | null;
};

type CreationMode = "campus" | "school";

export function OrganisationSchoolsManager({ organisationSlug }: { organisationSlug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const cacheKey = `organisation-schools:${organisationSlug}`;
  const [session, setSession] = useWorkspaceSession();
  const [workspace, setWorkspace] = useState<OrganisationWorkspace | null>(null);
  const [creationMode, setCreationMode] = useState<CreationMode>("campus");
  const [schoolName, setSchoolName] = useState("");
  const [firstCampusName, setFirstCampusName] = useState("Main Campus");
  const [schoolAddress, setSchoolAddress] = useState("");
  const [location, setLocation] = useState("");
  const [schoolType, setSchoolType] = useState("");
  const [otherSchoolType, setOtherSchoolType] = useState("");
  const [ownershipType, setOwnershipType] = useState("Private");
  const [otherOwnershipType, setOtherOwnershipType] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [officialDomain, setOfficialDomain] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [administratorEmail, setAdministratorEmail] = useState("");
  const [campusSchoolId, setCampusSchoolId] = useState("");
  const [campusName, setCampusName] = useState("");
  const [campusAddress, setCampusAddress] = useState("");
  const [grantTeacherId, setGrantTeacherId] = useState("");
  const [grantSchoolId, setGrantSchoolId] = useState("");
  const [grantCampusIds, setGrantCampusIds] = useState<string[]>([]);
  const [grantClassArmIds, setGrantClassArmIds] = useState<string[]>([]);
  const [includeClassRosters, setIncludeClassRosters] = useState(false);
  const [grantExpiresOn, setGrantExpiresOn] = useState(() => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [grantDateBounds] = useState(() => {
    return {
      min: new Date().toISOString().slice(0, 10),
      max: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    };
  });
  const [grantReason, setGrantReason] = useState("");
  const [revokingGrantId, setRevokingGrantId] = useState("");
  const [loading, setLoading] = useState(() => Boolean(supabase));
  const [busy, setBusy] = useState(false);
  const [retryingSchoolId, setRetryingSchoolId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setAdministratorEmail(data.session?.user.email ?? "");
        if (data.session) {
          const cached = getCachedView<OrganisationWorkspace>(cacheKey, data.session.user.id);
          setWorkspace(cached ?? null);
          setLoading(!isCachedViewFresh(cacheKey, data.session.user.id));
        } else {
          setLoading(false);
        }
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "INITIAL_SESSION") return;
      if (!setSession(nextSession)) return;
      if (nextSession?.user.email) setAdministratorEmail((current) => current || nextSession.user.email || "");
      if (nextSession) {
        const cached = getCachedView<OrganisationWorkspace>(cacheKey, nextSession.user.id);
        setWorkspace(cached ?? null);
        setLoading(!isCachedViewFresh(cacheKey, nextSession.user.id));
      } else {
        clearCachedView(cacheKey);
        setWorkspace(null);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [cacheKey, supabase, setSession]);

  const fetchWorkspace = useCallback((accessToken: string) => {
    return apiRequest<OrganisationWorkspace>(`/organisations/${encodeURIComponent(organisationSlug)}/schools`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
  }, [organisationSlug]);

  useEffect(() => {
    if (!session) return;
    if (isCachedViewFresh(cacheKey, session.user.id)) return;
    let active = true;
    void fetchWorkspace(session.access_token).then((result) => {
      if (active) {
        setWorkspace(result);
        setCachedView(cacheKey, session.user.id, result);
        setCampusSchoolId((current) => current || result.schools[0]?.id || "");
        const firstTeacher = result.teacherAccess?.teachers[0];
        setGrantTeacherId((current) => current || firstTeacher?.id || "");
        setGrantSchoolId((current) => current || result.schools.find((school) =>
          school.status === "ACTIVE" && school.id !== firstTeacher?.school.id,
        )?.id || "");
      }
    }).catch((loadError: unknown) => {
      if (active) {
        setWorkspace(null);
        clearCachedView(cacheKey, session.user.id);
        setError(loadError instanceof Error ? loadError.message : "Could not load this organisation.");
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [cacheKey, fetchWorkspace, session]);

  async function reloadWorkspace(accessToken: string) {
    if (!session) return;
    const result = await fetchWorkspace(accessToken);
    setWorkspace(result);
    setCachedView(cacheKey, session.user.id, result);
    setCampusSchoolId((current) => current || result.schools[0]?.id || "");
    setGrantTeacherId((current) =>
      result.teacherAccess?.teachers.some((teacher) => teacher.id === current)
        ? current
        : result.teacherAccess?.teachers[0]?.id ?? "",
    );
    const selectedTeacher = result.teacherAccess?.teachers.find((teacher) => teacher.id === grantTeacherId)
      ?? result.teacherAccess?.teachers[0];
    setGrantSchoolId((current) =>
      result.schools.some((school) => school.id === current && school.status === "ACTIVE" && school.id !== selectedTeacher?.school.id)
        ? current
        : result.schools.find((school) => school.status === "ACTIVE" && school.id !== selectedTeacher?.school.id)?.id ?? "",
    );
  }

  async function submitSchoolApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const application = await apiRequest<{ schoolName: string }>(
        `/organisations/${encodeURIComponent(organisationSlug)}/schools/applications`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({
            schoolName,
            firstCampusName,
            schoolAddress,
            location,
            schoolType: schoolType === "Other" ? otherSchoolType.trim() : schoolType,
            ownershipType: ownershipType === "Other" ? otherOwnershipType.trim() : ownershipType,
            registrationNumber: registrationNumber || undefined,
            officialDomain: officialDomain || undefined,
            contactName,
            contactPhone,
            administratorEmail,
          }),
        },
      );
      await reloadWorkspace(session.access_token);
      setSchoolName("");
      setFirstCampusName("Main Campus");
      setSchoolAddress("");
      setLocation("");
      setSchoolType("");
      setOtherSchoolType("");
      setOwnershipType("Private");
      setOtherOwnershipType("");
      setRegistrationNumber("");
      setOfficialDomain("");
      setContactName("");
      setContactPhone("");
      setAdministratorEmail(session.user.email ?? "");
      setNotice(`${application.schoolName} was submitted for platform review. It will appear under this organisation after it is approved.`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not submit the school application.");
    } finally {
      setBusy(false);
    }
  }

  async function addCampus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !workspace) return;
    const school = workspace.schools.find((item) => item.id === campusSchoolId);
    if (!school) {
      setError("Choose a school before adding a campus.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/schools/${encodeURIComponent(school.slug)}/setup/campuses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ name: campusName, address: campusAddress || undefined }),
      });
      await reloadWorkspace(session.access_token);
      setCampusName("");
      setCampusAddress("");
      setNotice(`${campusName} was added to ${school.name}.`);
    } catch (campusError) {
      setError(campusError instanceof Error ? campusError.message : "Could not add the campus.");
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
      await reloadWorkspace(session.access_token);
      setNotice(`An administrator invitation was sent to ${school.memberships[0]?.email}.`);
    } catch (inviteError) {
      setError(inviteError instanceof Error ? inviteError.message : "Could not send the invitation.");
    } finally {
      setRetryingSchoolId("");
    }
  }

  async function createTeacherAccessGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !workspace?.teacherAccess) return;
    if (!grantCampusIds.length) {
      setError("Select at least one approved campus.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/organisations/${encodeURIComponent(organisationSlug)}/schools/teacher-access-grants`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({
            teacherMembershipId: grantTeacherId,
            targetSchoolId: grantSchoolId,
            campusIds: grantCampusIds,
            expiresAt: new Date(`${grantExpiresOn}T23:59:59.999Z`).toISOString(),
            reason: grantReason,
            classArmIds: grantClassArmIds,
            includeClassRosters,
          }),
        },
      );
      await reloadWorkspace(session.access_token);
      setGrantReason("");
      setGrantCampusIds([]);
      setGrantClassArmIds([]);
      setIncludeClassRosters(false);
      setNotice("Read-only school access was granted.");
    } catch (grantError) {
      setError(grantError instanceof Error ? grantError.message : "Could not grant teacher access.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeTeacherAccessGrant(grantId: string) {
    if (!session) return;
    setRevokingGrantId(grantId);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/organisations/${encodeURIComponent(organisationSlug)}/schools/teacher-access-grants/${grantId}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${session.access_token}` } },
      );
      await reloadWorkspace(session.access_token);
      setNotice("Teacher access was revoked.");
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Could not revoke teacher access.");
    } finally {
      setRevokingGrantId("");
    }
  }

  if (loading && !workspace) {
    return <div className="organisation-management-card" role="status">Loading your organisation workspace…</div>;
  }

  if (!session) {
    return (
      <div className="organisation-management-card" role="status">
        <h2>Sign in to view this organisation.</h2>
        <p>Use an active organisation or school administrator account.</p>
        <Link className="button button-dark" href="/schools/new">Continue to sign in</Link>
      </div>
    );
  }

  const schools = workspace?.schools ?? [];
  const capabilities = workspace?.capabilities;
  const teacherAccess = workspace?.teacherAccess;
  const selectedTeacher = teacherAccess?.teachers.find((teacher) => teacher.id === grantTeacherId);
  const grantTargetSchools = schools.filter((school) =>
    school.status === "ACTIVE" && school.id !== selectedTeacher?.school.id,
  );
  const grantTargetSchool = grantTargetSchools.find((school) => school.id === grantSchoolId);
  const grantClassArms = (grantTargetSchool?.classArms ?? []).filter((classArm) =>
    grantCampusIds.includes(classArm.campus.id),
  );
  const allowedModes = [
    ...(capabilities?.canAddCampuses ? ["campus" as const] : []),
    ...(capabilities?.canRequestSchools ? ["school" as const] : []),
  ];
  const activeMode = allowedModes.includes(creationMode) ? creationMode : allowedModes[0];

  return (
    <div className="organisation-page-content">
      <header className="organisation-workspace-heading">
        <span className="eyebrow">ORGANISATION WORKSPACE</span>
        <h2>{workspace?.organisation.name ?? organisationSlug}</h2>
        <p>View the schools and campuses connected to this organisation.</p>
      </header>
      <div className="organisation-management-grid">
        <CollapsibleSection
          className="organisation-management-card"
          heading={
            <div className="organisation-section-heading">
              <div><span className="eyebrow">YOUR SCHOOLS</span><h2>School entities</h2></div>
              <span className="organisation-count">{schools.length}</span>
            </div>
          }
          label="school entities"
          mobileCollapsed={false}
        >
          {error ? <p className="onboarding-message onboarding-error" role="alert">{error}</p> : null}
          {notice ? <p className="onboarding-message onboarding-success" role="status">{notice}</p> : null}
          {schools.length ? (
            <div className="organisation-school-list">
              {schools.map((school, schoolIndex) => (
                <CollapsibleSection
                  className="organisation-school-card"
                  heading={
                    <div className="organisation-school-summary">
                      <div className="organisation-school-card-top">
                        <span className="organisation-school-code">{school.schoolCode}</span>
                        <span className={`organisation-school-status status-${school.status.toLowerCase()}`}>{school.status}</span>
                      </div>
                      <h3>{school.name}</h3>
                    </div>
                  }
                  key={school.id}
                  label={`${school.name} details`}
                  mobileCollapsed={schoolIndex > 0}
                >
                  <p>{school.location} · {school.schoolType}</p>
                  <p className="organisation-campus-summary">
                    {school.campuses.length} campus{school.campuses.length === 1 ? "" : "es"}: {school.campuses.map((campus) => campus.name).join(", ")}
                  </p>
                  <div className="organisation-school-actions">
                    {school.memberships.length ? (
                      <Link className="text-link" href={`/s/${school.slug}/workspace/school-admin`}>
                        Open school setup <span aria-hidden="true">↗</span>
                      </Link>
                    ) : <span className="organisation-readonly-note">School summary</span>}
                    {school.memberships[0] && ["INVITE_PENDING", "INVITE_FAILED"].includes(school.memberships[0].status) ? (
                      <button disabled={retryingSchoolId === school.id} onClick={() => void retryAdministratorInvitation(school)} type="button">
                        {retryingSchoolId === school.id ? "Sending…" : "Send / retry admin invitation"}
                      </button>
                    ) : null}
                  </div>
                </CollapsibleSection>
              ))}
            </div>
          ) : <p className="organisation-empty">No schools are linked to this organisation yet.</p>}

          {workspace?.pendingApplications.length ? (
            <CollapsibleSection
              className="organisation-pending-applications"
              heading={<><span className="eyebrow">PLATFORM REVIEW</span><h3>School applications in review</h3></>}
              label="school applications in review"
            >
              {workspace.pendingApplications.map((application) => (
                <div className="organisation-pending-application" key={application.id}>
                  <strong>{application.schoolName}</strong>
                  <span>Submitted {new Date(application.createdAt).toLocaleDateString()}</span>
                </div>
              ))}
            </CollapsibleSection>
          ) : null}
        </CollapsibleSection>

        <CollapsibleSection
          className="organisation-management-card"
          heading={<><span className="eyebrow">GROW YOUR ORGANISATION</span><h2>Add a campus or request a new school.</h2></>}
          label="add a campus or request a school"
        >
          <p className="organisation-management-intro">Campuses are added directly. A separate school goes through platform review before provisioning.</p>
          {activeMode ? (
            <>
              {allowedModes.length > 1 ? (
                <fieldset className="organisation-mode-picker">
                  <legend>What would you like to add?</legend>
                  <label>
                    <input checked={activeMode === "campus"} onChange={() => setCreationMode("campus")} type="radio" value="campus" />
                    <span><strong>Add a campus</strong><small>Attach a campus to an existing school.</small></span>
                  </label>
                  <label>
                    <input checked={activeMode === "school"} onChange={() => setCreationMode("school")} type="radio" value="school" />
                    <span><strong>Request a school</strong><small>Submit it for platform review.</small></span>
                  </label>
                </fieldset>
              ) : null}
              {activeMode === "campus" ? (
                <form className="organisation-school-form" onSubmit={addCampus}>
                  <label>School
                    <DropdownSelect onValueChange={setCampusSchoolId} required value={campusSchoolId}>
                      {schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
                    </DropdownSelect>
                  </label>
                  <label>Campus name<input maxLength={160} onChange={(event) => setCampusName(event.target.value)} required value={campusName} /></label>
                  <label>Campus address<input maxLength={240} onChange={(event) => setCampusAddress(event.target.value)} value={campusAddress} /></label>
                  <button className="button button-dark organisation-school-submit" disabled={busy || !schools.length} type="submit">
                    {busy ? "Adding campus…" : "Add campus"} <span aria-hidden="true">→</span>
                  </button>
                </form>
              ) : (
                <form className="organisation-school-form" onSubmit={submitSchoolApplication}>
                  <label>School name<input maxLength={160} onChange={(event) => setSchoolName(event.target.value)} required value={schoolName} /></label>
                  <label>First campus<input maxLength={160} onChange={(event) => setFirstCampusName(event.target.value)} required value={firstCampusName} /></label>
                  <label>School address<input maxLength={240} onChange={(event) => setSchoolAddress(event.target.value)} required value={schoolAddress} /></label>
                  <div className="organisation-school-form-row">
                    <label>City or town<input maxLength={160} onChange={(event) => setLocation(event.target.value)} required value={location} /></label>
                    <label>School type
                      <DropdownSelect onValueChange={setSchoolType} required value={schoolType}>
                        <option value="">Select type</option><option>Primary school</option><option>Secondary school</option><option>K–12 school</option><option>Other</option>
                      </DropdownSelect>
                    </label>
                  </div>
                  {schoolType === "Other" ? (
                    <label>Specify school type
                      <input maxLength={120} onChange={(event) => setOtherSchoolType(event.target.value)} placeholder="e.g. Technical college" required value={otherSchoolType} />
                    </label>
                  ) : null}
                  <label>Ownership type
                    <DropdownSelect onValueChange={setOwnershipType} required value={ownershipType}>
                      <option>Private</option><option>Public</option><option>Faith-based</option><option>Community/NGO</option><option>Other</option>
                    </DropdownSelect>
                  </label>
                  {ownershipType === "Other" ? (
                    <label>Specify ownership type
                      <input maxLength={120} onChange={(event) => setOtherOwnershipType(event.target.value)} placeholder="e.g. Cooperative" required value={otherOwnershipType} />
                    </label>
                  ) : null}
                  <div className="organisation-school-form-row">
                    <label>Registration number (optional)<input maxLength={80} onChange={(event) => setRegistrationNumber(event.target.value)} value={registrationNumber} /></label>
                    <label>Official domain (optional)<input maxLength={253} onChange={(event) => setOfficialDomain(event.target.value)} value={officialDomain} /></label>
                  </div>
                  <label>Representative name<input maxLength={160} onChange={(event) => setContactName(event.target.value)} required value={contactName} /></label>
                  <div className="organisation-school-form-row">
                    <label>Representative phone<input maxLength={32} onChange={(event) => setContactPhone(event.target.value)} required value={contactPhone} /></label>
                    <label>School administrator email<input autoComplete="email" maxLength={254} onChange={(event) => setAdministratorEmail(event.target.value)} required type="email" value={administratorEmail} /></label>
                  </div>
                  <button className="button button-dark organisation-school-submit" disabled={busy} type="submit">
                    {busy ? "Submitting for review…" : "Submit for platform review"} <span aria-hidden="true">→</span>
                  </button>
                </form>
              )}
            </>
          ) : (
            <p className="organisation-readonly-note">You can view this organisation and its schools. An organisation administrator can add campuses or request new schools.</p>
          )}
        </CollapsibleSection>
        {workspace?.capabilities.canManageAdministrators && session ? (
          <>
            <OrganisationLifecycleReport slug={organisationSlug} token={session.access_token} />
            <OrganisationTransferPanel slug={organisationSlug} token={session.access_token} schools={schools} />
            <TeacherPlacementsPanel slug={organisationSlug} token={session.access_token} />
          </>
        ) : null}
        {teacherAccess ? (
          <CollapsibleSection
            className="organisation-management-card organisation-teacher-access"
            heading={<><span className="eyebrow">TEACHER ACCESS CONTROLS</span><h2>Grant temporary access to another school.</h2></>}
            label="temporary teacher access controls"
          >
            <p className="organisation-management-intro">
              Access is approved by an organisation administrator, limited to selected class groups, expires automatically, and is read-only. Class rosters are off unless explicitly enabled for a grant.
            </p>
            {teacherAccess.teachers.length && grantTargetSchools.length ? (
              <form className="organisation-school-form" onSubmit={(event) => void createTeacherAccessGrant(event)}>
                <label>Teacher with an active home school
                  <DropdownSelect
                    onValueChange={(teacherId) => {
                      setGrantTeacherId(teacherId);
                      const teacher = teacherAccess.teachers.find((item) => item.id === teacherId);
                      const nextSchool = schools.find((school) => school.status === "ACTIVE" && school.id !== teacher?.school.id);
                      setGrantSchoolId(nextSchool?.id ?? "");
                      setGrantCampusIds([]);
                      setGrantClassArmIds([]);
                      setIncludeClassRosters(false);
                    }}
                    required
                    value={grantTeacherId}
                  >
                    {teacherAccess.teachers.map((teacher) => (
                      <option key={teacher.id} value={teacher.id}>{teacher.email} · {teacher.school.name}</option>
                    ))}
                  </DropdownSelect>
                </label>
                <label>School to view
                  <DropdownSelect onValueChange={(schoolId) => { setGrantSchoolId(schoolId); setGrantCampusIds([]); setGrantClassArmIds([]); }} required value={grantSchoolId}>
                    {grantTargetSchools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
                  </DropdownSelect>
                </label>
                <fieldset className="organisation-mode-picker organisation-campus-picker">
                  <legend>Approved campuses</legend>
                  {grantTargetSchool?.campuses.length ? grantTargetSchool.campuses.map((campus) => (
                    <label key={campus.id}>
                      <input
                        checked={grantCampusIds.includes(campus.id)}
                        onChange={(event) => {
                          const nextCampusIds = event.target.checked
                            ? [...grantCampusIds, campus.id]
                            : grantCampusIds.filter((id) => id !== campus.id);
                          setGrantCampusIds(nextCampusIds);
                          setGrantClassArmIds((current) =>
                            current.filter((id) =>
                              grantTargetSchool?.classArms.some((classArm) =>
                                classArm.id === id && nextCampusIds.includes(classArm.campus.id),
                              ),
                            ),
                          );
                        }}
                        type="checkbox"
                        value={campus.id}
                      />
                      <span><strong>{campus.name}</strong></span>
                    </label>
                  )) : <p className="organisation-readonly-note">This school has no campuses to grant.</p>}
                </fieldset>
                <fieldset className="organisation-mode-picker organisation-campus-picker">
                  <legend>Approved class groups</legend>
                  {grantClassArms.length ? grantClassArms.map((classArm) => (
                    <label key={classArm.id}>
                      <input
                        checked={grantClassArmIds.includes(classArm.id)}
                        onChange={(event) => setGrantClassArmIds((current) =>
                          event.target.checked
                            ? [...current, classArm.id]
                            : current.filter((id) => id !== classArm.id),
                        )}
                        type="checkbox"
                        value={classArm.id}
                      />
                      <span><strong>{classArm.grade.name} {classArm.name}</strong><small>{classArm.academicYear.name} · {classArm.campus.name}</small></span>
                    </label>
                  )) : <p className="organisation-readonly-note">Select an approved campus with class groups.</p>}
                </fieldset>
                <label className="organisation-roster-opt-in">
                  <input
                    checked={includeClassRosters}
                    onChange={(event) => setIncludeClassRosters(event.target.checked)}
                    type="checkbox"
                  />
                  <span><strong>Include read-only student rosters</strong><small>Student names and numbers are limited to the approved classes. Family, finance, and teaching actions remain unavailable.</small></span>
                </label>
                <div className="organisation-school-form-row">
                  <label>Access expires
                    <input
                      max={grantDateBounds.max}
                      min={grantDateBounds.min}
                      onChange={(event) => setGrantExpiresOn(event.target.value)}
                      required
                      type="date"
                      value={grantExpiresOn}
                    />
                  </label>
                </div>
                <label>Reason for access
                  <textarea maxLength={500} minLength={8} onChange={(event) => setGrantReason(event.target.value)} required rows={3} value={grantReason} />
                </label>
                <button className="button button-dark organisation-school-submit" disabled={busy || !grantSchoolId || !grantCampusIds.length || !grantClassArmIds.length} type="submit">
                  {busy ? "Granting access…" : "Grant read-only access"} <span aria-hidden="true">→</span>
                </button>
              </form>
            ) : <p className="organisation-readonly-note">An active teacher and at least two active schools are needed to create a cross-school grant.</p>}
            <div className="organisation-active-grants">
              <h3>Current access grants</h3>
              {teacherAccess.grants.length ? teacherAccess.grants.map((grant) => (
                <article className="organisation-grant-row" key={grant.id}>
                  <div>
                    <strong>{grant.teacherMembership.email}</strong>
                    <span>{grant.teacherMembership.school.name} → {grant.targetSchool.name}</span>
                    <small>{grant.classArms.map(({ classArm }) => `${classArm.grade.name} ${classArm.name} · ${classArm.academicYear.name}`).join(", ")} · {grant.includeClassRosters ? "Read-only rosters enabled" : "No student rosters"} · Expires {new Date(grant.expiresAt).toLocaleDateString()}</small>
                  </div>
                  <button disabled={revokingGrantId === grant.id} onClick={() => void revokeTeacherAccessGrant(grant.id)} type="button">
                    {revokingGrantId === grant.id ? "Revoking…" : "Revoke access"}
                  </button>
                </article>
              )) : <p className="organisation-readonly-note">No active cross-school access grants.</p>}
            </div>
          </CollapsibleSection>
        ) : null}
      </div>
    </div>
  );
}
