"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { PasswordInput } from "@smartschools/ui/password-input";
import { ApiRequestError, apiRequest } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { markFormSaved, markFormSaveFailed } from "@smartschools/ui/home-navigation-guard";
import { LoadingScreen } from "@smartschools/ui/loading-screen";

const emailVerificationChannelName = "smartschools-email-verification";

function isEmailVerificationSignal(data: unknown): data is { type: "verified" } {
  return typeof data === "object" && data !== null && "type" in data && data.type === "verified";
}

type SchoolApplication = {
  id: string;
  organisationName: string;
  schoolName: string;
  firstCampusName: string;
  schoolAddress: string;
  administratorEmail: string;
  contactName: string;
  contactPhone: string;
  ownershipType: string;
  registrationNumber: string | null;
  officialDomain: string | null;
  location: string;
  schoolType: string;
  status: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "PROVISIONING" | "ACTIVE" | "EXPIRED";
  rejectionReason: string | null;
  expiresAt: string | null;
  school?: { slug: string; schoolCode: string; organisation: { slug: string } } | null;
};

const submittedApplicationCache = new Map<string, SchoolApplication>();

export function SchoolApplicationForm() {
  const [supabase] = useState(getSupabaseBrowserClient);
  const [session, setSessionState] = useState<Session | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const setSession = useCallback((next: Session | null) => {
    const changed = sessionRef.current?.user.id !== next?.user.id;
    sessionRef.current = next;
    setSessionState(next);
    return changed;
  }, []);
  const sessionUserId = session?.user.id;
  const [authMode, setAuthMode] = useState<"sign-up" | "sign-in">("sign-up");
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [organisationName, setOrganisationName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [firstCampusName, setFirstCampusName] = useState("Main Campus");
  const [schoolAddress, setSchoolAddress] = useState("");
  const [location, setLocation] = useState("");
  const [schoolType, setSchoolType] = useState("");
  const [otherSchoolType, setOtherSchoolType] = useState("");
  const [ownershipType, setOwnershipType] = useState("");
  const [otherOwnershipType, setOtherOwnershipType] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [officialDomain, setOfficialDomain] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [application, setApplication] = useState<SchoolApplication | null>(null);
  const [applicationLoading, setApplicationLoading] = useState(true);
  const [applicationLoadError, setApplicationLoadError] = useState("");
  const [applicationLoadRetry, setApplicationLoadRetry] = useState(0);
  const [email, setEmail] = useState("");
  const [administratorEmail, setAdministratorEmail] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [error, setError] = useState("");
  const [sessionRecoveryNotice, setSessionRecoveryNotice] = useState("");
  const [message, setMessage] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [emailVerificationToast, setEmailVerificationToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const verificationChannel = useRef<BroadcastChannel | null>(null);

  const recoverFromInvalidSession = useCallback(async (currentSession: Session) => {
    if (!supabase) return;

    submittedApplicationCache.delete(currentSession.user.id);
    setApplication(null);
    setApplicationLoading(false);
    setApplicationLoadError("");
    setAuthMode("sign-up");
    setEmail(currentSession.user.email ?? "");
    setPassword("");
    setAdministratorEmail(null);
    setOrganisationName("");
    setSchoolName("");
    setFirstCampusName("Main Campus");
    setSchoolAddress("");
    setLocation("");
    setSchoolType("");
    setOtherSchoolType("");
    setOwnershipType("");
    setOtherOwnershipType("");
    setRegistrationNumber("");
    setOfficialDomain("");
    setContactName("");
    setContactPhone("");
    setError("");
    setMessage("");
    setVerificationSent(false);

    let signOutIssue = "";
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) signOutIssue = signOutError.message;
    } catch (signOutError) {
      signOutIssue = signOutError instanceof Error
        ? signOutError.message
        : "The saved session could not be cleared.";
    }

    setSession(null);
    setSessionRecoveryNotice(
      signOutIssue
        ? `Your previous session is no longer valid. We attempted to clear it, but Supabase reported: ${signOutIssue}. You can try creating a new account or signing in again.`
        : "Your previous session is no longer valid. This can happen if its Supabase account was deleted. You are signed out; create a new account or sign in again.",
    );
  }, [setSession, supabase]);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) {
        setError(sessionError.message);
        setAuthLoading(false);
        setApplicationLoading(false);
        return;
      }
      setSession(data.session);
      const cachedApplication = data.session
        ? submittedApplicationCache.get(data.session.user.id)
        : undefined;
      setApplication(cachedApplication ?? null);
      setApplicationLoading(Boolean(data.session && !cachedApplication));
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "INITIAL_SESSION") return;
      const userChanged = setSession(nextSession);
      if (userChanged) {
        setError("");
        setMessage("");
      }
      if (event === "SIGNED_IN" && userChanged) {
        setSessionRecoveryNotice("");
        setApplicationLoading(true);
        setApplicationLoadError("");
      }
      if (event === "PASSWORD_RECOVERY") {
        setPasswordRecovery(true);
      }
      if (!nextSession) {
        submittedApplicationCache.clear();
        setApplication(null);
        setAdministratorEmail(null);
        setApplicationLoading(false);
        setApplicationLoadError("");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [setSession, supabase]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    let active = true;
    const channel = new BroadcastChannel(emailVerificationChannelName);
    verificationChannel.current = channel;
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (!active || !isEmailVerificationSignal(event.data)) return;
      setError("");
      setMessage("");
      setVerificationSent(false);
      setEmailVerificationToast({
        type: "success",
        message: "Your email has been verified in another tab. Continue your application here.",
      });
      void supabase?.auth.getSession().then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setError(sessionError.message);
          return;
        }
        const userChanged = setSession(data.session);
        if (userChanged) setApplicationLoading(Boolean(data.session));
      }).catch((sessionError: unknown) => {
        if (!active) return;
        setError(sessionError instanceof Error ? sessionError.message : "Could not refresh your verified session.");
      });
    };
    return () => {
      active = false;
      verificationChannel.current = null;
      channel.close();
    };
  }, [setSession, supabase]);

  useEffect(() => {
    if (authLoading) return;

    const callbackUrl = new URL(window.location.href);
    const callbackError = callbackUrl.searchParams.get("error");
    const errorCode = callbackUrl.searchParams.get("error_code");
    const emailVerified = callbackUrl.searchParams.get("email_verified") === "1";
    if (!callbackError && !emailVerified) return;

    const timeout = window.setTimeout(() => {
      const emailIsVerified = Boolean(session?.user.email_confirmed_at);
      let verificationConfirmed = false;
      if (callbackError === "access_denied" && errorCode === "otp_expired" && emailIsVerified) {
        verificationConfirmed = true;
        setEmailVerificationToast({
          type: "success",
          message: "Your email is verified. This link has already expired or been used.",
        });
        setVerificationSent(false);
      } else if (callbackError) {
        setEmailVerificationToast({
          type: "error",
          message: errorCode === "otp_expired"
            ? "This verification link has expired or already been used. Request a new email and open the latest link."
            : "We could not verify your email. Request a new verification email and try again.",
        });
      } else if (emailIsVerified) {
        verificationConfirmed = true;
        setEmailVerificationToast({
          type: "success",
          message: "Your email has been verified. Continue completing your school application.",
        });
        setVerificationSent(false);
      } else {
        setEmailVerificationToast({
          type: "error",
          message: "We could not confirm your email. Request a new verification email and try again.",
        });
      }
      if (verificationConfirmed) {
        verificationChannel.current?.postMessage({ type: "verified" });
      }

      for (const parameter of ["email_verified", "error", "error_code", "error_description", "error_uri"]) {
        callbackUrl.searchParams.delete(parameter);
      }
      window.history.replaceState(
        {},
        "",
        `${callbackUrl.pathname}${callbackUrl.search}${callbackUrl.hash}`,
      );
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [authLoading, session]);

  useEffect(() => {
    if (!emailVerificationToast) return;
    const timeout = window.setTimeout(() => setEmailVerificationToast(null), 6000);
    return () => window.clearTimeout(timeout);
  }, [emailVerificationToast]);

  useEffect(() => {
    const currentSession = sessionRef.current;
    if (!sessionUserId || !currentSession || currentSession.user.id !== sessionUserId) return;

    let active = true;
    void apiRequest<SchoolApplication | null>("/school-applications/mine", {
      headers: { Authorization: `Bearer ${currentSession.access_token}` },
      cache: "no-store",
    })
      .then((record) => {
        if (active) {
          if (record && record.status !== "DRAFT") {
            submittedApplicationCache.set(currentSession.user.id, record);
          } else {
            submittedApplicationCache.delete(currentSession.user.id);
          }
          setApplication(record);
          setApplicationLoading(false);
          setApplicationLoadError("");
          if (record?.status === "DRAFT") {
            setOrganisationName(record.organisationName);
            setSchoolName(record.schoolName);
            setFirstCampusName(record.firstCampusName);
            setSchoolAddress(record.schoolAddress);
            setLocation(record.location);
            const standardSchoolTypes = ["Primary school", "Secondary school", "K–12 school"];
            const standardOwnershipTypes = ["Private", "Public", "Faith-based", "Community/NGO"];
            const isOtherSchoolType = !standardSchoolTypes.includes(record.schoolType);
            const isOtherOwnershipType = !standardOwnershipTypes.includes(record.ownershipType);
            setSchoolType(isOtherSchoolType ? "Other" : record.schoolType);
            setOtherSchoolType(isOtherSchoolType && record.schoolType !== "Other" ? record.schoolType : "");
            setOwnershipType(isOtherOwnershipType ? "Other" : record.ownershipType);
            setOtherOwnershipType(isOtherOwnershipType && record.ownershipType !== "Other" ? record.ownershipType : "");
            setRegistrationNumber(record.registrationNumber ?? "");
            setOfficialDomain(record.officialDomain ?? "");
            setContactName(record.contactName);
            setContactPhone(record.contactPhone);
            setAdministratorEmail(record.administratorEmail);
          }
        }
      })
      .catch(async (requestError: unknown) => {
        if (active) {
          if (
            requestError instanceof ApiRequestError &&
            requestError.status === 401
          ) {
            await recoverFromInvalidSession(currentSession);
            return;
          }
          setApplicationLoadError(
            requestError instanceof Error ? requestError.message : "Could not load your application.",
          );
          setApplicationLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [applicationLoadRetry, recoverFromInvalidSession, sessionUserId]);

  async function handleAuthentication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    const showExistingAccountSignIn = () => {
      setAuthMode("sign-in");
      setVerificationSent(false);
      setMessage("An account may already exist for this email. Sign in with your existing password or use password recovery.");
    };

    setBusy(true);
    setError("");
    setMessage("");
    setSessionRecoveryNotice("");
    try {
      if (authMode === "sign-up") {
        const { data, error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/schools/new?email_verified=1`,
          },
        });
        if (authError) {
          if (authError.code === "user_already_exists") {
            showExistingAccountSignIn();
            return;
          }
          throw authError;
        }
        if (!data.session) {
          if (data.user?.identities?.length === 0) {
            showExistingAccountSignIn();
            return;
          }
          setVerificationSent(true);
          setMessage("If this is a new account, check your email to verify it. If you already have a SmartSchools account, sign in with that account instead.");
        } else {
          setSession(data.session);
          setApplicationLoading(Boolean(data.session));
        }
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (authError) throw authError;
        setSession(data.session);
        setApplicationLoading(Boolean(data.session));
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResendVerification() {
    const verificationEmail = session?.user.email ?? email;
    if (!supabase || !verificationEmail) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: verificationEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/schools/new?email_verified=1`,
        },
      });
      if (resendError) throw resendError;
      setMessage("A new verification email has been sent. Open the latest email link to verify your address.");
    } catch (resendError) {
      setError(
        resendError instanceof Error
          ? resendError.message
          : "Could not resend the verification email.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordRecoveryRequest() {
    if (!supabase) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/schools/new`,
      });
      if (recoveryError) throw recoveryError;
      setMessage("If an account exists for this address, a password recovery link was sent.");
    } catch (recoveryError) {
      setError(
        recoveryError instanceof Error
          ? recoveryError.message
          : "Could not request a password recovery link.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setPasswordRecovery(false);
      setNewPassword("");
      setMessage("Your password has been updated.");
      window.history.replaceState({}, "", window.location.pathname);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update your password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDraftSave(form?: HTMLFormElement | null) {
    if (!session) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await apiRequest<SchoolApplication>("/school-applications/draft", {
        method: "PUT",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          organisationName,
          schoolName,
          firstCampusName,
          schoolAddress,
          location,
          schoolType: schoolType === "Other" ? otherSchoolType.trim() : schoolType,
          ownershipType: ownershipType === "Other" ? otherOwnershipType.trim() : ownershipType,
          registrationNumber: registrationNumber.trim() || undefined,
          officialDomain: officialDomain.trim() || undefined,
          contactName,
          contactPhone,
          administratorEmail: administratorEmail ?? session.user.email ?? "",
        }),
      });
      markFormSaved(form);
      setApplication(saved);
      setMessage("Draft saved. It will remain available for 30 days.");
    } catch (requestError) {
      markFormSaveFailed(form);
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        await recoverFromInvalidSession(session);
        return;
      }
      setError(requestError instanceof Error ? requestError.message : "Could not save the draft.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApplicationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!session) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const submitted = await apiRequest<SchoolApplication>(
        application?.status === "DRAFT" ? `/school-applications/${application.id}/submit-draft` : "/school-applications",
        {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          organisationName,
          schoolName,
          firstCampusName,
          schoolAddress,
          location,
          schoolType: schoolType === "Other" ? otherSchoolType.trim() : schoolType,
          ownershipType: ownershipType === "Other" ? otherOwnershipType.trim() : ownershipType,
          registrationNumber: registrationNumber.trim() || undefined,
          officialDomain: officialDomain.trim() || undefined,
          contactName,
          contactPhone,
          administratorEmail: administratorEmail ?? session.user.email ?? "",
        }),
        },
      );
      markFormSaved(form);
      setApplication(submitted);
      if (submitted.status === "DRAFT") {
        submittedApplicationCache.delete(session.user.id);
      } else {
        submittedApplicationCache.set(session.user.id, submitted);
      }
      setMessage("Your application has been submitted for platform review.");
    } catch (requestError) {
      if (requestError instanceof ApiRequestError && requestError.status === 401) {
        await recoverFromInvalidSession(session);
        return;
      }
      setError(requestError instanceof Error ? requestError.message : "Could not submit the application.");
    } finally {
      setBusy(false);
    }
  }

  async function startRevision() {
    if (!session || !application || application.status !== "REJECTED") return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/school-applications/${application.id}/revise`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      submittedApplicationCache.delete(session.user.id);
      setApplicationLoading(true);
      setApplicationLoadRetry((retry) => retry + 1);
      setMessage("Your revised draft is ready. Update the details and submit it for review.");
    } catch (revisionError) {
      setError(revisionError instanceof Error ? revisionError.message : "Could not start a revised draft.");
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

  const currentStep = application?.status === "ACTIVE"
    ? 3
    : application && application.status !== "DRAFT"
      ? 2
      : !session && verificationSent
        ? 2
        : 1;

  const stepDescription =
    currentStep === 1
      ? "Step 1 of 3 — add the school details and representative information."
      : currentStep === 2
        ? "Step 2 of 3 — verify the account and complete platform review."
        : application?.status === "ACTIVE"
          ? "Step 3 of 3 — your school is active. Continue to the school administrator portal."
          : "Step 3 of 3 — configure campuses, academics and subject offerings.";
  const isCurrentUserAdministrator = Boolean(
    session?.user.email &&
    application?.administratorEmail.toLowerCase() === session.user.email.toLowerCase(),
  );

  return (
    <div className="onboarding-layout">
      {emailVerificationToast ? (
        <div
          className={`onboarding-toast onboarding-${emailVerificationToast.type}`}
          role={emailVerificationToast.type === "success" ? "status" : "alert"}
        >
          {emailVerificationToast.message}
        </div>
      ) : null}
      <div className="onboarding-form-card">
        <div className="onboarding-steps" aria-label="Onboarding progress">
          {[1, 2, 3].map((step) => (
            <span
              aria-current={step === currentStep ? "step" : undefined}
              className={
                step === currentStep
                  ? "onboarding-step-active"
                  : step < currentStep
                    ? "onboarding-step-complete"
                    : ""
              }
              key={step}
            >
              <i>{step < currentStep ? "✓" : step}</i>
              {step === 1 ? "School details" : step === 2 ? "Verify & invite" : "Set up academics"}
            </span>
          ))}
        </div>
        <p className="onboarding-step-status" role="status">{stepDescription}</p>

        {!supabase ? (
          <div className="onboarding-confirmation">
            <p className="eyebrow">Authentication setup required</p>
            <h2>School applications are not configured yet.</h2>
            <p>
              Add the public Supabase URL and anon key to the web environment before
              creating an account or submitting an application.
            </p>
          </div>
        ) : authLoading ? (
          <LoadingScreen title="Checking your account" message="Loading your secure session…" compact />
        ) : passwordRecovery ? (
          <div className="onboarding-confirmation">
            <p className="eyebrow">Secure your account</p>
            <h2>Choose a new password.</h2>
            <form className="onboarding-form" onSubmit={handlePasswordUpdate}>
              <PasswordInput
                autoComplete="new-password"
                label="New password"
                minLength={8}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                value={newPassword}
              />
              {error ? <div className="onboarding-message onboarding-error" role="alert">{error}</div> : null}
              {message ? <div className="onboarding-message onboarding-success">{message}</div> : null}
              <button
                className="onboarding-back"
                disabled={busy}
                data-home-save
              onClick={(event) => void handleDraftSave(event.currentTarget.form)}
                type="button"
              >
                Save draft
              </button>
              <button className="button button-dark onboarding-submit" disabled={busy} type="submit">
                {busy ? "Updating…" : "Update password"}
              </button>
            </form>
          </div>
        ) : session && applicationLoading ? (
          <LoadingScreen title="Loading your application" message="Checking your saved school application…" compact />
        ) : session && applicationLoadError ? (
          <div className="onboarding-confirmation" role="alert">
            <p className="eyebrow">School application</p>
            <h2>We couldn’t load your application.</h2>
            <p>{applicationLoadError}</p>
            <button
              className="button button-dark"
              onClick={() => {
                setApplicationLoadError("");
                setApplicationLoading(true);
                setApplicationLoadRetry((retry) => retry + 1);
              }}
              type="button"
            >
              Try again
            </button>
          </div>
        ) : session && application && application.status !== "DRAFT" ? (
          <div className="onboarding-confirmation" role="status">
            {error ? <div className="onboarding-message onboarding-error" role="alert">{error}</div> : null}
            <span className="confirmation-icon">
              {application.status === "REJECTED" ? "!" : "✓"}
            </span>
            {message ? <div className="onboarding-message onboarding-success">{message}</div> : null}
            <p className="eyebrow">School application</p>
            <h2>
              {application.status === "PENDING_REVIEW"
                ? "Your application is in review."
                : application.status === "APPROVED"
                  ? "Your organisation has been approved."
                  : application.status === "PROVISIONING"
                    ? "Your school is being provisioned."
                    : application.status === "ACTIVE"
                      ? "Your school is active."
                      : application.status === "EXPIRED"
                        ? "Your application has expired."
                        : application.status === "REJECTED"
                          ? "Your application was not approved."
                          : "Your application is saved."}
            </h2>
            <p>
              {application.status === "PENDING_REVIEW"
                ? "The SmartSchools team will review your organisation and first school. Approval starts onboarding and invites the first school administrator."
                : application.status === "APPROVED"
                  ? application.administratorEmail.toLowerCase() === session?.user.email?.toLowerCase()
                    ? "Your verified account manages the organisation and is the first school administrator. The school remains private until the platform activates it."
                    : `Your verified account manages the organisation. The first school administrator invitation is for ${application.administratorEmail}. The school remains private until setup is complete and the platform activates it.`
                  : application.status === "PROVISIONING"
                    ? "Your organisation and first school are being provisioned."
                    : application.status === "ACTIVE"
                        ? isCurrentUserAdministrator
                          ? "Your school is active. Continue to the administrator portal to access your workspace and finish school setup."
                          : `Your school is active. The administrator invitation is for ${application.administratorEmail}. Continue to the portal and sign in with that account.`
                      : application.status === "EXPIRED"
                        ? "This application is no longer active. Submit a new application if you still want to proceed."
                        : "Review the reason below, update your application and submit it for another review."}
            </p>
            {application.status === "REJECTED" ? (
              <div className="onboarding-message onboarding-error">
                <strong>Reason</strong>
                <p>{application.rejectionReason || "Contact the SmartSchools team for more information."}</p>
              </div>
            ) : null}
            <div className="preview-record">
              <span>Organisation</span><strong>{application.organisationName}</strong>
              <span>School</span><strong>{application.schoolName}</strong>
              <span>First campus</span><strong>{application.firstCampusName}</strong>
              <span>Address</span><strong>{application.schoolAddress}</strong>
              <span>Location</span><strong>{application.location}</strong>
              <span>School type</span><strong>{application.schoolType}</strong>
              <span>Ownership</span><strong>{application.ownershipType}</strong>
              {application.registrationNumber ? <><span>Registration number</span><strong>{application.registrationNumber}</strong></> : null}
              {application.officialDomain ? <><span>Official domain</span><strong>{application.officialDomain}</strong></> : null}
              <span>Representative</span><strong>{application.contactName} · {application.contactPhone}</strong>
              <span>Application ID</span><strong>{application.id}</strong>
              {application.school ? (
                <>
                  <span>School code</span><strong>{application.school.schoolCode}</strong>
                </>
              ) : null}
            </div>
            {application.school && application.status === "APPROVED" ? (
              <div className="onboarding-actions">
                <Link className="button button-dark" href={`/organisations/${application.school.organisation.slug}`}>
                  Manage organisation
                </Link>
                <Link className="text-link" href={`/s/${application.school.slug}/workspace/school-admin`}>
                  Open school workspace <span aria-hidden="true">↗</span>
                </Link>
              </div>
            ) : null}
            {application.school && application.status === "ACTIVE" ? (
              <div className="onboarding-actions">
                <Link
                  className="button button-dark"
                  href={isCurrentUserAdministrator
                    ? `/s/${encodeURIComponent(application.school.slug)}/workspace/school-admin/dashboard`
                    : `/s/${encodeURIComponent(application.school.slug)}/workspace/school-admin`}
                >
                  {isCurrentUserAdministrator
                    ? "Open school administrator dashboard"
                    : "Go to administrator sign-in"} <span aria-hidden="true">→</span>
                </Link>
              </div>
            ) : null}
            {application.status === "REJECTED" ? (
              <div className="onboarding-actions">
                <button className="button button-dark" disabled={busy} onClick={() => void startRevision()} type="button">
                  {busy ? "Preparing draft…" : "Edit and resubmit"}
                </button>
              </div>
            ) : null}
            <button
              className="button button-dark"
              onClick={() => void handleSignOut()}
              type="button"
            >
              Sign out
            </button>
          </div>
        ) : session ? (
          <form className="onboarding-form" onSubmit={handleApplicationSubmit}>
            <p className="eyebrow">Start with the basics</p>
            <h2>Tell us about your organisation and school.</h2>
            {application?.status === "DRAFT" && application.rejectionReason ? (
              <div className="onboarding-message" role="status">
                <strong>Previous review reason</strong>
                <p>{application.rejectionReason}</p>
              </div>
            ) : null}
            <p className="onboarding-intro">
              Signed in as <strong>{session.user.email}</strong>. Your verified account
              will manage the organisation after approval. A school can have multiple campuses.
            </p>
            {!session.user.email_confirmed_at ? (
              <div className="onboarding-message onboarding-error">
                <p>Verify your email before submitting. If your link expired, request a new one.</p>
                <button
                  className="onboarding-back"
                  disabled={busy}
                  onClick={() => void handleResendVerification()}
                  type="button"
                >
                  {busy ? "Sending…" : "Resend verification email"}
                </button>
              </div>
            ) : null}
            <label>
              Organisation name
              <input
                autoComplete="organization"
                onChange={(event) => setOrganisationName(event.target.value)}
                placeholder="e.g. Greenfield Education Group"
                maxLength={160}
                required
                value={organisationName}
              />
            </label>
            <label>
              First school name
              <input
                autoComplete="organization-title"
                onChange={(event) => setSchoolName(event.target.value)}
                placeholder="e.g. Greenfield Academy"
                maxLength={160}
                required
                value={schoolName}
              />
            </label>
            <div className="onboarding-field-row">
              <label>
                First campus name
                <input
                  onChange={(event) => setFirstCampusName(event.target.value)}
                  placeholder="e.g. Main Campus"
                  maxLength={160}
                  required
                  value={firstCampusName}
                />
              </label>
              <label>
                City or town
                <input
                  autoComplete="address-level2"
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="e.g. Abuja"
                  maxLength={160}
                  required
                  value={location}
                />
              </label>
            </div>
            <label>
              School street address
              <input
                autoComplete="street-address"
                onChange={(event) => setSchoolAddress(event.target.value)}
                placeholder="Street, district or neighbourhood"
                maxLength={240}
                minLength={5}
                required
                value={schoolAddress}
              />
            </label>
            <label>
              School type
              <DropdownSelect
                onValueChange={setSchoolType}
                required
                value={schoolType}
              >
                <option value="">Select type</option>
                <option>Primary school</option>
                <option>Secondary school</option>
                <option>K–12 school</option>
                <option>Other</option>
              </DropdownSelect>
            </label>
            {schoolType === "Other" ? (
              <label>
                Please specify the school type
                <input
                  maxLength={120}
                  onChange={(event) => setOtherSchoolType(event.target.value)}
                  placeholder="e.g. Technical college"
                  required
                  value={otherSchoolType}
                />
              </label>
            ) : null}
            <label>
              Ownership
              <DropdownSelect
                onValueChange={setOwnershipType}
                required
                value={ownershipType}
              >
                <option value="">Select ownership</option>
                <option>Private</option>
                <option>Public</option>
                <option>Faith-based</option>
                <option>Community/NGO</option>
                <option>Other</option>
              </DropdownSelect>
            </label>
            {ownershipType === "Other" ? (
              <label>
                Please specify the ownership type
                <input
                  maxLength={120}
                  onChange={(event) => setOtherOwnershipType(event.target.value)}
                  placeholder="e.g. Cooperative"
                  required
                  value={otherOwnershipType}
                />
              </label>
            ) : null}
            <label>
              Registration number (optional)
              <input
                autoComplete="off"
                maxLength={80}
                onChange={(event) => setRegistrationNumber(event.target.value)}
                placeholder="Official school or organisation registration"
                value={registrationNumber}
              />
            </label>
            <label>
              Official website domain (optional)
              <input
                autoCapitalize="none"
                maxLength={253}
                onChange={(event) => setOfficialDomain(event.target.value)}
                placeholder="e.g. greenfield.edu"
                type="text"
                value={officialDomain}
              />
            </label>
            <div className="onboarding-field-row">
              <label>
                Representative name
                <input
                  autoComplete="name"
                  onChange={(event) => setContactName(event.target.value)}
                  maxLength={160}
                  minLength={2}
                  required
                  value={contactName}
                />
              </label>
              <label>
                Contact phone
                <input
                  autoComplete="tel"
                  inputMode="tel"
                  onChange={(event) => setContactPhone(event.target.value)}
                  maxLength={32}
                  minLength={7}
                  placeholder="+234 …"
                  required
                  type="tel"
                  value={contactPhone}
                />
              </label>
            </div>
            <label>
              First school administrator email
              <input
                autoComplete="email"
                maxLength={254}
                onChange={(event) => setAdministratorEmail(event.target.value)}
                required
                type="email"
                value={administratorEmail ?? session.user.email ?? ""}
              />
            </label>
            {error ? <div className="onboarding-message onboarding-error" role="alert">{error}</div> : null}
            {message ? <div className="onboarding-message onboarding-success" role="status">{message}</div> : null}
            <button
              className="onboarding-back"
              disabled={busy}
              data-home-save
              onClick={(event) => void handleDraftSave(event.currentTarget.form)}
              type="button"
            >
              Save draft
            </button>
            <button className="button button-dark onboarding-submit" disabled={busy} type="submit">
              {busy ? "Submitting…" : "Submit school application"} <span aria-hidden="true">→</span>
            </button>
            <button
              className="onboarding-back onboarding-signout"
              onClick={() => void handleSignOut()}
              type="button"
            >
              Sign out
            </button>
          </form>
        ) : (
          <form className="onboarding-form" onSubmit={handleAuthentication}>
            <p className="eyebrow">{authMode === "sign-up" ? "Create an account" : "Welcome back"}</p>
            <h2>{authMode === "sign-up" ? "Start with a verified account." : "Sign in to continue."}</h2>
            <p className="onboarding-intro">
              Applications are tied to a verified account. The first school administrator
              is invited only after platform review.
            </p>
            <label>
              Email address
              <input
                autoComplete="email"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
            <PasswordInput
              autoComplete={authMode === "sign-up" ? "new-password" : "current-password"}
              label="Password"
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              value={password}
            />
            {sessionRecoveryNotice ? (
              <div className="onboarding-message onboarding-success" role="status">
                {sessionRecoveryNotice}
              </div>
            ) : null}
            {error ? <div className="onboarding-message onboarding-error" role="alert">{error}</div> : null}
            {message ? <div className="onboarding-message onboarding-success" role="status">{message}</div> : null}
            {verificationSent ? (
              <button
                className="onboarding-back onboarding-auth-switch"
                disabled={busy}
                onClick={() => void handleResendVerification()}
                type="button"
              >
                {busy ? "Sending verification email…" : "Resend verification email"}
              </button>
            ) : null}
            <button className="button button-dark onboarding-submit" disabled={busy} type="submit">
              {busy ? "Please wait…" : authMode === "sign-up" ? "Create account" : "Sign in"}
              <span aria-hidden="true">→</span>
            </button>
            {authMode === "sign-in" ? (
              <button
                className="onboarding-back onboarding-auth-switch"
                disabled={busy}
                onClick={() => void handlePasswordRecoveryRequest()}
                type="button"
              >
                {busy ? "Sending recovery link…" : "Forgot your password?"}
              </button>
            ) : null}
            <button
              className="onboarding-back onboarding-auth-switch"
              onClick={() => {
                setAuthMode(authMode === "sign-up" ? "sign-in" : "sign-up");
                setError("");
                setMessage("");
              }}
              type="button"
            >
              {authMode === "sign-up" ? "Already have an account? Sign in" : "Need an account? Sign up"}
            </button>
          </form>
        )}
      </div>

      <aside className="onboarding-aside">
        <span className="onboarding-aside-mark" aria-hidden="true">✳</span>
        <p className="eyebrow">A guided start</p>
        <h2>One school.<br />A foundation<br />that fits.</h2>
        <p>
          Each school gets its own identity, structure and access. Your team brings the
          right people in as setup progresses.
        </p>
        <ul>
          <li><span>01</span> Submit a verified application</li>
          <li><span>02</span> Review and provision the school</li>
          <li><span>03</span> Invite the first administrator</li>
          <li><span>04</span> Welcome teachers and families</li>
        </ul>
      </aside>
    </div>
  );
}
