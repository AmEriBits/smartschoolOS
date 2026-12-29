"use client";

import { smartSchoolsHomeUrl } from "../lib/smartschools-home";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { LoadingScreen } from "@smartschools/ui/loading-screen";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { PasswordInput } from "@smartschools/ui/password-input";
import { apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { SchoolLifecycleDialog } from "./school-lifecycle-dialog";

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
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  status?: string;
  supersededBy?: { id: string; status: string } | null;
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

type Organisation = { id: string; name: string; slug: string };

type PlatformOperator = {
  id: string;
  email: string;
  role: "SUPER_ADMIN" | "OPERATOR";
  status: "INVITED" | "ACTIVE" | "REVOKED";
  invitedAt: string | null;
  acceptedAt: string | null;
};

type CurrentPlatformOperator = Pick<PlatformOperator, "id" | "email" | "role" | "status">;

type SchoolStatusFilter = "ALL" | School["status"];

type SchoolActionFeedback = {
  schoolId: string;
  tone: "success" | "error";
  message: string;
};

type SchoolDetail = Omit<School, "memberships"> & {
  lifecycleHistory: {
    action: string;
    actorEmail: string | null;
    createdAt: string;
    details: { reason?: string } | null;
  }[];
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
  identityHistory: {
    actorEmail: string | null;
    createdAt: string;
    details: {
      oldName?: string;
      newName?: string;
      oldOrganisation?: { name: string };
      newOrganisation?: { name: string };
      reason?: string;
      revokedGrantCount?: number;
    } | null;
  }[];
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" }).format(new Date(value));
}

function getOnboardingGuidance(school: Pick<School, "status" | "memberships">) {
  if (school.status !== "ONBOARDING") return "";
  const administratorStatus = school.memberships[0]?.status;
  if (administratorStatus === "INVITED") return "Invite sent · waiting for administrator to accept";
  if (administratorStatus === "INVITE_PENDING") return "Invite queued · waiting for administrator";
  if (administratorStatus === "INVITE_FAILED") {
    return "Provisioned · administrator invite needs to be resent";
  }
  if (administratorStatus === "ACTIVE") {
    return "Administrator accepted · setup in progress";
  }
  return "Provisioned · administrator not assigned";
}

export default function PlatformConsolePage() {
  const [supabase] = useState(getSupabaseBrowserClient);
  const [session, setSession] = useState<Session | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [rejectedApplications, setRejectedApplications] = useState<Application[]>([]);
  const [showRejectedApplications, setShowRejectedApplications] = useState(false);
  const [showSupersededApplications, setShowSupersededApplications] = useState(false);
  const [applicationDetail, setApplicationDetail] = useState<Application | null>(null);
  const [applicationToReject, setApplicationToReject] = useState<Application | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectionError, setRejectionError] = useState("");
  const [schools, setSchools] = useState<School[]>([]);
  const [visibilityChoices, setVisibilityChoices] = useState<Record<string, boolean>>({});
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [operator, setOperator] = useState<CurrentPlatformOperator | null>(null);
  const [operators, setOperators] = useState<PlatformOperator[]>([]);
  const [operatorRoleDrafts, setOperatorRoleDrafts] = useState<Record<string, PlatformOperator["role"]>>({});
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<PlatformOperator["role"]>("OPERATOR");
  const [schoolSearch, setSchoolSearch] = useState("");
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<SchoolStatusFilter>("ALL");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authScreen, setAuthScreen] = useState<"sign-in" | "forgot-password" | "set-password">("sign-in");
  const [newPassword, setNewPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [operatorInviteSetup, setOperatorInviteSetup] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [schoolActionFeedback, setSchoolActionFeedback] = useState<SchoolActionFeedback | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<{ school: School; action: "suspend" | "reactivate" } | null>(null);
  const [lifecycleError, setLifecycleError] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [schoolDetail, setSchoolDetail] = useState<SchoolDetail | null>(null);
  const [schoolDetailLoading, setSchoolDetailLoading] = useState(false);
  const [schoolName, setSchoolName] = useState("");
  const [schoolOrganisationId, setSchoolOrganisationId] = useState("");
  const [schoolChangeReason, setSchoolChangeReason] = useState("");
  const dashboardLoadedForUser = useRef<string | null>(null);

  useEffect(() => {
    if (!supabase) return;

    const callbackParams = new URLSearchParams(
      `${window.location.search.slice(1)}&${window.location.hash.replace(/^#/, "")}`,
    );
    const inviteCallback =
      callbackParams.get("type") === "invite" ||
      callbackParams.get("operator_invite") === "1";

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
      if (inviteCallback) {
        setAuthScreen("set-password");
        setOperatorInviteSetup(true);
      } else if (callbackParams.get("type") === "recovery") {
        setAuthScreen("set-password");
      }
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "TOKEN_REFRESHED") {
        setSession(nextSession);
        return;
      }
      setSession(nextSession);
      setAccountMenuOpen(false);
      setError("");
      setNotice("");
      setLoading(Boolean(nextSession));
      if (event === "PASSWORD_RECOVERY") {
        setAuthScreen("set-password");
        setOperatorInviteSetup(inviteCallback);
      } else if (event === "SIGNED_IN" && inviteCallback) {
        setAuthScreen("set-password");
        setOperatorInviteSetup(true);
      }
      if (!nextSession) {
        dashboardLoadedForUser.current = null;
        setApplications([]);
        setRejectedApplications([]);
        setShowRejectedApplications(false);
        setSchools([]);
        setOrganisations([]);
        setOperator(null);
        setOperators([]);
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
      setActiveSection(["overview", "schools", "onboarding", "operators"].includes(section) ? section : "overview");
    };
    syncSection();
    window.addEventListener("hashchange", syncSection);
    return () => window.removeEventListener("hashchange", syncSection);
  }, []);

  const fetchDashboard = useCallback(async (accessToken: string) => {
    const nextOperator = await apiRequest<CurrentPlatformOperator>("/platform/operators/me", accessToken, {
      cache: "no-store",
    });
    if (nextOperator.status !== "ACTIVE") {
      return {
        applications: [] as Application[],
        rejectedApplications: [] as Application[],
        schools: [] as School[],
        organisations: [] as Organisation[],
        operator: nextOperator,
        operators: [] as PlatformOperator[],
      };
    }

    const [nextApplications, nextRejected, nextSchools, nextOrganisations] = await Promise.all([
      apiRequest<Application[]>("/platform/school-applications", accessToken, {
        cache: "no-store",
      }),
      apiRequest<Application[]>("/platform/school-applications/rejected", accessToken, {
        cache: "no-store",
      }),
      apiRequest<School[]>("/platform/schools", accessToken, {
        cache: "no-store",
      }),
      apiRequest<Organisation[]>("/platform/organisations", accessToken, {
        cache: "no-store",
      }),
    ]);
    const nextOperators = nextOperator.role === "SUPER_ADMIN"
      ? await apiRequest<PlatformOperator[]>("/platform/operators", accessToken, { cache: "no-store" })
      : [];
    return {
      applications: nextApplications,
      rejectedApplications: nextRejected,
      schools: nextSchools,
      organisations: nextOrganisations,
      operator: nextOperator,
      operators: nextOperators,
    };
  }, []);

  useEffect(() => {
    if (!session || operatorInviteSetup) return;
    if (dashboardLoadedForUser.current === session.user.id) {
      setLoading(false);
      return;
    }

    let active = true;
    void fetchDashboard(session.access_token)
      .then(({ applications: nextApplications, rejectedApplications: nextRejected, schools: nextSchools, organisations: nextOrganisations, operator: nextOperator, operators: nextOperators }) => {
        if (!active) return;
        dashboardLoadedForUser.current = session.user.id;
        setApplications(nextApplications);
        setRejectedApplications(nextRejected);
        setSchools(nextSchools);
        setVisibilityChoices(Object.fromEntries(nextSchools.map((school) => [school.id, school.discoverable])));
        setOrganisations(nextOrganisations);
        setOperator(nextOperator);
        setOperators(nextOperators);
        setOperatorRoleDrafts(Object.fromEntries(nextOperators.map((entry) => [entry.id, entry.role])));
        if (nextOperator.status === "INVITED") {
          setNotice("This operator invitation still needs to be accepted. Open the account setup link sent to your email.");
        } else if (nextOperator.status === "REVOKED") {
          setNotice("Platform access for this account has been revoked.");
        }
        setError("");
      })
      .catch((requestError: unknown) => {
        if (active) {
          dashboardLoadedForUser.current = null;
          setError(requestError instanceof Error ? requestError.message : "Could not load platform records.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchDashboard, operatorInviteSetup, session]);

  const loadDashboard = useCallback(async (accessToken: string) => {
    setLoading(true);
    setError("");
    try {
      const { applications: nextApplications, rejectedApplications: nextRejected, schools: nextSchools, organisations: nextOrganisations, operator: nextOperator, operators: nextOperators } =
        await fetchDashboard(accessToken);
      setApplications(nextApplications);
      setRejectedApplications(nextRejected);
      setSchools(nextSchools);
      setVisibilityChoices(Object.fromEntries(nextSchools.map((school) => [school.id, school.discoverable])));
      setOrganisations(nextOrganisations);
      setOperator(nextOperator);
      setOperators(nextOperators);
      setOperatorRoleDrafts(Object.fromEntries(nextOperators.map((entry) => [entry.id, entry.role])));
      if (nextOperator.status === "INVITED") {
        setNotice("This operator invitation still needs to be accepted. Open the account setup link sent to your email.");
      } else if (nextOperator.status === "REVOKED") {
        setNotice("Platform access for this account has been revoked.");
      }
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

  async function handlePasswordRecoveryRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    setBusyId("password-recovery");
    setError("");
    setNotice("");
    try {
      const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/`,
      });
      if (recoveryError) throw recoveryError;
      setNotice("If an account exists for this address, a password recovery link was sent.");
    } catch (recoveryError) {
      setError(recoveryError instanceof Error ? recoveryError.message : "Could not request a password recovery link.");
    } finally {
      setBusyId("");
    }
  }

  async function handlePasswordUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (newPassword !== passwordConfirmation) {
      setError("The passwords do not match.");
      return;
    }

    setBusyId("password-update");
    setError("");
    setNotice("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;

      if (operatorInviteSetup) {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) throw new Error("Your invitation session expired. Request a new operator invitation.");
        await apiRequest("/platform/operators/accept", sessionData.session.access_token, { method: "POST" });
      }

      setPassword("");
      setNewPassword("");
      setPasswordConfirmation("");
      setOperatorInviteSetup(false);
      setAuthScreen("sign-in");
      setNotice("Your password has been updated.");
      window.history.replaceState({}, "", window.location.pathname);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update your password.");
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

  async function inviteOperator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusyId("invite-operator");
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<PlatformOperator>(
        "/platform/operators/invitations",
        session.access_token,
        {
          method: "POST",
          body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
        },
      );
      setInviteEmail("");
      setNotice(`An account setup link was sent to ${result.email}.`);
      await loadDashboard(session.access_token);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not invite this platform operator.");
    } finally {
      setBusyId("");
    }
  }

  async function updateOperatorRole(event: FormEvent<HTMLFormElement>, entry: PlatformOperator) {
    event.preventDefault();
    if (!session) return;
    const role = operatorRoleDrafts[entry.id] ?? entry.role;
    setBusyId(`operator-role-${entry.id}`);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/platform/operators/${entry.id}/role`,
        session.access_token,
        { method: "PATCH", body: JSON.stringify({ role }) },
      );
      setNotice(`${entry.email} now has the ${role === "SUPER_ADMIN" ? "Super-admin" : "Operator"} role.`);
      await loadDashboard(session.access_token);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not change this operator's role.");
    } finally {
      setBusyId("");
    }
  }

  async function revokeOperator(entry: PlatformOperator) {
    if (!session || !window.confirm(`Revoke platform access for ${entry.email}?`)) return;
    setBusyId(`operator-revoke-${entry.id}`);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/platform/operators/${entry.id}/revoke`,
        session.access_token,
        { method: "POST" },
      );
      setNotice(`Platform access for ${entry.email} was revoked.`);
      await loadDashboard(session.access_token);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not revoke this operator.");
    } finally {
      setBusyId("");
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

  async function approveApplication(application: Application) {
    if (!session) return;

    setBusyId(application.id);
    setError("");
    setNotice("");
    let actionError = "";
    try {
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
    } catch (requestError) {
      actionError = requestError instanceof Error ? requestError.message : "Could not review this application.";
    } finally {
      await loadDashboard(session.access_token);
      if (!actionError) setApplicationDetail(null);
      if (actionError) setError(actionError);
      setBusyId("");
    }
  }

  function requestApplicationRejection(application: Application) {
    setApplicationToReject(application);
    setRejectionReason("");
    setRejectionError("");
    setError("");
  }

  async function rejectApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !applicationToReject) return;

    const reason = rejectionReason.trim();
    if (reason.length < 3) {
      setRejectionError("Enter a reason of at least 3 characters.");
      return;
    }

    setBusyId(applicationToReject.id);
    setRejectionError("");
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/platform/school-applications/${applicationToReject.id}/reject`,
        session.access_token,
        { method: "POST", body: JSON.stringify({ reason }) },
      );
      setNotice("The application was rejected and the reason was saved to its record.");
      setApplicationToReject(null);
      setRejectionReason("");
      setApplicationDetail(null);
      await loadDashboard(session.access_token);
    } catch (requestError) {
      setRejectionError(requestError instanceof Error ? requestError.message : "Could not reject this application.");
    } finally {
      setBusyId("");
    }
  }

  async function retryInvitation(school: School) {
    if (!session) return;
    setBusyId(school.id);
    setError("");
    setNotice("");
    setSchoolActionFeedback(null);
    let actionError = "";
    try {
      await apiRequest(
        `/platform/schools/${school.id}/invite-admin`,
        session.access_token,
        { method: "POST" },
      );
      const message = `Administrator access email sent for ${school.name}.`;
      setNotice(message);
      setSchoolActionFeedback({ schoolId: school.id, tone: "success", message });
    } catch (requestError) {
      actionError = requestError instanceof Error ? requestError.message : "Could not send the administrator invitation.";
      setSchoolActionFeedback({ schoolId: school.id, tone: "error", message: actionError });
    } finally {
      await loadDashboard(session.access_token);
      if (actionError) setError(actionError);
      setBusyId("");
    }
  }

  function getVisibilityChoice(school: Pick<School, "id" | "discoverable">) {
    return visibilityChoices[school.id] ?? school.discoverable;
  }

  async function openSchool(school: School) {
    if (!session) return;
    setSchoolDetailLoading(true);
    setError("");
    try {
      const detail = await apiRequest<SchoolDetail>(`/platform/schools/${school.id}`, session.access_token, { cache: "no-store" });
      setSchoolDetail(detail);
      setVisibilityChoices((current) =>
        current[detail.id] === undefined ? { ...current, [detail.id]: detail.discoverable } : current,
      );
      setSchoolName(detail.name);
      setSchoolOrganisationId(detail.organisation.id);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not open this school.");
    } finally {
      setSchoolDetailLoading(false);
    }
  }

  async function updateSchoolIdentity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !schoolDetail) return;
    setBusyId(schoolDetail.id);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ revokedGrantCount: number }>(
        `/platform/schools/${schoolDetail.id}/identity`,
        session.access_token,
        {
          method: "PUT",
          body: JSON.stringify({
            name: schoolName,
            organisationId: schoolOrganisationId,
            reason: schoolChangeReason,
          }),
        },
      );
      setSchoolChangeReason("");
      setNotice(
        result.revokedGrantCount
          ? `School identity updated. ${result.revokedGrantCount} cross-school access grant(s) were revoked.`
          : "School identity updated. The school ID and URL remain unchanged.",
      );
      await loadDashboard(session.access_token);
      const updatedDetail = await apiRequest<SchoolDetail>(
        `/platform/schools/${schoolDetail.id}`,
        session.access_token,
        { cache: "no-store" },
      );
      setSchoolDetail(updatedDetail);
      setSchoolName(updatedDetail.name);
      setSchoolOrganisationId(updatedDetail.organisation.id);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update this school.");
    } finally {
      setBusyId("");
    }
  }

  function requestLifecycleAction(school: School, action: "suspend" | "reactivate") {
    setLifecycleError("");
    setLifecycleAction({ school, action });
  }

  async function suspendOrReactivateSchool(school: School, action: "suspend" | "reactivate", reason: string) {
    if (!session) return;
    setBusyId(school.id);
    setError("");
    setNotice("");
    setSchoolActionFeedback(null);
    try {
      await apiRequest(`/platform/schools/${school.id}/${action}`, session.access_token, {
        method: "POST", body: JSON.stringify({ reason }),
      });
      setLifecycleAction(null);
      const message = `${school.name} was ${action === "suspend" ? "suspended" : "reactivated"}.`;
      setNotice(message);
      setSchoolActionFeedback({ schoolId: school.id, tone: "success", message });
      await loadDashboard(session.access_token);
      if (schoolDetail?.id === school.id) await openSchool(school);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : `Could not ${action} this school.`;
      setError(message);
      setLifecycleError(message);
      setSchoolActionFeedback({ schoolId: school.id, tone: "error", message });
    } finally {
      setBusyId("");
    }
  }

  async function activateSchool(school: School, discoverable: boolean) {
    if (!session) return;
    setBusyId(school.id);
    setError("");
    setNotice("");
    setSchoolActionFeedback(null);
    let actionError = "";
    try {
      await apiRequest(
        `/platform/schools/${school.id}/activate`,
        session.access_token,
        { method: "POST", body: JSON.stringify({ discoverable }) },
      );
      const message = discoverable
        ? `${school.name} is active and listed in the public directory.`
        : `${school.name} is active as a private school.`;
      setNotice(message);
      setSchoolActionFeedback({ schoolId: school.id, tone: "success", message });
    } catch (requestError) {
      actionError = requestError instanceof Error ? requestError.message : "Could not activate this school.";
      setSchoolActionFeedback({ schoolId: school.id, tone: "error", message: actionError });
    } finally {
      await loadDashboard(session.access_token);
      if (!actionError && schoolDetail?.id === school.id) await openSchool(school);
      if (actionError) setError(actionError);
      setBusyId("");
    }
  }

  const activeSchools = schools.filter((school) => school.status === "ACTIVE").length;
  const onboardingSchools = schools.filter((school) => school.status === "ONBOARDING").length;
  const suspendedSchools = schools.filter((school) => school.status === "SUSPENDED").length;
  const currentRejectedApplications = rejectedApplications.filter((entry) => !entry.supersededBy);
  const visibleRejectedApplications = showSupersededApplications ? rejectedApplications : currentRejectedApplications;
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
      {lifecycleAction ? (
        <SchoolLifecycleDialog
          key={`${lifecycleAction.school.id}-${lifecycleAction.action}`}
          action={lifecycleAction.action}
          busy={busyId === lifecycleAction.school.id}
          error={lifecycleError}
          onCancel={() => setLifecycleAction(null)}
          onConfirm={(reason) => void suspendOrReactivateSchool(lifecycleAction.school, lifecycleAction.action, reason)}
          schoolName={lifecycleAction.school.name}
        />
      ) : null}
      <aside className={`console-sidebar ${session ? "" : "console-sidebar-signed-out"}`}>
        <Link className="console-brand" href={smartSchoolsHomeUrl} aria-label="SmartSchools home">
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
              {operator?.status === "ACTIVE" && operator.role === "SUPER_ADMIN" ? (
                <>
                  <a className={activeSection === "operators" ? "console-nav-active" : ""} href="#operators" onClick={() => setActiveSection("operators")}><span>♙</span> Operators <b>{operators.length}</b></a>
                  <Link href="/billing"><span>＄</span> Platform billing</Link>
                </>
              ) : null}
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
                <small>{operator?.role === "SUPER_ADMIN" ? "Super-admin" : "Platform operator"}</small>
              </span>
            </div>
          ) : (
            <Link className="console-back-link" href="http://localhost:3003">← Back to SmartSchools</Link>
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
                      <strong>{operator?.role === "SUPER_ADMIN" ? "Super-admin" : "Platform operator"}</strong>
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
          ) : authScreen === "set-password" ? (
            <div className="console-auth-layout">
              <section className="console-auth-intro">
                <span className="console-eyebrow">SECURE YOUR ACCOUNT</span>
                <h2>{operatorInviteSetup ? "Activate your operator account" : "Choose a new password"}</h2>
                <p>{operatorInviteSetup ? "Set a private password to finish accepting your platform operator invitation." : "Choose a new password for your platform operator account."}</p>
              </section>
              <section className="console-panel console-auth-panel">
                {session ? (
                  <>
                    <span className="console-eyebrow">{session.user.email}</span>
                    <h2>Set a new password</h2>
                    <form className="console-auth-form" onSubmit={(event) => void handlePasswordUpdate(event)}>
                      <PasswordInput autoComplete="new-password" label="New password" minLength={8} onChange={(event) => setNewPassword(event.target.value)} required value={newPassword} />
                      <PasswordInput autoComplete="new-password" label="Confirm new password" minLength={8} onChange={(event) => setPasswordConfirmation(event.target.value)} required value={passwordConfirmation} />
                      {error ? <p className="console-error" role="alert">{error}</p> : null}
                      <button className="console-primary-action" disabled={busyId === "password-update"} type="submit">
                        {busyId === "password-update" ? "Saving…" : "Save new password"}
                      </button>
                    </form>
                  </>
                ) : (
                  <>
                    <h2>Recovery link not ready</h2>
                    <p className="console-empty">The recovery session could not be verified. Request a new link and open it in this browser.</p>
                    <button className="console-primary-action" onClick={() => setAuthScreen("forgot-password")} type="button">Request another link</button>
                    {error ? <p className="console-error" role="alert">{error}</p> : null}
                  </>
                )}
              </section>
            </div>
          ) : authScreen === "forgot-password" ? (
            <div className="console-auth-layout">
              <section className="console-auth-intro">
                <span className="console-eyebrow">ACCOUNT RECOVERY</span>
                <h2>Reset your password</h2>
                <p>We’ll send a one-time recovery link to the address on your operator account.</p>
              </section>
              <section className="console-panel console-auth-panel">
                <span className="console-eyebrow">PLATFORM OPERATOR</span>
                <h2>Forgot password?</h2>
                <form className="console-auth-form" onSubmit={(event) => void handlePasswordRecoveryRequest(event)}>
                  <label>Email address<input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>
                  {error ? <p className="console-error" role="alert">{error}</p> : null}
                  {notice ? <p className="console-auth-message" role="status">{notice}</p> : null}
                  <button className="console-primary-action" disabled={busyId === "password-recovery"} type="submit">
                    {busyId === "password-recovery" ? "Sending…" : "Send recovery link"}
                  </button>
                </form>
                <button className="console-text-button" onClick={() => { setError(""); setNotice(""); setAuthScreen("sign-in"); }} type="button">Back to sign in</button>
              </section>
            </div>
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
                  <PasswordInput autoComplete="current-password" label="Password" onChange={(event) => setPassword(event.target.value)} required value={password} />
                  {error ? <p className="console-error" role="alert">{error}</p> : null}
                  {notice ? <p className="console-auth-message" role="status">{notice}</p> : null}
                  <button className="console-primary-action" disabled={busyId === "sign-in"} type="submit">
                    {busyId === "sign-in" ? "Signing in…" : "Sign in securely"}
                  </button>
                </form>
                <button className="console-text-button" onClick={() => { setError(""); setNotice(""); setAuthScreen("forgot-password"); }} type="button">Forgot password?</button>
              </section>
            </div>
          ) : (
            <>
              {error ? <div className="console-notice console-notice-error" role="alert"><span>!</span><p>{error}</p></div> : null}
              {notice ? <div className="console-notice console-notice-success" role="status"><span>✓</span><p>{notice}</p></div> : null}
              {error.includes("authorized SmartSchools platform operator") ? (
                <div className="console-notice"><span>i</span><p>Supabase Auth sign-in does not grant platform access. Ask an existing super-admin to invite this account, or seed its Auth user ID and email as the first super-admin.</p></div>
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
                <CollapsibleSection
                  className="console-panel console-schools"
                  heading={
                    <div className="console-panel-heading">
                      <div><span className="console-eyebrow">APPLICATION REVIEW</span><h2>School applications</h2></div>
                      <span className="console-panel-count">{applications.length} pending</span>
                    </div>
                  }
                  id="onboarding"
                  label="school applications"
                >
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
                                  <button disabled={busyId === application.id} onClick={() => void approveApplication(application)} type="button">Approve</button>
                                  <button className="console-danger-action" disabled={busyId === application.id} onClick={() => requestApplicationRejection(application)} type="button">Reject</button>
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
                  {applicationToReject ? (
                    <form
                      className="console-application-rejection"
                      onSubmit={(event) => void rejectApplication(event)}
                    >
                      <div>
                        <span className="console-eyebrow">REJECTION REASON</span>
                        <h3>Reject {applicationToReject.schoolName}?</h3>
                        <p>The applicant will see this reason on their application status page.</p>
                      </div>
                      <label htmlFor="application-rejection-reason">Reason for rejection</label>
                      <button
                        className="console-text-button"
                        onClick={() => setRejectionReason("Some applications are missing. Please address them, and your school will be verified")}
                        type="button"
                      >
                        Use suggested reason
                      </button>
                      <textarea
                        autoFocus
                        id="application-rejection-reason"
                        maxLength={500}
                        minLength={3}
                        onChange={(event) => setRejectionReason(event.target.value)}
                        placeholder="Explain what needs to be corrected or provided."
                        required
                        rows={4}
                        value={rejectionReason}
                      />
                      {rejectionError ? <p className="console-error" role="alert">{rejectionError}</p> : null}
                      <div className="console-application-rejection-actions">
                        <button
                          disabled={busyId === applicationToReject.id}
                          onClick={() => {
                            setApplicationToReject(null);
                            setRejectionReason("");
                            setRejectionError("");
                          }}
                          type="button"
                        >
                          Cancel
                        </button>
                        <button
                          className="console-danger-action"
                          disabled={busyId === applicationToReject.id}
                          type="submit"
                        >
                          {busyId === applicationToReject.id ? "Rejecting…" : "Reject application"}
                        </button>
                      </div>
                    </form>
                  ) : null}
                  <div className="console-row-actions">
                    <button
                      aria-expanded={showRejectedApplications}
                      onClick={() => setShowRejectedApplications((current) => !current)}
                      type="button"
                    >
                      {showRejectedApplications ? "Hide" : "View"} current rejections ({currentRejectedApplications.length})
                    </button>
                    <button
                      aria-expanded={showSupersededApplications}
                      onClick={() => {
                        setShowSupersededApplications((current) => !current);
                        setShowRejectedApplications(true);
                      }}
                      type="button"
                    >
                      {showSupersededApplications ? "Show current only" : "Include previous rejections"}
                    </button>
                  </div>
                  {showRejectedApplications ? (
                    visibleRejectedApplications.length ? (
                      <div className="console-table-wrap">
                        <table className="console-application-table">
                          <thead><tr><th>School</th><th>Reason</th><th>Reviewed</th><th>Details</th></tr></thead>
                          <tbody>
                            {visibleRejectedApplications.map((entry) => (
                              <tr key={entry.id}>
                                <td><strong>{entry.schoolName}</strong><br />{entry.organisationName}
                                  {entry.supersededBy ? <><br /><small>Superseded · {entry.supersededBy.status.replaceAll("_", " ").toLowerCase()}</small></> : null}
                                </td>
                                <td>{entry.rejectionReason || "No reason recorded"}</td>
                                <td>{entry.reviewedAt ? formatDate(entry.reviewedAt) : "—"}</td>
                                <td><button onClick={() => void loadApplicationDetail(entry)} type="button">Review details</button></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : <p className="console-empty">No rejected applications.</p>
                  ) : null}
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
                        {applicationDetail.status === "REJECTED" ? (
                          <div><dt>Reason</dt><dd>{applicationDetail.rejectionReason || "No reason recorded"}</dd></div>
                        ) : null}
                      </dl>
                      {applicationDetail.status !== "REJECTED" ? <div className="console-row-actions">
                        <button
                          disabled={busyId === applicationDetail.id}
                          onClick={() => void approveApplication(applicationDetail)}
                          type="button"
                        >Approve and provision</button>
                        <button
                          className="console-danger-action"
                          disabled={busyId === applicationDetail.id}
                          onClick={() => requestApplicationRejection(applicationDetail)}
                          type="button"
                        >Reject application</button>
                      </div> : null}
                    </article>
                  ) : null}
                  <p className="console-sample-caption">Approval provisions an organisation, its first school and campus, then invites the school administrator.</p>
                </CollapsibleSection>

                <CollapsibleSection
                  className="console-panel console-schools"
                  heading={
                    <div className="console-panel-heading">
                      <div><span className="console-eyebrow">TENANT CONTROL</span><h2>Schools</h2></div>
                      <span className="console-panel-count">{schools.length} total</span>
                    </div>
                  }
                  id="schools"
                  label="schools"
                >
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
                                <td>
                                  <span className={`console-status status-${school.status.toLowerCase()}`}><i />{school.status}</span>
                                  {school.status === "ONBOARDING" ? <small className="console-onboarding-guidance">{getOnboardingGuidance(school)}</small> : null}
                                </td>
                                <td>
                                  <div className="console-admin-details">
                                    <strong>{administrator?.email ?? "Not assigned"}</strong>
                                    <small>{administrator?.status ?? "No administrator invitation"}</small>
                                  </div>
                                </td>
                                <td>
                                  <div className="console-row-actions">
                                    <button onClick={() => void openSchool(school)} type="button">View school</button>
                                    {administrator && ["INVITE_FAILED", "INVITE_PENDING", "INVITED"].includes(administrator.status) ? (
                                      <button disabled={busyId === school.id} onClick={() => void retryInvitation(school)} type="button">
                                        {busyId === school.id ? "Sending invite…" : "Resend administrator invite"}
                                      </button>
                                    ) : null}
                                    {school.status === "ONBOARDING" && administrator?.status === "ACTIVE" ? (
                                      <>
                                        <label className="console-visibility-choice">
                                          <input
                                            checked={getVisibilityChoice(school)}
                                            disabled={busyId === school.id}
                                            onChange={(event) => setVisibilityChoices((current) => ({ ...current, [school.id]: event.target.checked }))}
                                            type="checkbox"
                                          />
                                          Public directory
                                        </label>
                                        <button disabled={busyId === school.id} onClick={() => void activateSchool(school, getVisibilityChoice(school))} type="button">
                                          {busyId === school.id
                                            ? "Activating…"
                                            : getVisibilityChoice(school)
                                              ? "Activate public"
                                              : "Activate private"}
                                        </button>
                                      </>
                                    ) : null}
                                    {school.status === "ACTIVE" ? (
                                      <button className="console-danger-action" disabled={busyId === school.id} onClick={() => requestLifecycleAction(school, "suspend")} type="button">
                                        {busyId === school.id ? "Suspending…" : "Suspend"}
                                      </button>
                                    ) : null}
                                    {school.status === "SUSPENDED" ? (
                                      <button disabled={busyId === school.id} onClick={() => requestLifecycleAction(school, "reactivate")} type="button">
                                        {busyId === school.id ? "Reactivating…" : "Reactivate"}
                                      </button>
                                    ) : null}
                                  </div>
                                  {schoolActionFeedback?.schoolId === school.id ? (
                                    <p
                                      className={`console-school-action-feedback console-school-action-feedback-${schoolActionFeedback.tone}`}
                                      role={schoolActionFeedback.tone === "error" ? "alert" : "status"}
                                    >
                                      {schoolActionFeedback.message}
                                    </p>
                                  ) : null}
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
                        <CollapsibleSection
                          className="console-school-detail-subsection"
                          heading={<div className="console-panel-heading"><div><span className="console-eyebrow">PEOPLE</span><h3>People</h3></div></div>}
                          label="school people"
                        >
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
                        </CollapsibleSection>

                        <CollapsibleSection
                          className="console-school-detail-subsection"
                          heading={<div className="console-panel-heading"><div><span className="console-eyebrow">ACADEMICS</span><h3>School structure</h3></div></div>}
                          label="school structure"
                        >
                          <dl className="console-school-detail-list">
                            <div><dt>Campuses</dt><dd>{schoolDetail.campuses.map((campus) => campus.name).join(", ") || "None"}</dd></div>
                            <div><dt>Academic years</dt><dd>{schoolDetail.academicYears.map((year) => year.name).join(", ") || "None"}</dd></div>
                            <div><dt>Class arms</dt><dd>{schoolDetail.classArms.map((arm) => `${arm.grade.name} ${arm.name}`).join(", ") || "None"}</dd></div>
                            <div><dt>Subjects</dt><dd>{schoolDetail.subjects.map((subject) => subject.name).join(", ") || "None"}</dd></div>
                          </dl>
                        </CollapsibleSection>
                      </div>

                      <CollapsibleSection
                        className="console-school-identity-panel"
                        heading={<div className="console-panel-heading"><div><span className="console-eyebrow">IDENTITY & ORGANISATION</span><h3>Rename or move this school</h3></div></div>}
                        label="school identity and organisation"
                      >
                        <form className="console-school-identity-form" onSubmit={(event) => void updateSchoolIdentity(event)}>
                        <label>School name
                          <input maxLength={160} minLength={2} onChange={(event) => setSchoolName(event.target.value)} required value={schoolName} />
                        </label>
                        <label>Organisation
                          <DropdownSelect onValueChange={setSchoolOrganisationId} required value={schoolOrganisationId}>
                            {organisations.map((organisation) => <option key={organisation.id} value={organisation.id}>{organisation.name}</option>)}
                          </DropdownSelect>
                        </label>
                        <label>Reason for change
                          <textarea maxLength={500} minLength={8} onChange={(event) => setSchoolChangeReason(event.target.value)} required rows={3} value={schoolChangeReason} />
                        </label>
                        <p>School ID and URL remain stable. Moving the school revokes all cross-school grants involving it; current in-school records and relationships are retained.</p>
                        <button disabled={busyId === schoolDetail.id || !organisations.length} type="submit">
                          {busyId === schoolDetail.id ? "Saving…" : "Save school identity"}
                        </button>
                        </form>
                      </CollapsibleSection>

                      {schoolDetail.identityHistory.length ? (
                        <CollapsibleSection
                          className="console-identity-history"
                          heading={<div className="console-panel-heading"><div><span className="console-eyebrow">AUDIT HISTORY</span><h3>Previous identity changes</h3></div></div>}
                          label="previous school identity changes"
                        >
                          {schoolDetail.identityHistory.map((entry, index) => (
                            <article key={`${entry.createdAt}-${index}`}>
                              <strong>{entry.details?.oldName} → {entry.details?.newName}</strong>
                              <span>{entry.details?.oldOrganisation?.name} → {entry.details?.newOrganisation?.name}</span>
                              <small>{entry.details?.reason} · {formatDate(entry.createdAt)} · {entry.actorEmail ?? "Platform operator"}</small>
                            </article>
                          ))}
                        </CollapsibleSection>
                      ) : null}

                      {schoolDetail.lifecycleHistory.length ? (
                        <CollapsibleSection
                          className="console-identity-history"
                          heading={<div className="console-panel-heading"><div><span className="console-eyebrow">ACTIVITY HISTORY</span><h3>Suspension and reactivation</h3></div></div>}
                          label="school lifecycle history"
                        >
                          {schoolDetail.lifecycleHistory.map((entry, index) => (
                            <article key={`${entry.createdAt}-${index}`}>
                              <strong>{entry.action === "school.suspended" ? "School suspended" : "School reactivated"}</strong>
                              <span>{entry.details?.reason ?? "No reason recorded"}</span>
                              <small>{formatDate(entry.createdAt)} · {entry.actorEmail ?? "Platform operator"}</small>
                            </article>
                          ))}
                        </CollapsibleSection>
                      ) : null}

                      <div className="console-school-detail-actions">
                        {schoolDetail.memberships.some((membership) =>
                          membership.role === "SCHOOL_ADMIN" && ["INVITE_FAILED", "INVITE_PENDING", "INVITED"].includes(membership.status),
                        ) ? (
                          <button disabled={busyId === schoolDetail.id} onClick={() => void retryInvitation(schoolDetail)} type="button">
                            {busyId === schoolDetail.id ? "Sending invite…" : "Resend administrator invite"}
                          </button>
                        ) : null}
                        {schoolDetail.status === "ONBOARDING" && schoolDetail.memberships.find((membership) => membership.role === "SCHOOL_ADMIN")?.status === "ACTIVE" ? (
                          <>
                            <label className="console-visibility-choice">
                              <input
                                checked={getVisibilityChoice(schoolDetail)}
                                disabled={busyId === schoolDetail.id}
                                onChange={(event) => setVisibilityChoices((current) => ({ ...current, [schoolDetail.id]: event.target.checked }))}
                                type="checkbox"
                              />
                              List in public directory
                            </label>
                            <button disabled={busyId === schoolDetail.id} onClick={() => void activateSchool(schoolDetail, getVisibilityChoice(schoolDetail))} type="button">
                              {busyId === schoolDetail.id
                                ? "Activating…"
                                : getVisibilityChoice(schoolDetail)
                                  ? "Activate public"
                                  : "Activate private"}
                            </button>
                          </>
                        ) : null}
                        {schoolDetail.status === "ONBOARDING" && schoolDetail.memberships.find((membership) => membership.role === "SCHOOL_ADMIN")?.status !== "ACTIVE" ? (
                          <p className="console-onboarding-guidance">
                            This school has already been provisioned; it is not awaiting application approval. {schoolDetail.memberships.find((membership) => membership.role === "SCHOOL_ADMIN")?.status === "INVITED" ? "The administrator invitation has been sent; activation becomes available after it is accepted." : "Send or retry the administrator invitation, then activate the school after the administrator accepts and completes setup."}
                          </p>
                        ) : null}
                        {schoolDetail.status === "ACTIVE" ? (
                          <button className="console-danger-action" disabled={busyId === schoolDetail.id} onClick={() => requestLifecycleAction(schoolDetail, "suspend")} type="button">
                            {busyId === schoolDetail.id ? "Suspending…" : "Suspend school"}
                          </button>
                        ) : null}
                        {schoolDetail.status === "SUSPENDED" ? (
                          <button disabled={busyId === schoolDetail.id} onClick={() => requestLifecycleAction(schoolDetail, "reactivate")} type="button">
                            {busyId === schoolDetail.id ? "Reactivating…" : "Reactivate school"}
                          </button>
                        ) : null}
                        <a className="console-detail-link" href={`http://localhost:3003/s/${schoolDetail.slug}`} target="_blank" rel="noreferrer">Open public school</a>
                        {schoolActionFeedback?.schoolId === schoolDetail.id ? (
                          <p
                            className={`console-school-action-feedback console-school-action-feedback-${schoolActionFeedback.tone}`}
                            role={schoolActionFeedback.tone === "error" ? "alert" : "status"}
                          >
                            {schoolActionFeedback.message}
                          </p>
                        ) : null}
                      </div>
                    </article>
                  ) : null}
                  <p className="console-sample-caption">Only active, discoverable schools appear in the public directory.</p>
                </CollapsibleSection>
              </div>
              {operator?.status === "ACTIVE" && operator.role === "SUPER_ADMIN" ? (
                <CollapsibleSection
                  className="console-panel console-operators"
                  heading={
                    <div className="console-panel-heading">
                      <div><span className="console-eyebrow">ACCESS CONTROL</span><h2>Platform operators</h2></div>
                      <span className="console-panel-count">{operators.length} accounts</span>
                    </div>
                  }
                  id="operators"
                  label="platform operators"
                >
                  <p className="console-operator-guidance">Each operator uses their own account. Super-admins can manage operators; operators retain current school-management access.</p>
                  <form className="console-operator-invite" onSubmit={(event) => void inviteOperator(event)}>
                    <label>Email address<input autoComplete="email" onChange={(event) => setInviteEmail(event.target.value)} required type="email" value={inviteEmail} /></label>
                    <label>Role<DropdownSelect onValueChange={(value) => setInviteRole(value === "SUPER_ADMIN" ? "SUPER_ADMIN" : "OPERATOR")} value={inviteRole}>
                      <option value="OPERATOR">Operator</option>
                      <option value="SUPER_ADMIN">Super-admin</option>
                    </DropdownSelect></label>
                    <button className="console-primary-action" disabled={busyId === "invite-operator"} type="submit">
                      {busyId === "invite-operator" ? "Sending…" : "Invite operator"}
                    </button>
                  </form>
                  <div className="console-operator-list">
                    {operators.map((entry) => {
                      const isCurrentOperator = entry.id === operator.id;
                      return (
                        <article className="console-operator-row" key={entry.id}>
                          <div className="console-operator-identity">
                            <strong>{entry.email}</strong>
                            <span className={`console-status status-${entry.status.toLowerCase()}`}><i />{entry.status}</span>
                          </div>
                          <form className="console-operator-role" onSubmit={(event) => void updateOperatorRole(event, entry)}>
                            <label>
                              <span className="sr-only">Role for {entry.email}</span>
                              <DropdownSelect
                                disabled={isCurrentOperator || entry.status === "REVOKED"}
                                onValueChange={(value) => setOperatorRoleDrafts((drafts) => ({
                                  ...drafts,
                                  [entry.id]: value === "SUPER_ADMIN" ? "SUPER_ADMIN" : "OPERATOR",
                                }))}
                                value={operatorRoleDrafts[entry.id] ?? entry.role}
                              >
                                <option value="OPERATOR">Operator</option>
                                <option value="SUPER_ADMIN">Super-admin</option>
                              </DropdownSelect>
                            </label>
                            <button disabled={isCurrentOperator || entry.status === "REVOKED" || busyId === `operator-role-${entry.id}`} type="submit">Save role</button>
                          </form>
                          {entry.status === "REVOKED" ? (
                            <button
                              className="console-operator-action"
                              disabled={busyId === "invite-operator"}
                              onClick={() => {
                                setInviteEmail(entry.email);
                                setInviteRole(entry.role);
                                document.getElementById("operators")?.scrollIntoView({ behavior: "smooth" });
                              }}
                              type="button"
                            >Reinvite</button>
                          ) : (
                            <button
                              className="console-operator-action console-danger-action"
                              disabled={isCurrentOperator || busyId === `operator-revoke-${entry.id}`}
                              onClick={() => void revokeOperator(entry)}
                              title={isCurrentOperator ? "You cannot revoke your own account." : undefined}
                              type="button"
                            >Revoke</button>
                          )}
                        </article>
                      );
                    })}
                    {!operators.length ? <p className="console-empty">No platform operator accounts found.</p> : null}
                  </div>
                </CollapsibleSection>
              ) : null}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
