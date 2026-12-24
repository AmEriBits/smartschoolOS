type LoadingScreenProps = {
  title?: string;
  message?: string;
  compact?: boolean;
};

export function LoadingScreen({
  title = "Loading SmartSchools",
  message = "Preparing your workspace…",
  compact = false,
}: LoadingScreenProps) {
  return (
    <main className={compact ? "ss-loading ss-loading-compact" : "ss-loading"} role="status" aria-live="polite">
      <section className="ss-loading-card" aria-label={title}>
        <div className="ss-loading-brand">
          <span className="brand-symbol ss-loading-mark" aria-hidden="true" />
          <span className="ss-loading-wordmark">smart<span>schools</span></span>
        </div>
        <div className="ss-loading-orbit" aria-hidden="true">
          <span className="ss-loading-ring" />
          <span className="ss-loading-core" />
        </div>
        <h1>{title}</h1>
        <p>{message}</p>
        <div className="ss-loading-progress" aria-hidden="true">
          <span />
        </div>
      </section>
    </main>
  );
}
