"use client";

import { useEffect, useState } from "react";

const words = ["community", "family", "home"];

export function SchoolCommunityHeadline() {
  const [wordIndex, setWordIndex] = useState(0);
  const [visibleWord, setVisibleWord] = useState(words[0]);
  const [deleting, setDeleting] = useState(false);
  const [motionEnabled, setMotionEnabled] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setMotionEnabled(!preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (!motionEnabled) return;

    const currentWord = words[wordIndex] ?? words[0];
    if (!deleting && visibleWord === currentWord) {
      const timeout = window.setTimeout(() => setDeleting(true), 2200);
      return () => window.clearTimeout(timeout);
    }
    if (deleting && visibleWord.length === 0) {
      const timeout = window.setTimeout(() => {
        setDeleting(false);
        setWordIndex((index) => (index + 1) % words.length);
      }, 0);
      return () => window.clearTimeout(timeout);
    }

    const timeout = window.setTimeout(() => {
      setVisibleWord(
        deleting
          ? visibleWord.slice(0, -1)
          : currentWord.slice(0, visibleWord.length + 1),
      );
    }, deleting ? 58 : 92);
    return () => window.clearTimeout(timeout);
  }, [deleting, motionEnabled, visibleWord, wordIndex]);

  return (
    <h1 aria-label="Find your school community">
      <span aria-hidden="true">
        Find your<br />
        <span className="school-entry-headline-line">
          school{" "}
          <span className="school-entry-highlight" key={visibleWord}>
            {visibleWord}
            {motionEnabled ? <span aria-hidden="true" className="school-entry-caret" /> : null}
          </span>.
        </span>
      </span>
    </h1>
  );
}
