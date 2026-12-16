import Link from "next/link";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { programmes } from "../programmes-data";

export const metadata = {
  title: "YITH Programmes | SmartSchools",
  description: "Explore the full list of Young Innovators Tech Hub skill programmes.",
};

export default function YithProgrammesPage() {
  return (
    <main className="yith-page yith-programmes-page">
      <header className="site-header yith-header">
        <div className="header-inner">
          <Link className="wordmark" href="/" aria-label="SmartSchools home">
            <span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span>
            <span>smart<span className="wordmark-strong">schools</span></span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            <Link href="/yith">YITH home</Link>
            <Link href="/yith#pathways">Learner pathways</Link>
            <Link href="/yith#yith-programmes">YITH initiatives</Link>
          </nav>
          <div className="header-actions">
            <ThemeToggle />
            <Link className="button button-dark header-cta" href="/yith">Back to YITH</Link>
          </div>
        </div>
      </header>
      <section className="yith-programmes-page-hero">
        <div className="section-wrap">
          <span className="eyebrow"><span className="eyebrow-dot" /> Young Innovators Tech Hub</span>
          <h1>Explore our<br /><span>skill programmes.</span></h1>
          <p>Choose a place to begin. Explore coding, robotics, design and digital skills through projects that make learning practical.</p>
          <Link className="text-link" href="/yith#programmes">Back to featured programmes <span aria-hidden="true">←</span></Link>
        </div>
      </section>
      <section className="yith-programmes yith-programmes-full section-wrap" id="programmes">
        <div className="yith-programme-grid">
          {programmes.map((programme, index) => <article className={`yith-programme-card programme-tone-${index % 5}`} key={programme.title}>
            <div className="yith-programme-visual" aria-hidden="true"><span>{String(index + 1).padStart(2, "0")}</span><b>{programme.title}</b><i>✳</i></div>
            <div className="yith-programme-copy"><span className="yith-programme-category">{programme.category}</span><h2>{programme.title}</h2><p>{programme.copy}</p></div>
          </article>)}
        </div>
      </section>
      <section className="yith-programmes-page-bottom">
        <div className="section-wrap"><p>Not sure where to start? Explore the learner pathways and find a place that fits.</p><Link className="button button-lime" href="/yith#pathways">Explore learner pathways <span aria-hidden="true">→</span></Link></div>
      </section>
      <footer className="site-footer yith-footer">
        <div className="footer-main section-wrap">
          <div className="footer-brand"><Link className="wordmark" href="/" aria-label="SmartSchools home"><span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span><span>smart<span className="wordmark-strong">schools</span></span></Link><p>Technology education for young people ready to shape what comes next.</p></div>
          <div className="footer-links"><span>Young Innovators Tech Hub</span><Link href="/yith">About YITH</Link><Link href="/yith#pathways">Learner pathways</Link></div>
          <div className="footer-links"><span>SmartSchools</span><Link href="/">The platform</Link><Link href="/schools">For schools</Link><Link href="/pricing">Pricing</Link></div>
        </div>
        <div className="footer-bottom section-wrap"><span>© 2026 SmartSchools</span><span>Young innovators, building a brighter future.</span></div>
      </footer>
    </main>
  );
}
