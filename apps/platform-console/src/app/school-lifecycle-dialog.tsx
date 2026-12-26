"use client";

import { useEffect, useRef, useState } from "react";

export function SchoolLifecycleDialog({
  schoolName,
  action,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  schoolName: string;
  action: "suspend" | "reactivate";
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const suspending = action === "suspend";

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      aria-labelledby="school-lifecycle-heading"
      className="console-lifecycle-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      ref={dialog}
    >
      <form onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim().length >= 8) onConfirm(reason.trim());
      }}>
        <span className="console-eyebrow">SCHOOL LIFECYCLE</span>
        <h2 id="school-lifecycle-heading">{suspending ? "Suspend" : "Reactivate"} {schoolName}?</h2>
        <p>{suspending
          ? "The school will disappear from the public directory and its workspace will become unavailable. School records are retained. Temporary cross-school teacher grants will be revoked."
          : "The school workspace will become available again. Its existing directory preference will apply. Revoked teacher grants must be created again."}</p>
        <label htmlFor="school-lifecycle-reason">Reason for {suspending ? "suspension" : "reactivation"}</label>
        <textarea
          autoFocus
          id="school-lifecycle-reason"
          maxLength={500}
          minLength={8}
          onChange={(event) => setReason(event.target.value)}
          required
          rows={4}
          value={reason}
        />
        <small>This reason is saved in the school’s activity history.</small>
        {error ? <p className="console-error" role="alert">{error}</p> : null}
        <div className="console-lifecycle-actions">
          <button disabled={busy} onClick={onCancel} type="button">Cancel</button>
          <button className={suspending ? "console-danger-action" : ""} disabled={busy || reason.trim().length < 8} type="submit">
            {busy ? "Saving…" : suspending ? "Suspend school" : "Reactivate school"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
