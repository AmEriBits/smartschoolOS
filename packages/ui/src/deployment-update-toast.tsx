"use client";

import { useEffect, useState } from "react";

type DeploymentVersionResponse = { version: string };

function isDeploymentVersionResponse(value: unknown): value is DeploymentVersionResponse {
  return typeof value === "object" &&
    value !== null &&
    "version" in value &&
    typeof value.version === "string";
}

export function DeploymentUpdateToast({ initialVersion }: { initialVersion: string }) {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    let requestPending = false;
    const checkVersion = async () => {
      if (requestPending || document.visibilityState === "hidden") return;
      requestPending = true;
      try {
        const response = await fetch("/api/app-version", { cache: "no-store" });
        if (!response.ok) throw new Error(`Version check failed (${response.status}).`);
        const payload: unknown = await response.json();
        if (!isDeploymentVersionResponse(payload)) {
          throw new Error("Version check returned an invalid response.");
        }
        if (active && payload.version !== initialVersion) setUpdateAvailable(true);
      } catch (error) {
        console.error("Could not check for a SmartSchools update.", error);
      } finally {
        requestPending = false;
      }
    };
    const checkWhenVisible = () => {
      if (document.visibilityState === "visible") void checkVersion();
    };

    void checkVersion();
    const intervalId = window.setInterval(() => void checkVersion(), 60_000);
    document.addEventListener("visibilitychange", checkWhenVisible);
    window.addEventListener("focus", checkWhenVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", checkWhenVisible);
      window.removeEventListener("focus", checkWhenVisible);
    };
  }, [initialVersion]);

  if (!updateAvailable || dismissed) return null;

  return (
    <aside className="ss-update-toast" role="status" aria-live="polite">
      <p className="ss-update-toast-message">A new version of SmartSchools is available.</p>
      <div className="ss-update-toast-actions">
        <button className="ss-update-toast-dismiss" onClick={() => setDismissed(true)} type="button">
          Dismiss
        </button>
        <button className="ss-update-toast-button" onClick={() => window.location.reload()} type="button">
          Update now
        </button>
      </div>
    </aside>
  );
}
