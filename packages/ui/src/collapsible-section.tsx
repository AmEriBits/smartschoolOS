"use client";

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";

const mobileQuery = "(max-width: 720px)";

function subscribeToMobileQuery(onChange: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getMobileQuerySnapshot() {
  return window.matchMedia(mobileQuery).matches;
}

function getServerMobileQuerySnapshot() {
  return false;
}

type CollapsibleSectionProps = {
  label: string;
  heading: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  mobileCollapsed?: boolean;
};

export function CollapsibleSection({
  label,
  heading,
  children,
  className = "",
  id,
  mobileCollapsed = true,
}: CollapsibleSectionProps) {
  const contentId = useId();
  const isMobile = useSyncExternalStore(
    subscribeToMobileQuery,
    getMobileQuerySnapshot,
    getServerMobileQuerySnapshot,
  );
  const [expandedOverride, setExpandedOverride] = useState<boolean | null>(null);
  const expanded = expandedOverride ?? !(mobileCollapsed && isMobile);

  return (
    <section className={`ss-collapsible ${className}`.trim()} id={id}>
      <div className="ss-collapsible-header">
        <div className="ss-collapsible-heading">{heading}</div>
        <button
          aria-controls={contentId}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${label}`}
          className="ss-collapsible-toggle"
          onClick={() => setExpandedOverride(!expanded)}
          type="button"
        >
          <svg
            aria-hidden="true"
            className={`ss-collapsible-toggle-icon${expanded ? " is-expanded" : ""}`}
            viewBox="0 0 24 24"
          >
            <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
          </svg>
        </button>
      </div>
      <div className="ss-collapsible-content" hidden={!expanded} id={contentId}>
        {children}
      </div>
    </section>
  );
}
