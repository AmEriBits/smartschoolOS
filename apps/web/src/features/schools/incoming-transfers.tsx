"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { DropdownSelect } from "@smartschools/ui/dropdown-select";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { markFormSaved } from "@smartschools/ui/home-navigation-guard";
import { apiRequest } from "@/lib/api";
import { transferPersonName, type Transfer } from "@/features/organisations/organisation-transfer-panel";

export function IncomingTransfers({ slug, token, onChanged, classes }: { slug: string; token: string; onChanged: () => void;
  classes: { id: string; name: string; grade: { name: string }; campus: { name: string }; academicYear: { name: string } }[] }) {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [review, setReview] = useState<{ id: string; action: "accept" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const base = `/schools/${encodeURIComponent(slug)}/incoming-transfers`;
  const load = useCallback(async () => {
    return apiRequest<Transfer[]>(base, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  }, [base, token]);

  useEffect(() => {
    let active = true;
    void load().then((result) => {
      if (active) setTransfers(result);
    }).catch((issue: unknown) => {
      if (active) setError(issue instanceof Error ? issue.message : "Could not load incoming transfers.");
    });
    return () => { active = false; };
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!review) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest(`${base}/${review.id}/${review.action}`, {
        method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ note, ...(review.action === "accept" ? { agreementAccepted: agreed, ...(classId ? { targetClassArmId: classId } : {}) } : {}) }),
      });
      markFormSaved(form);
      setNotice(review.action === "accept" ? "Transfer approved. The move occurs on the effective date." : "Transfer request declined.");
      setReview(null); setNote(""); setAgreed(false); setClassId("");
      setTransfers(await load());
      if (review.action === "accept") onChanged();
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Could not review transfer."); }
    finally { setBusy(false); }
  }

  return (
    <CollapsibleSection className="setup-card"
      heading={<div className="setup-card-heading"><span>↗</span><div><h2>Incoming school transfers</h2><p>Review permanent moves to this school.</p></div></div>}
      label="incoming school transfers">
      {error ? <p className="onboarding-message onboarding-error" role="alert">{error}</p> : null}
      {notice ? <p className="onboarding-message onboarding-success" role="status">{notice}</p> : null}
      {transfers.length ? <ul className="people-record-list">{transfers.map((entry) => (
        <li key={entry.id}>
          <strong>{transferPersonName(entry)} · {entry.kind.toLowerCase()}</strong>
          <span>From {entry.sourceSchool.name}{entry.targetClass ? ` · ${entry.targetClass.grade.name} ${entry.targetClass.name}` : ""}</span>
          <small>{entry.reason}</small>
          <span>Effective {entry.effectiveAt?.slice(0, 10) ?? "Not set"}</span>
          {entry.agreementTerms ? <p>Agreement · {entry.agreementTerms}</p> : null}
          {entry.kind === "STUDENT" ? <small>{entry.guardianNotifiedAt ? "Family notice published" : "Family notice required"}</small> : null}
          {review?.id === entry.id ? (
            <form onSubmit={(event) => void submit(event)}>
              <p>{review.action === "accept" ? "Approval schedules the move for the effective date. A teacher will need new teaching assignments." : "Decline this transfer request."}</p>
              <label>Review note<textarea value={note} onChange={(event) => setNote(event.target.value)} minLength={8} maxLength={500} required rows={3} /></label>
              {review.action === "accept" && entry.kind === "STUDENT" ? <label>Receiving class
                <DropdownSelect value={classId} onValueChange={setClassId} required>
                  <option value="" disabled>Select class</option>
                  {classes.map((arm) => <option key={arm.id} value={arm.id}>{arm.grade.name} {arm.name} · {arm.campus.name} · {arm.academicYear.name}</option>)}
                </DropdownSelect>
              </label> : null}
              {review.action === "accept" ? <label><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} required /> I accept the transfer agreement for the receiving school.</label> : null}
              <button className="setup-button" disabled={busy || (review.action === "accept" && (!entry.agreementTerms || !entry.effectiveAt || (entry.kind === "STUDENT" && (!entry.guardianNotifiedAt || !classId))))} type="submit">Confirm {review.action}</button>
              <button className="people-inline-button" disabled={busy} onClick={() => { setReview(null); setNote(""); }} type="button">Cancel</button>
            </form>
          ) : (
            <div>
              <button className="people-inline-button" disabled={busy} onClick={() => { setReview({ id: entry.id, action: "accept" }); setNote(""); setAgreed(false); setClassId(""); }} type="button">Accept</button>
              <button className="people-inline-button" disabled={busy} onClick={() => { setReview({ id: entry.id, action: "reject" }); setNote(""); }} type="button">Decline</button>
            </div>
          )}
        </li>
      ))}</ul> : <p>No incoming transfers are waiting for review.</p>}
    </CollapsibleSection>
  );
}
