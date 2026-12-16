import Link from "next/link";
import { ThemeToggle } from "@smartschools/ui/theme-toggle";
import { programmes } from "./programmes-data";
import { TestimonialSection } from "./testimonial-section";
import { OfferingAccordion } from "./offering-accordion";

const pathways = [
  { number: "01", title: "Digital Explorers", age: "Ages 4–6", copy: "Play, stories and guided discovery build confidence and a joyful first relationship with technology." },
  { number: "02", title: "Junior Creators", age: "Ages 7–10", copy: "Young learners explore computational thinking and make their first digital projects." },
  { number: "03", title: "Young Innovators", age: "Ages 11–14", copy: "Teams turn ideas into working products through coding, robotics and collaborative problem solving." },
  { number: "04", title: "Future Engineers", age: "Ages 15–17", copy: "More advanced projects prepare teens for further study, entrepreneurship and technology careers." },
];

const experiences = [
  { mark: "01", title: "Coding & computational thinking", copy: "Move from patterns and visual coding to web development and text-based programming by building useful things." },
  { mark: "02", title: "Robotics & engineering", copy: "Bring software into the physical world with sensors, motors, electronics and hands-on challenges." },
  { mark: "03", title: "AI & responsible technology", copy: "Understand how AI works, use it thoughtfully, and create age-appropriate projects with it." },
  { mark: "04", title: "Design, innovation & enterprise", copy: "Find a real problem, shape an idea, prototype a solution and explain its value to others." },
];

const stories = [
  { tag: "Learning", title: "From curious questions to working projects", copy: "How a project-first approach helps learners make sense of new technology." },
  { tag: "Robotics", title: "What young people learn when they build a robot", copy: "Design, code, test and teamwork all come together in a hands-on challenge." },
  { tag: "Digital life", title: "Helping children use AI thoughtfully", copy: "A starting point for conversations about creativity, safety and responsible use." },
];

const showcase = [
  { label: "Robotics & engineering", style: "showcase-robot" },
  { label: "Creative coding", style: "showcase-code" },
  { label: "Ideas made visible", style: "showcase-design" },
  { label: "Build, test, improve", style: "showcase-build" },
];

const journey = ["Discover", "Understand", "Practice", "Build", "Improve", "Showcase", "Lead"];

const partnerSchools = [
  "American International School of Abuja", "The Regent School — Primary", "The Regent School — Secondary",
  "Whiteplains British School", "Raberto Schools International", "Premier International School",
  "Doveland High School (Wumba campus)", "Titsall Global Schools", "New Capital Schools",
  "Famaks International School", "Community Staff School Asokoro", "NAFOWA Secondary School",
  "Government Science Secondary School Maitama", "International Community School Abuja",
  "British International School — Jahi", "Lead British International School", "Glisten International Academy",
  "The Centagon International School", "MIENEBI International School", "The Hillside School",
  "Pacesetters Schools — Wuse", "Pacesetters Academy — Guzape", "Pacesetters College — Wuye",
  "Pacesetters School — Gwarinpa", "Royal Family Academy", "Brainyville International School",
  "Oaks & Acorns Montessori", "Funtaj International School",
];
const partnerRows = [partnerSchools.slice(0, 13), partnerSchools.slice(13)];

function Arrow() {
  return <span aria-hidden="true">↗</span>;
}

export const metadata = {
  title: "Young Innovators Tech Hub | SmartSchools",
  description: "Hands-on technology, robotics, coding and AI education for the next generation of African innovators.",
};

export default function YithPage() {
  return (
    <main className="yith-page">
      <header className="site-header yith-header">
        <div className="header-inner">
          <Link className="wordmark" href="/" aria-label="SmartSchools home">
            <span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span>
            <span>smart<span className="wordmark-strong">schools</span></span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            <Link href="/">SmartSchools</Link>
            <a href="#about">About YITH</a>
            <a href="#programmes">Programmes</a>
            <a href="#journey">Learning journey</a>
            <a href="#gallery">Gallery</a>
            <a href="#testimonials">Testimonials</a>
          </nav>
          <div className="header-actions">
            <ThemeToggle />
            <a className="button button-dark header-cta" href="#programmes">Explore YITH <Arrow /></a>
          </div>
        </div>
      </header>

      <section className="yith-hero">
        <div className="yith-hero-inner">
          <div className="yith-hero-copy">
            <div className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> Young Innovators Tech Hub</div>
            <h1>Young minds.<br /><span>Ideas in motion.</span></h1>
            <p className="yith-hero-intro">A hands-on technology and innovation academy helping children and teenagers create, build and solve real problems.</p>
            <p className="yith-hero-line">Technology is something to make, not just consume.</p>
            <div className="hero-actions">
              <a className="button button-lime" href="#programmes">Explore the programmes <span aria-hidden="true">→</span></a>
              <a className="text-link text-link-light" href="#about">Discover YITH <Arrow /></a>
            </div>
            <div className="yith-hero-note"><span className="note-line" /> Curiosity to capability. Ideas to impact.</div>
          </div>
          <div className="yith-hero-art" aria-label="The YITH learning journey from discovery to leadership">
            <div className="yith-hero-orbit yith-orbit-a" />
            <div className="yith-hero-orbit yith-orbit-b" />
            <div className="yith-art-center"><span>✳</span><strong>Make the<br />future tangible.</strong><small>YITH · LEARN BY BUILDING</small></div>
            <span className="yith-art-tag yith-tag-one">Robotics</span>
            <span className="yith-art-tag yith-tag-two">Creative coding</span>
            <span className="yith-art-tag yith-tag-three">Artificial intelligence</span>
            <span className="yith-art-tag yith-tag-four">Real world ideas</span>
            <i className="yith-art-node node-a" /><i className="yith-art-node node-b" /><i className="yith-art-node node-c" />
          </div>
          <div className="yith-hero-foot"><span>Technology · Creativity · Character</span><span>Built for Africa’s next generation</span></div>
        </div>
      </section>

      <section className="yith-proof" aria-label="YITH at a glance">
        <div className="yith-proof-inner">
          <div><strong>4</strong><span>learner pathways</span></div>
          <div><strong>8</strong><span>connected learning domains</span></div>
          <div><strong>1</strong><span>belief: every child can create</span></div>
          <div><strong>∞</strong><span>ideas worth exploring</span></div>
        </div>
      </section>

      <section className="yith-vision section-wrap" aria-labelledby="yith-vision-title">
        <div className="yith-vision-intro"><span className="eyebrow"><span className="eyebrow-dot" /> Why we’re here</span><h2 id="yith-vision-title">A future built by<br /><span>young innovators.</span></h2></div>
        <div className="yith-vision-grid">
          <article className="yith-vision-card yith-vision-statement" tabIndex={0}><span className="yith-vision-label">Our vision</span><span className="yith-vision-icon" aria-hidden="true">↗</span><p>To raise a generation of African innovators, engineers, entrepreneurs, and responsible digital citizens equipped for the opportunities of the AI era.</p></article>
          <article className="yith-vision-card yith-mission-card" tabIndex={0}><span className="yith-vision-label">Our mission</span><span className="yith-vision-icon" aria-hidden="true">✳</span><p>To provide children with practical technology education that combines:</p><ul><li>Innovation</li><li>Leadership</li><li>Discipline</li><li>Creativity</li><li>Entrepreneurship</li><li>Community impact</li></ul></article>
        </div>
      </section>

      <section className="yith-school-partners" id="school-partners" aria-labelledby="yith-partners-title">
        <div className="section-wrap">
          <div className="yith-school-partners-heading">
            <div>
              <span className="eyebrow"><span className="eyebrow-dot" /> School partnerships · Abuja</span>
              <h2 id="yith-partners-title">Better tech learning,<br /><span>built with schools.</span></h2>
            </div>
            <p>We work alongside school communities to bring practical technology education into the classroom, with programmes shaped around each school’s learners and goals.</p>
          </div>
          <div className="yith-partner-feature">
            <div className="yith-partner-mark" aria-hidden="true">✳</div>
            <div className="yith-partner-copy">
              <span className="yith-partner-kicker">A growing community in Abuja</span>
              <h3>Funtaj International School <span>and fellow school partners</span></h3>
              <p>From coding and robotics clubs to hands-on STEM projects, we help schools create more opportunities for students to explore, build and share their ideas.</p>
            </div>
            <div className="yith-partner-location"><span aria-hidden="true">⌖</span> Abuja, Nigeria</div>
          </div>
          <section className="yith-partner-trust" aria-label="Trusted by our school partners">
            <span className="yith-partner-trust-label">Trusted by school partners</span>
            <div className="yith-partner-marquee">
              {partnerRows.map((row, rowIndex) => <div className={`yith-partner-track partner-track-${rowIndex + 1}`} key={rowIndex}>
                <ul aria-label={rowIndex === 0 ? "Abuja partner schools" : undefined}>
                  {row.map((school) => <li key={school}><span aria-hidden="true">✳</span>{school}</li>)}
                </ul>
                <ul aria-hidden="true">
                  {row.map((school) => <li key={school}><span aria-hidden="true">✳</span>{school}</li>)}
                </ul>
              </div>)}
            </div>
          </section>
          <div className="yith-partner-bottom">
            <span>One partnership, tailored to your school</span>
            <Link className="text-link" href="/schools">Explore a school partnership <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </section>

      <section className="yith-intro section-wrap" id="about">
        <div className="yith-intro-heading">
          <span className="eyebrow"><span className="eyebrow-dot" /> The opportunity</span>
          <h2>From using technology<br />to <span>shaping what it can do.</span></h2>
        </div>
        <div className="yith-intro-copy">
          <p>Artificial intelligence, robotics and digital tools are changing how we live and work. YITH gives young people a safe, structured place to understand these technologies and put them to work on ideas of their own.</p>
          <p>Through practical projects, learners grow their creativity, confidence and capacity to solve problems that matter to their communities.</p>
          <a className="text-link" href="#learning">What learners explore <span aria-hidden="true">→</span></a>
        </div>
      </section>

      <section className="yith-offerings section-wrap" id="yith-programmes">
        <div className="yith-offerings-heading"><div><span className="eyebrow"><span className="eyebrow-dot" /> Our programmes</span><h2>More ways to<br /><span>learn and make.</span></h2></div><p>From school clubs and competitions to educator support and holiday bootcamps, YITH creates practical ways to bring technology learning to life.</p></div>
        <OfferingAccordion />
      </section>

      <section className="yith-pathways" id="pathways">
        <div className="section-wrap">
          <div className="yith-section-heading">
            <div><span className="eyebrow"><span className="eyebrow-dot" /> A pathway for every stage</span><h2>Grow into the next<br /><span>generation of builders.</span></h2></div>
            <p>Learning develops with each student. Progress is shaped by demonstrated skills, curiosity and growing confidence.</p>
          </div>
          <div className="yith-pathway-grid">
            {pathways.map((path) => <article className="yith-pathway-card" key={path.number}>
              <div className="yith-card-top"><span>{path.number}</span><span className="yith-age">{path.age}</span></div>
              <div className="yith-pathway-icon" aria-hidden="true">✳</div>
              <h3>{path.title}</h3><p>{path.copy}</p>
              <a href="#learning" aria-label={`Explore ${path.title}`}>Explore this pathway <span aria-hidden="true">→</span></a>
            </article>)}
          </div>
        </div>
      </section>

      <section className="yith-programmes section-wrap" id="programmes">
        <div className="yith-section-heading">
          <div><span className="eyebrow"><span className="eyebrow-dot" /> Explore the programme list</span><h2>A few skills<br /><span>to get started.</span></h2></div>
          <p>From first steps in coding to robotics, design and emerging technology, there are many ways to start building.</p>
        </div>
          <div className="yith-programme-grid">
          {programmes.slice(0, 6).map((programme, index) => <article className={`yith-programme-card programme-tone-${index % 5}`} key={programme.title}>
            <div className="yith-programme-visual" aria-hidden="true"><span>{String(index + 1).padStart(2, "0")}</span><b>{programme.title}</b><i>✳</i></div>
            <div className="yith-programme-copy"><span className="yith-programme-category">{programme.category}</span><h3>{programme.title}</h3><p>{programme.copy}</p></div>
          </article>)}
        </div>
        <div className="yith-programmes-more"><span>Showing 6 of {programmes.length} skill programmes</span><Link className="button button-dark" href="/yith/programmes">See more programmes <span aria-hidden="true">→</span></Link></div>
      </section>

      <section className="yith-learning section-wrap" id="learning">
        <div className="yith-learning-intro">
          <span className="eyebrow"><span className="eyebrow-dot" /> What we explore</span>
          <h2>Ideas become<br /><span>real things.</span></h2>
          <p>Tools may change. The ability to think, create, test and communicate stays with a learner for life.</p>
          <a className="text-link" href="#journey">See how learning works <span aria-hidden="true">→</span></a>
        </div>
        <div className="yith-experience-grid">
          {experiences.map((item) => <article className="yith-experience-card" key={item.mark} tabIndex={0}>
            <span className="yith-experience-mark">{item.mark}</span><h3>{item.title}</h3><p>{item.copy}</p>
          </article>)}
        </div>
      </section>

      <section className="yith-journey" id="journey">
        <div className="section-wrap yith-journey-inner">
          <div className="yith-journey-copy"><span className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> The YITH learning cycle</span><h2>Learn it.<br /><span>Make it matter.</span></h2><p>Every learner moves through a cycle of discovery, practice and creation. They test ideas, learn from feedback and share what they have made.</p></div>
          <div className="yith-journey-steps" aria-label="YITH learning stages">
            {journey.map((step, index) => <div className="yith-journey-step" key={step}><span>{String(index + 1).padStart(2, "0")}</span><strong>{step}</strong></div>)}
          </div>
        </div>
      </section>

      <section className="yith-principles section-wrap">
        <div className="yith-section-heading">
          <div><span className="eyebrow"><span className="eyebrow-dot" /> How we teach</span><h2>Learning with<br /><span>purpose and care.</span></h2></div>
          <p>We believe every child deserves the chance to imagine, design, build and improve technology that makes a difference.</p>
        </div>
        <div className="yith-principles-grid">
          <div><span>01</span><h3>Hands-on</h3><p>Children learn by making, experimenting and trying again.</p></div>
          <div><span>02</span><h3>Age-aware</h3><p>Each challenge meets students where they are and invites them further.</p></div>
          <div><span>03</span><h3>Responsible</h3><p>Digital citizenship, safety and ethical choices are part of the work.</p></div>
          <div><span>04</span><h3>Community-minded</h3><p>Ideas connect to real needs and the places learners call home.</p></div>
        </div>
      </section>

      <section className="yith-stories" id="stories">
        <div className="section-wrap">
          <div className="yith-editorial-heading"><div><span className="eyebrow"><span className="eyebrow-dot" /> Ideas, updates & stories</span><h2>Notes from the<br /><span>world of young innovators.</span></h2></div><a className="text-link" href="#programmes">Explore programmes <span aria-hidden="true">→</span></a></div>
          <div className="yith-story-grid">{stories.map((story, index) => <article className={`yith-story-card story-tone-${index + 1}`} key={story.title}><div className="yith-story-art" aria-hidden="true"><span>{story.tag}</span><b>{["MAKE", "TEST", "IMAGINE"][index]}</b><i>✳</i></div><div className="yith-story-copy"><span>{story.tag} · YITH JOURNAL</span><h3>{story.title}</h3><p>{story.copy}</p><a href="#learning">Read story <span aria-hidden="true">→</span></a></div></article>)}</div>
        </div>
      </section>

      <section className="yith-gallery section-wrap" id="gallery">
        <div className="yith-gallery-heading"><div><span className="eyebrow"><span className="eyebrow-dot" /> YITH in action</span><h2>Imagine it.<br /><span>Build it. Share it.</span></h2></div><p>Learning comes alive when students turn an idea into something they can show, explain and improve.</p></div>
        <div className="yith-showcase-grid">{showcase.map((item, index) => <div className={`yith-showcase-tile ${item.style}`} key={item.label} role="img" aria-label={`Demo gallery image: ${item.label}`}><div className="showcase-shape" aria-hidden="true"><span>{["⚙", "{ }", "◈", "↗"][index]}</span></div><strong>{item.label}</strong><small>DEMO GALLERY IMAGE</small></div>)}</div>
      </section>

      <TestimonialSection />

      <section className="yith-community" id="community">
        <div className="section-wrap">
          <div className="yith-community-heading"><span className="eyebrow"><span className="eyebrow-dot" /> A shared learning community</span><h2>Growing takes<br /><span>a whole community.</span></h2><p>YITH brings learners, families and schools into the learning journey, with room to share progress and celebrate what students make.</p></div>
          <div className="yith-community-grid">
            <article><span>01 · LEARNERS</span><div className="community-mark">✳</div><h3>Make work worth sharing</h3><p>Build a portfolio of projects, reflect on feedback and grow confidence by showing what you can do.</p></article>
            <article><span>02 · FAMILIES</span><div className="community-mark">◎</div><h3>Stay part of the journey</h3><p>See what your learner is exploring and encourage curiosity beyond the classroom.</p></article>
            <article><span>03 · SCHOOLS</span><div className="community-mark">⌂</div><h3>Bring making into learning</h3><p>Connect practical technology experiences to school communities and real-world challenges.</p></article>
          </div>
        </div>
      </section>

      <section className="yith-closing">
        <div className="section-wrap yith-closing-inner">
          <div><span className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> Their future starts with a first idea</span><h2>Let’s help young<br /><span>innovators get building.</span></h2><p>Explore YITH and find a starting point for your learner, school or community.</p></div>
          <div className="yith-closing-actions"><a className="button button-lime" href="https://young-innovate-space.lovable.app/" target="_blank" rel="noreferrer">Visit YITH <Arrow /></a><Link className="button yith-outline-button" href="/schools">For schools <Arrow /></Link></div>
        </div>
      </section>

      <footer className="site-footer yith-footer">
        <div className="footer-main section-wrap">
          <div className="footer-brand"><Link className="wordmark" href="/" aria-label="SmartSchools home"><span className="brand-symbol" aria-hidden="true"><span /><span /><span /><span /></span><span>smart<span className="wordmark-strong">schools</span></span></Link><p>Technology education for young people ready to shape what comes next.</p></div>
          <div className="footer-links"><span>Young Innovators Tech Hub</span><a href="#about">About YITH</a><a href="#programmes">Learner pathways</a><a href="#learning">What we explore</a></div>
          <div className="footer-links"><span>SmartSchools</span><Link href="/">The platform</Link><Link href="/schools">For schools</Link><Link href="/pricing">Pricing</Link></div>
        </div>
        <div className="footer-bottom section-wrap"><span>© 2026 SmartSchools</span><span>Young innovators, building a brighter future.</span></div>
      </footer>
    </main>
  );
}
