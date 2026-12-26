"use client";

import { useState, type ReactNode } from "react";

const sections = [
  { id: "movement", label: "Student & school transfers", description: "Move people between classes, campuses and schools." },
  { id: "teaching", label: "Teaching placements", description: "Assign teachers and review incoming placements." },
  { id: "discipline", label: "Discipline", description: "Record decisions, review appeals and reinstate students." },
  { id: "communications", label: "Family communications", description: "Review family replies and message receipts." },
  { id: "history", label: "History", description: "Browse transfers, placements and discipline decisions." },
] as const;

type Section = (typeof sections)[number]["id"];

export function PeopleLifecycle({ panels }: { panels: Record<Section, ReactNode> }) {
  const [selected, setSelected] = useState<Section>("movement");
  const [visited, setVisited] = useState<Section[]>(["movement"]);
  return <section className="people-lifecycle" aria-label="People lifecycle">
    <header className="people-lifecycle-heading">
      <div><p className="setup-eyebrow">SCHOOL MANAGEMENT</p><h2>People lifecycle</h2></div>
      <p>Manage movement, decisions and family responses from one workspace.</p>
    </header>
    <nav className="people-lifecycle-nav" aria-label="People lifecycle sections">
      {sections.map((section) => <button key={section.id} type="button" aria-current={selected === section.id ? "page" : undefined}
        onClick={() => { setSelected(section.id); setVisited((previous) => previous.includes(section.id) ? previous : [...previous, section.id]); }}>
        {section.label}
      </button>)}
    </nav>
    <p className="people-lifecycle-description">{sections.find((section) => section.id === selected)?.description}</p>
    {sections.filter((section) => visited.includes(section.id)).map((section) => <div key={section.id} hidden={selected !== section.id}>
      <div className="people-lifecycle-panel">{panels[section.id]}</div>
    </div>)}
  </section>;
}
