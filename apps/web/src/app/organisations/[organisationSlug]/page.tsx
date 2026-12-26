import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { OrganisationSchoolsManager } from "@/features/organisations/organisation-schools-manager";

type Props = { params: Promise<{ organisationSlug: string }> };

export const metadata = {
  title: "Manage organisation | SmartSchools",
  description: "Manage your organisation’s schools and campuses.",
};

async function OrganisationWorkspace({ params }: Props) {
  const { organisationSlug } = await params;
  return <OrganisationSchoolsManager organisationSlug={organisationSlug} />;
}

export default function OrganisationPage({ params }: Props) {
  return (
    <main className="organisation-management-page">
      <header className="portal-page-header">
        <div className="header-inner">
          <Link className="wordmark" href="/" aria-label="SmartSchools home">
            <span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span>
            <span>smart<span className="wordmark-strong">schools</span></span>
          </Link>
          <div className="header-actions">
            <ThemeToggle />
            <Link className="text-link" href="/schools/new">School onboarding <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </header>
      <section className="organisation-management-main">
        <span className="eyebrow"><span className="eyebrow-dot" /> Organisation workspace</span>
        <h1>Schools in your organisation.</h1>
        <p className="organisation-management-intro">
          See your organisation’s schools and campuses. Add campuses directly or submit a separate school for platform review.
        </p>
        <Suspense fallback={<div className="organisation-management-card" role="status">Loading your organisation workspace…</div>}>
          <OrganisationWorkspace params={params} />
        </Suspense>
      </section>
    </main>
  );
}
