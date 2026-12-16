"use client";

import { useState } from "react";
import { yithOfferings } from "./programmes-data";

const icons = ["⌘", "◉", "↗", "✳"];

export function OfferingAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="yith-offerings-grid">
      {yithOfferings.map((offering, index) => {
        const isOpen = openIndex === index;
        const panelId = `yith-offering-panel-${index + 1}`;
        return (
          <article className={`yith-offering-card offering-tone-${index % 4}${isOpen ? " is-open" : ""}`} key={offering.title}>
            <button className="yith-offering-trigger" type="button" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setOpenIndex(isOpen ? null : index)}>
              <span className="yith-offering-icon" aria-hidden="true">{icons[index % icons.length]}</span>
              <span className="yith-offering-title">{offering.title}</span>
              <span className="yith-offering-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <span className="yith-offering-toggle" aria-hidden="true">{isOpen ? "−" : "+"}</span>
            </button>
            <div className="yith-offering-panel" id={panelId} aria-hidden={!isOpen}>
              <div className="yith-offering-panel-inner"><p>{offering.copy}</p></div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
