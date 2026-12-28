"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { LoadingScreen } from "@smartschools/ui/loading-screen";
import { useWorkspaceSession } from "@/lib/use-workspace-session";
import { PlacementRenewals } from "./placement-renewals";
import { ExternalTransfers } from "./external-transfers";
import { PeopleLifecycle } from "./people-lifecycle";
import { PeopleLifecycleHistory } from "./people-lifecycle-history";
import { StudentDisciplinePanel } from "./student-discipline-panel";
import { OutgoingTransfers } from "./outgoing-transfers";
import { FamilyAppealsPanel } from "./family-appeals-panel";
import { IncomingTeacherPlacements } from "./incoming-teacher-placements";
import { IncomingTransfers } from "./incoming-transfers";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { clearCachedView, getCachedView, isCachedViewFresh, setCachedView } from "@/lib/view-cache";

type PeopleData = {
  school: { id: string; name: string; slug: string; status: string };
  teachers: {
    id: string;
    email: string;
    status: string;
    createdAt: string;
    invitations: { id: string; status: string; expiresAt: string }[];
  }[];
  guardians: {
    id: string;
    email: string;
    status: string;
    guardianRelationships: { id: string; status: string; relationship: string; revokedAt: string | null; student: { firstName: string; lastName: string } }[];
    invitations: { id: string; status: string; expiresAt: string }[];
  }[];
  students: {
    id: string;
    firstName: string;
    lastName: string;
    studentNumber: string | null;
    discipline: { id: string; suspendedAt: string; reason: string; notice: string }[];
    loginId: string | null;
    loginMembership: { status: string; needsPasswordChange: boolean } | null;
    enrollments: {
      id: string;
      status: "ACTIVE" | "ENDED";
      startsAt: string;
      endsAt: string | null;
      transferReason: string | null;
      classArm: {
        id: string;
        name: string;
        grade: { name: string };
        campus: { name: string };
      };
      academicYear: { id: string; name: string };
    }[];
  }[];
  classArms: {
    id: string;
    name: string;
    academicYear: { id: string; name: string };
    campus: { name: string };
    grade: { name: string };
  }[];
  subjectOfferings: {
    id: string;
    subject: { name: string };
    term: { name: string; academicYear: { name: string } };
    classArm: {
      name: string;
      grade: { name: string };
      campus: { name: string };
    };
  }[];
  teacherAssignments: {
    id: string;
    teacher: { id: string; email: string; status: string };
    subjectOffering: {
      subject: { name: string };
      term: { name: string; academicYear: { name: string } };
      classArm: {
        name: string;
        grade: { name: string };
        campus: { name: string };
      };
    };
  }[];
};

type StudentCredentials = {
  student: { id: string; firstName: string; lastName: string };
  loginId: string;
  temporaryPassword: string;
};

function PeopleMessage({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children?: ReactNode;
}) {
  return (
    <main className="school-setup-page">
      <section className="setup-message">
        <span className="setup-eyebrow">SMARTSCHOOLS · SCHOOL ADMIN</span>
        <h1>{title}</h1>
        <p>{message}</p>
        {children}
      </section>
    </main>
  );
}

function teacherStatus(status: string) {
  return status.replaceAll("_", " ").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { value += '"'; index += 1; }
      else quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(value.trim()); value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value.trim()); value = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else value += character;
  }
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  if (quoted) throw new Error("The CSV has an unclosed quoted value.");
  if (rows.length < 2) throw new Error("Add a header row and at least one record to the CSV.");
  const headers = rows[0].map((header) => header.replace(/^\uFEFF/, "").toLowerCase());
  return rows.slice(1).map((cells, index) => {
    if (cells.length !== headers.length) throw new Error(`CSV row ${index + 2} has a different number of columns from the header.`);
    return Object.fromEntries(headers.map((header, cellIndex) => [header, cells[cellIndex]]));
  });
}

export function SchoolPeopleWorkspace({ schoolSlug }: { schoolSlug: string }) {
  const [supabase] = useState(getSupabaseBrowserClient);
  const cacheKey = `school-people:${schoolSlug}`;
  const [session, setSession] = useWorkspaceSession();
  const [people, setPeople] = useState<PeopleData | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [issuedCredentials, setIssuedCredentials] = useState<StudentCredentials | null>(null);
  const [importType, setImportType] = useState<"students" | "teachers">("students");
  const [transferStudentId, setTransferStudentId] = useState("");

  const loadPeople = useCallback(async (accessToken: string, userId: string) => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<PeopleData>(
        `/schools/${encodeURIComponent(schoolSlug)}/people`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        },
      );
      setPeople(data);
      setCachedView(cacheKey, userId, data);
    } catch (loadError) {
      setPeople(null);
      setError(loadError instanceof Error ? loadError.message : "Could not load school people.");
      clearCachedView(cacheKey, userId);
    } finally {
      setLoading(false);
    }
  }, [cacheKey, schoolSlug]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setAuthLoading(false);
      if (data.session) {
        const cached = getCachedView<PeopleData>(cacheKey, data.session.user.id) ?? null;
        setPeople(cached);
        if (isCachedViewFresh(cacheKey, data.session.user.id)) setLoading(false);
        else void loadPeople(data.session.access_token, data.session.user.id);
      } else {
        setPeople(null);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "INITIAL_SESSION") return;
      if (!setSession(nextSession)) return;
      setError("");
      if (nextSession) {
        const cached = getCachedView<PeopleData>(cacheKey, nextSession.user.id) ?? null;
        setPeople(cached);
        if (isCachedViewFresh(cacheKey, nextSession.user.id)) setLoading(false);
        else void loadPeople(nextSession.access_token, nextSession.user.id);
      } else {
        clearCachedView(cacheKey);
        setPeople(null);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [cacheKey, loadPeople, supabase, setSession]);

  async function mutate(
    path: string,
    payload: Record<string, unknown>,
    label: string,
    form?: HTMLFormElement,
  ) {
    if (!session) return;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ status?: string; requiresSignIn?: boolean }>(
        `/schools/${encodeURIComponent(schoolSlug)}/people/${path}`,
        {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(payload),
        },
      );
      form?.reset();
      setNotice(path === "guardians"
        ? result.requiresSignIn
          ? "This guardian already has an account. They can sign in and accept the school link."
          : result.status === "ACTIVE"
            ? "Guardian linked to this child using their existing school account."
            : "Guardian invitation sent."
        : label);
      await loadPeople(session.access_token, session.user.id);
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : `Could not ${label.toLowerCase()}.`);
    } finally {
      setBusy("");
    }
  }

  function inviteTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email") ?? "");
    if (!session) return;
    setBusy("Teacher invitation");
    setError("");
    setNotice("");
    void apiRequest<{ requiresSignIn?: boolean }>(
      `/schools/${encodeURIComponent(schoolSlug)}/people/teachers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ email }),
      },
    ).then(async (result) => {
      form.reset();
      setNotice(result.requiresSignIn
        ? "Teacher access is ready. They should sign in with their existing account to accept it."
        : "Teacher invitation sent.");
      await loadPeople(session.access_token, session.user.id);
    }).catch((inviteError: unknown) => {
      setError(inviteError instanceof Error ? inviteError.message : "Could not invite this teacher.");
    }).finally(() => setBusy(""));
  }

  function inviteGuardian(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const permissions = Object.fromEntries(
      ["academic", "attendance", "finance", "communication", "consent", "emergencyContact", "pickup"]
        .map((key) => [key, data.get(key) === "on"]),
    );
    void mutate("guardians", {
      email: String(data.get("email") ?? ""),
      studentId: String(data.get("studentId") ?? ""),
      relationship: String(data.get("relationship") ?? ""),
      permissions,
    }, "Guardian invitation sent", form);
  }

  function createStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void mutate("students", {
      firstName: String(data.get("firstName") ?? ""),
      lastName: String(data.get("lastName") ?? ""),
      studentNumber: String(data.get("studentNumber") ?? ""),
      classArmId: String(data.get("classArmId") ?? ""),
    }, "Student enrolled", form);
  }

  function transferStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const studentId = String(data.get("studentId") ?? "");
    void mutate(`students/${studentId}/transfer`, {
      classArmId: String(data.get("classArmId") ?? ""),
      reason: String(data.get("reason") ?? ""),
    }, "Student transferred", form);
  }

  function assignTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void mutate("teacher-assignments", {
      teacherMembershipId: String(data.get("teacherMembershipId") ?? ""),
      subjectOfferingId: String(data.get("subjectOfferingId") ?? ""),
    }, "Teacher assigned", form);
  }

  async function importCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size) { setError("Choose a CSV file to import."); return; }
    setBusy("People imported");
    setError("");
    setNotice("");
    try {
      const records = parseCsv(await file.text());
      if (records.length > 50) throw new Error("Import up to 50 records at a time.");
      const rows = importType === "students"
        ? records.map((record) => ({
            firstName: record.firstname ?? record["first name"] ?? "",
            lastName: record.lastname ?? record["last name"] ?? "",
            studentNumber: record.studentnumber ?? record["student number"] ?? "",
            classArmId: String(data.get("classArmId") ?? ""),
          }))
        : records.map((record) => ({ email: record.email ?? "" }));
      const result = await apiRequest<{ imported: number; invitations?: { status: string; email: string; error?: string; requiresSignIn?: boolean }[] }>(
        `/schools/${encodeURIComponent(schoolSlug)}/people/import`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ type: importType, rows }),
        },
      );
      const failedInvites = result.invitations?.filter((invite) => invite.status === "INVITE_FAILED") ?? [];
      const existingAccounts = result.invitations?.filter((invite) => invite.requiresSignIn).length ?? 0;
      const signInNote = existingAccounts
        ? ` ${existingAccounts} existing account${existingAccounts === 1 ? "" : "s"} must sign in to accept access.`
        : "";
      setNotice(failedInvites.length
        ? `Imported ${result.imported} teachers. ${failedInvites.length} invitations need retry.${signInNote}`
        : `Imported ${result.imported} ${importType}.${signInNote}`);
      if (failedInvites.length) setError(failedInvites.map((invite) => `${invite.email}: ${invite.error ?? "Invitation failed"}`).join(" "));
      form.reset();
      await loadPeople(session.access_token, session.user.id);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "Could not import this CSV.");
    } finally {
      setBusy("");
    }
  }

  async function removeAssignment(assignmentId: string) {
    if (!session || !window.confirm("Remove this teacher assignment?")) return;
    setBusy(assignmentId);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/schools/${encodeURIComponent(schoolSlug)}/people/teacher-assignments/${assignmentId}/remove`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({}),
        },
      );
      setNotice("Teacher assignment removed");
      await loadPeople(session.access_token, session.user.id);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove teacher assignment.");
    } finally {
      setBusy("");
    }

  }

  async function issueStudentCredentials(studentId: string) {
    if (!session) return;
    setBusy(studentId);
    setError("");
    setNotice("");
    setIssuedCredentials(null);
    try {
      const credentials = await apiRequest<StudentCredentials>(
        `/schools/${encodeURIComponent(schoolSlug)}/people/students/${encodeURIComponent(studentId)}/credentials`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({}),
        },
      );
      setIssuedCredentials(credentials);
      setNotice(`Sign-in credentials issued for ${credentials.student.firstName} ${credentials.student.lastName}.`);
      await loadPeople(session.access_token, session.user.id);
    } catch (issueError) {
      setError(issueError instanceof Error ? issueError.message : "Could not issue student sign-in.");
    } finally {
      setBusy("");
    }
  }

  async function retryInvitation(membershipId: string) {
    if (!session) return;
    setBusy(membershipId);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/schools/${encodeURIComponent(schoolSlug)}/people/teachers/${membershipId}/invite`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({}),
        },
      );
      setNotice("Teacher invitation sent");
      await loadPeople(session.access_token, session.user.id);
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : "Could not resend teacher invitation.");
    } finally {
      setBusy("");
    }
  }

  async function endTeacherAccess(membershipId: string) {
    if (!window.confirm("End this teacher's access to the school? Any cross-school grants from this home school will also be revoked.")) return;
    if (!session) return;
    setBusy(membershipId);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/schools/${encodeURIComponent(schoolSlug)}/people/teachers/${membershipId}/end-access`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({}),
        },
      );
      setNotice("Teacher access ended; any cross-school grants were revoked.");
      await loadPeople(session.access_token, session.user.id);
    } catch (endError) {
      setError(endError instanceof Error ? endError.message : "Could not end teacher access.");
    } finally {
      setBusy("");
    }
  }

  if (!supabase) {
    return <PeopleMessage title="Sign-in is not configured" message="Set the public Supabase URL and publishable key for this app before managing school people." />;
  }
  if (authLoading || loading && !people) {
    return <LoadingScreen title="Loading people and classes" message="Checking your administrator access…" compact />;
  }
  if (!session) {
    return (
      <PeopleMessage title="Sign in to continue" message="People and class rosters are only available to an active administrator of this school.">
        <Link className="setup-button" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/school-admin`}>Go to administrator sign-in</Link>
      </PeopleMessage>
    );
  }
  if (!people) {
    return (
      <PeopleMessage title="Could not open people and classes" message={error || "Your account may not have administrator access to this school."}>
        <button className="setup-button" onClick={() => void loadPeople(session.access_token, session.user.id)} type="button">Try again</button>
        <button className="setup-link-button" onClick={() => void supabase.auth.signOut()} type="button">Sign out</button>
      </PeopleMessage>
    );
  }

  const activeTeachers = people.teachers.filter((teacher) => teacher.status === "ACTIVE");
  const enrolledCount = people.students.length;
  const selectedTransferStudent = people.students.find((student) => student.id === transferStudentId);
  const currentTransferPlacement = selectedTransferStudent?.enrollments.find((enrollment) => enrollment.status === "ACTIVE");
  const transferClassArms = people.classArms.filter((arm) =>
    arm.academicYear.id === currentTransferPlacement?.academicYear.id &&
    arm.id !== currentTransferPlacement?.classArm.id,
  );

  return (
    <main className="school-setup-page school-people-page">
      <header className="school-setup-header">
        <div>
          <Link className="setup-back-link" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/school-admin/dashboard`}>← Administrator dashboard</Link>
          <p className="setup-eyebrow">SCHOOL ADMINISTRATOR · PEOPLE</p>
          <h1>People & class rosters</h1>
          <p className="setup-intro">Invite teachers, enrol students into the shared class structure, and connect teachers to subject offerings.</p>
        </div>
        <div className="setup-header-actions">
          <ThemeToggle />
          <div className="setup-progress"><strong>{people.students.length + people.teachers.length}</strong><span>people records</span></div>
        </div>
      </header>

      {error ? <div className="setup-notice setup-notice-error" role="alert">{error}</div> : null}
      {notice ? <div className="setup-notice setup-notice-success" role="status">{notice}</div> : null}
      {issuedCredentials ? (
        <section className="student-credentials-notice" aria-label="One-time student sign-in credentials">
          <div>
            <span className="setup-eyebrow">SHARE THESE ONCE</span>
            <h2>{issuedCredentials.student.firstName} {issuedCredentials.student.lastName}</h2>
            <p>Give the student these sign-in details directly. The temporary password is shown only in this session.</p>
          </div>
          <dl>
            <div><dt>Student ID</dt><dd>{issuedCredentials.loginId}</dd></div>
            <div><dt>Temporary password</dt><dd>{issuedCredentials.temporaryPassword}</dd></div>
          </dl>
          <button
            className="people-inline-button student-credentials-hide"
            onClick={() => setIssuedCredentials(null)}
            type="button"
          >
            Hide credentials
          </button>
        </section>
      ) : null}

      <div className="school-people-summary" aria-label="People overview">
        <article><span>Students enrolled</span><strong>{enrolledCount.toLocaleString()}</strong></article>
        <article><span>Teachers</span><strong>{people.teachers.length.toLocaleString()}</strong></article>
        <article><span>Class groups</span><strong>{people.classArms.length.toLocaleString()}</strong></article>
        <article><span>Teacher assignments</span><strong>{people.teacherAssignments.length.toLocaleString()}</strong></article>
      </div>

      <div className="setup-grid school-people-forms">
        {session ? <PeopleLifecycle panels={{
          movement: <> {session ? <ExternalTransfers slug={schoolSlug} token={session.access_token}
            students={people.students} classes={people.classArms} onChanged={() => void loadPeople(session.access_token, session.user.id)} /> : null}
        {session ? <OutgoingTransfers slug={schoolSlug} schoolId={people.school.id} token={session.access_token} students={people.students} teachers={people.teachers} /> : null}
        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>05</span><div><h2>Transfer a student</h2><p>Move a student to another class or campus in the same academic year.</p></div></div>}
          label="transfer a student"
        >
          <form onSubmit={transferStudent}>
            <label>Student<DropdownSelect
              name="studentId"
              onValueChange={setTransferStudentId}
              required
              value={transferStudentId}
            >
              <option value="" disabled>Select a student</option>
              {people.students.filter((student) => student.enrollments.some((enrollment) => enrollment.status === "ACTIVE")).map((student) => {
                const placement = student.enrollments.find((enrollment) => enrollment.status === "ACTIVE");
                return <option key={student.id} value={student.id}>
                  {student.firstName} {student.lastName} · {placement?.academicYear.name} · {placement?.classArm.grade.name} {placement?.classArm.name}
                </option>;
              })}
            </DropdownSelect></label>
            <label>Destination class group<DropdownSelect name="classArmId" required defaultValue="" disabled={!transferClassArms.length} emptyMessage="Add a class arm for the student’s academic year in School setup first.">
              <option value="" disabled>Select a destination class</option>
              {transferClassArms.map((arm) => <option key={arm.id} value={arm.id}>{arm.grade.name} {arm.name} · {arm.academicYear.name} · {arm.campus.name}</option>)}
            </DropdownSelect></label>
            <label>Transfer reason<textarea name="reason" maxLength={500} minLength={3} required rows={3} /></label>
            <p className="people-form-note">The previous placement remains in the student’s history; only one class placement is active per academic year.</p>
            <button className="setup-button" disabled={!transferClassArms.length || busy === "Student transferred"} type="submit">{busy === "Student transferred" ? "Transferring…" : "Record transfer"}</button>
          </form>
        </CollapsibleSection>
        {session ? <IncomingTransfers
          classes={people.classArms}
          slug={schoolSlug}
          token={session.access_token}
          onChanged={() => void loadPeople(session.access_token, session.user.id)}
        /> : null}
</>,
          teaching: <> {session ? <PlacementRenewals slug={schoolSlug} token={session.access_token} /> : null}
        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>06</span><div><h2>Assign a teacher</h2><p>Connect an active teacher to a class subject and term.</p></div></div>}
          label="assign a teacher"
        >
          <form onSubmit={assignTeacher}>
            <label>Teacher<DropdownSelect name="teacherMembershipId" required defaultValue=""><option value="" disabled>Select an active teacher</option>{activeTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.email}</option>)}</DropdownSelect></label>
            <label>Subject offering<DropdownSelect name="subjectOfferingId" required defaultValue="" emptyMessage="Offer a subject to a class and term in School setup first."><option value="" disabled>Select a class subject</option>{people.subjectOfferings.map((offering) => <option key={offering.id} value={offering.id}>{offering.classArm.grade.name} {offering.classArm.name} · {offering.subject.name} · {offering.term.academicYear.name} {offering.term.name}</option>)}</DropdownSelect></label>
            <button className="setup-button" disabled={busy === "Teacher assigned" || !activeTeachers.length || !people.subjectOfferings.length} type="submit">{busy === "Teacher assigned" ? "Assigning…" : "Assign teacher"}</button>
          </form>
        </CollapsibleSection>        {session ? <IncomingTeacherPlacements slug={schoolSlug} token={session.access_token} /> : null}
</>,
          discipline: <>         {session ? <StudentDisciplinePanel slug={schoolSlug} token={session.access_token} students={people.students}
          onChanged={() => void loadPeople(session.access_token, session.user.id)} /> : null}
</>,
          communications: <>         {session ? <FamilyAppealsPanel slug={schoolSlug} token={session.access_token} /> : null}
</>,
          history: <PeopleLifecycleHistory slug={schoolSlug} token={session.access_token}
            classHistory={people.students.flatMap((student) => student.enrollments.filter((enrollment) => enrollment.status === "ENDED" && enrollment.transferReason && enrollment.endsAt).map((enrollment) => ({
              id: enrollment.id, name: `${student.firstName} ${student.lastName}`, className: `${enrollment.classArm.grade.name} ${enrollment.classArm.name}`, date: enrollment.endsAt!,
            })))} />,
        }} /> : null}
        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>01</span><div><h2>Import people from CSV</h2><p>Upload up to 50 student or teacher records at a time.</p></div></div>}
          label="import people from CSV"
        >
          <form onSubmit={importCsv}>
            <label>Record type<DropdownSelect value={importType} onValueChange={(value) => setImportType(value as "students" | "teachers")}><option value="students">Students</option><option value="teachers">Teachers</option></DropdownSelect></label>
            {importType === "students" ? <label>Class group<DropdownSelect name="classArmId" required defaultValue="" emptyMessage="Create a class arm in School setup first."><option value="" disabled>Select a class group</option>{people.classArms.map((arm) => <option key={arm.id} value={arm.id}>{arm.grade.name} {arm.name} · {arm.academicYear.name}</option>)}</DropdownSelect></label> : null}
            <label>CSV file<input accept=".csv,text/csv" name="file" required type="file" /></label>
            <p className="people-form-note">Student columns: firstName, lastName, studentNumber (optional). Teacher column: email. Student rows are imported atomically; teacher invitation delivery is reported per row.</p>
            <button className="setup-button" disabled={busy === "People imported" || (importType === "students" && !people.classArms.length)} type="submit">{busy === "People imported" ? "Importing…" : "Import CSV"}</button>
          </form>
        </CollapsibleSection>
        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>02</span><div><h2>Invite a teacher</h2><p>Send a secure sign-in invitation to a teacher.</p></div></div>}
          label="invite a teacher"
        >
          <form onSubmit={inviteTeacher}>
            <label>Teacher email<input name="email" type="email" maxLength={254} placeholder="teacher@school.org" required /></label>
            <p className="people-form-note">The teacher’s account is activated when they accept and verify their invited email address.</p>
            <button className="setup-button" disabled={busy === "Teacher invitation sent"} type="submit">{busy === "Teacher invitation sent" ? "Sending…" : "Send invitation"}</button>
          </form>
        </CollapsibleSection>

        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>03</span><div><h2>Invite a parent or guardian</h2><p>Link one child and choose what this guardian can view.</p></div></div>}
          label="invite a parent or guardian"
        >
          <form onSubmit={inviteGuardian}>
            <label>Guardian email<input name="email" type="email" maxLength={254} placeholder="parent@example.com" required /></label>
            <label>Student<DropdownSelect name="studentId" required defaultValue=""><option value="" disabled>Select a student</option>{people.students.map((student) => <option key={student.id} value={student.id}>{student.firstName} {student.lastName}</option>)}</DropdownSelect></label>
            <label>Relationship<input name="relationship" maxLength={40} placeholder="Parent, guardian, caregiver…" required /></label>
            <fieldset className="guardian-permission-options">
              <legend>Allow access to</legend>
              <label><input name="academic" type="checkbox" defaultChecked /> Academic information</label>
              <label><input name="attendance" type="checkbox" /> Attendance</label>
              <label><input name="finance" type="checkbox" /> Finance</label>
              <label><input name="communication" type="checkbox" defaultChecked /> School communication</label>
              <label><input name="consent" type="checkbox" /> Consent requests</label>
              <label><input name="emergencyContact" type="checkbox" /> Emergency contact</label>
              <label><input name="pickup" type="checkbox" /> Pickup permissions</label>
            </fieldset>
            <p className="people-form-note">Existing guardians can be linked to another child without creating a duplicate account. Each child link keeps separate permissions and can be revoked independently.</p>
            <button className="setup-button" disabled={!people.students.length || busy === "Guardian invitation sent"} type="submit">{busy === "Guardian invitation sent" ? "Sending…" : "Send guardian invitation"}</button>
          </form>
        </CollapsibleSection>

        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>04</span><div><h2>Enrol a student</h2><p>Add a student to a class group in its academic year.</p></div></div>}
          label="enrol a student"
        >
          <form onSubmit={createStudent}>
            <div className="setup-field-row"><label>First name<input name="firstName" maxLength={80} required /></label><label>Last name<input name="lastName" maxLength={80} required /></label></div>
            <label>Student number <small>Optional</small><input name="studentNumber" maxLength={40} /></label>
            <label>Class group<DropdownSelect name="classArmId" required defaultValue=""><option value="" disabled>Select a class group</option>{people.classArms.map((arm) => <option key={arm.id} value={arm.id}>{arm.grade.name} {arm.name} · {arm.academicYear.name}</option>)}</DropdownSelect></label>
            <p className="people-form-note">After enrolment, issue a school Student ID and temporary password from the class roster. Students set a new password at first sign-in.</p>
            <button className="setup-button" disabled={busy === "Student enrolled" || !people.classArms.length} type="submit">{busy === "Student enrolled" ? "Enrolling…" : "Add to class roster"}</button>
          </form>
        </CollapsibleSection>


      </div>

      <div className="setup-grid school-people-lists">
        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>04</span><div><h2>Teachers</h2><p>Invitation status and teaching assignments.</p></div></div>}
          label="teachers"
        >
          {people.teachers.length ? (
            <ul className="people-record-list">{people.teachers.map((teacher) => (
              <li key={teacher.id}>
                <div className="people-record-copy"><strong>{teacher.email}</strong><span className={`people-status people-status-${teacher.status.toLowerCase()}`}>{teacherStatus(teacher.status)}</span></div>
                {teacher.status === "INVITE_FAILED" ? <button className="people-inline-button" disabled={busy === teacher.id} onClick={() => void retryInvitation(teacher.id)} type="button">{busy === teacher.id ? "Sending…" : "Resend invite"}</button> : null}
                {teacher.invitations[0] && ["SENT", "PENDING", "FAILED"].includes(teacher.invitations[0].status) ? <button className="people-inline-button people-remove-button" disabled={busy === teacher.invitations[0].id} onClick={() => void mutate(`invitations/${teacher.invitations[0].id}/revoke`, {}, "Invitation revoked")} type="button">Revoke invite</button> : null}
                {teacher.status !== "SUSPENDED" && teacher.status !== "INVITE_SENDING" ? <button className="people-inline-button people-remove-button" disabled={busy === teacher.id} onClick={() => void endTeacherAccess(teacher.id)} type="button">End school access</button> : null}
              </li>
            ))}</ul>
          ) : <p className="people-empty-state">No teachers have been invited yet.</p>}
        </CollapsibleSection>

        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>05</span><div><h2>Parents and guardians</h2><p>Child links and invitation state for this school.</p></div></div>}
          label="parents and guardians"
        >
          {people.guardians.length ? <ul className="people-record-list">{people.guardians.map((guardian) => {
            const latestInvitation = guardian.invitations[0];
            return <li key={guardian.id}>
              <div className="people-record-copy"><strong>{guardian.email}</strong><span className={`people-status people-status-${guardian.status.toLowerCase()}`}>{teacherStatus(guardian.status)}</span>
                {guardian.guardianRelationships.map((link) => (
                  <span className="people-guardian-link" key={link.id}>
                    <small>{link.student.firstName} {link.student.lastName} · {link.relationship} · {teacherStatus(link.status)}</small>
                    {["ACTIVE", "PENDING"].includes(link.status) ? <button
                      className="people-inline-button people-remove-button"
                      disabled={busy === link.id}
                      onClick={() => void mutate(`guardian-relationships/${link.id}/revoke`, {}, "Guardian access revoked")}
                      type="button"
                    >{busy === link.id ? "Revoking…" : "Revoke child access"}</button> : null}
                  </span>
                ))}
              </div>
              {guardian.status === "INVITE_FAILED" ? <button className="people-inline-button" disabled={busy === guardian.id} onClick={() => void mutate(`guardians/${guardian.id}/invite`, {}, "Guardian invitation sent")} type="button">{busy === guardian.id ? "Sending…" : "Resend invite"}</button> : null}
              {latestInvitation && ["SENT", "PENDING", "FAILED"].includes(latestInvitation.status) ? <button className="people-inline-button people-remove-button" disabled={busy === latestInvitation.id} onClick={() => void mutate(`invitations/${latestInvitation.id}/revoke`, {}, "Invitation revoked")} type="button">Revoke invite</button> : null}
            </li>;
          })}</ul> : <p className="people-empty-state">No parent or guardian invitations yet.</p>}
        </CollapsibleSection>

        <CollapsibleSection
          className="setup-card"
          heading={<div className="setup-card-heading"><span>05</span><div><h2>Teacher assignments</h2><p>Teachers linked to class subject offerings.</p></div></div>}
          label="teacher assignments"
        >
          {people.teacherAssignments.length ? (
            <ul className="people-record-list">{people.teacherAssignments.map((assignment) => (
              <li key={assignment.id}>
                <div className="people-record-copy">
                  <strong>{assignment.teacher.email}</strong>
                  <small>{assignment.subjectOffering.classArm.grade.name} {assignment.subjectOffering.classArm.name} · {assignment.subjectOffering.subject.name}</small>
                  <small>{assignment.subjectOffering.term.academicYear.name} · {assignment.subjectOffering.term.name}</small>
                </div>
                <button className="people-inline-button people-remove-button" disabled={busy === assignment.id} onClick={() => void removeAssignment(assignment.id)} type="button">{busy === assignment.id ? "Removing…" : "Remove"}</button>
              </li>
            ))}</ul>
          ) : <p className="people-empty-state">No teacher assignments yet. Assign an active teacher to a subject offering above.</p>}
        </CollapsibleSection>

        <CollapsibleSection
          className="setup-card school-rosters-card"
          heading={<div className="setup-card-heading"><span>07</span><div><h2>Class rosters</h2><p>Current students and historical class placements.</p></div></div>}
          label="class rosters"
        >
          {people.classArms.length ? (
            <div className="school-roster-list">{people.classArms.map((arm) => {
              const students = people.students.filter((student) =>
                student.enrollments.some((enrollment) =>
                  enrollment.status === "ACTIVE" &&
                  enrollment.classArm.id === arm.id &&
                  enrollment.academicYear.id === arm.academicYear.id,
                ),
              );
              const historicalPlacements = people.students.flatMap((student) =>
                student.enrollments
                  .filter((enrollment) =>
                    enrollment.status === "ENDED" &&
                    enrollment.classArm.id === arm.id &&
                    enrollment.academicYear.id === arm.academicYear.id,
                  )
                  .map((enrollment) => ({ student, enrollment })),
              );
              return (
                <CollapsibleSection
                  className="school-roster"
                  heading={
                    <div className="school-roster-heading">
                      <div><strong>{arm.grade.name} · {arm.name}</strong><small>{arm.academicYear.name} · {arm.campus.name}</small></div>
                      <span>{students.length} students</span>
                    </div>
                  }
                  key={arm.id}
                  label={`${arm.grade.name} ${arm.name} roster`}
                >
                  {students.length ? <ul>{students.map((student) => (
                    <li key={student.id}>
                      <div className="school-roster-student">
                        <span>{student.firstName} {student.lastName}</span>
                        <small>{student.studentNumber || "No school student number"}</small>
                        {student.loginId ? <small>Student ID: {student.loginId}</small> : null}
                      </div>
                      <button
                        className="people-inline-button"
                        disabled={
                          busy === student.id ||
                          people.school.status !== "ACTIVE" ||
                          student.loginMembership?.status === "INVITE_SENDING"
                        }
                        onClick={() => void issueStudentCredentials(student.id)}
                        type="button"
                      >
                        {busy === student.id
                          ? "Issuing…"
                          : people.school.status !== "ACTIVE"
                            ? "Available when active"
                            : student.loginMembership?.status === "ACTIVE"
                            ? "Reset password"
                            : student.loginMembership?.status === "INVITE_FAILED"
                              ? "Retry login"
                              : "Issue login"}
                      </button>
                    </li>
                  ))}</ul> : <p>No students enrolled in this class group yet.</p>}
                  {historicalPlacements.length ? <details className="school-roster-history">
                    <summary>{historicalPlacements.length} historical placement{historicalPlacements.length === 1 ? "" : "s"}</summary>
                    <ul>{historicalPlacements.map(({ student, enrollment }) => (
                      <li key={enrollment.id}>
                        <div className="school-roster-student">
                          <span>{student.firstName} {student.lastName}</span>
                          <small>Ended {enrollment.endsAt ? new Date(enrollment.endsAt).toLocaleDateString() : "date unavailable"}</small>
                          {enrollment.transferReason ? <small>{enrollment.transferReason}</small> : null}
                        </div>
                        <span className="people-status people-status-ended">Historical</span>
                      </li>
                    ))}</ul>
                  </details> : null}
                </CollapsibleSection>
              );
            })}</div>
          ) : <p className="people-empty-state">Set up class groups before enrolling students.</p>}
        </CollapsibleSection>
      </div>

      <footer className="school-setup-footer">
        <Link className="setup-link-button" href={`/s/${encodeURIComponent(schoolSlug)}/workspace/school-admin/setup`}>Manage school structure</Link>
        <button className="setup-link-button" onClick={() => void supabase.auth.signOut()} type="button">Sign out</button>
      </footer>
    </main>
  );
}
