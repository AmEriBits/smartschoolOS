"use client";

import { useEffect, useState } from "react";

const demoTestimonials = [
  {
    quote: "My child comes home excited to explain what they built and what they want to try next. The projects make technology feel real.",
    name: "YITH parent",
    context: "Family perspective · Demo testimonial",
    initials: "YP",
  },
  {
    quote: "The best part is seeing learners test an idea, make a few changes, and proudly show the result to their classmates.",
    name: "YITH mentor",
    context: "Learning mentor · Demo testimonial",
    initials: "YM",
  },
  {
    quote: "A practical technology programme gives students a place to be curious, collaborate, and create solutions of their own.",
    name: "School partner",
    context: "School community · Demo testimonial",
    initials: "SP",
  },
];

function wrapIndex(index: number) {
  return (index + demoTestimonials.length) % demoTestimonials.length;
}

export function TestimonialSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActiveIndex((current) => wrapIndex(current + 1)), 4800);
    return () => window.clearInterval(timer);
  }, [paused]);

  const move = (direction: number) => setActiveIndex((current) => wrapIndex(current + direction));

  return (
    <section className="yith-testimonials" id="testimonials" aria-labelledby="yith-testimonials-title">
      <div className="section-wrap">
        <div className="yith-testimonials-heading">
          <div><span className="eyebrow"><span className="eyebrow-dot" /> The YITH community</span><h2 id="yith-testimonials-title">Learning is better<br /><span>when we build together.</span></h2></div>
          <p>Demo write-ups for the page preview. These sample reflections can be replaced with approved learner, family and school testimonials.</p>
        </div>
        <div className="yith-testimonial-carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }}>
          <div className="yith-testimonial-stage" aria-live="polite" aria-atomic="true">
            {[-1, 0, 1].map((offset) => {
              const item = demoTestimonials[wrapIndex(activeIndex + offset)];
              const position = offset === 0 ? "center" : offset < 0 ? "left" : "right";
              return <article className={`yith-testimonial-card testimonial-${position}`} key={item.name}>
                <span className="yith-demo-label">Demo testimonial</span>
                <span className="yith-quote-mark" aria-hidden="true">“</span>
                <blockquote>{item.quote}</blockquote>
                <div className="yith-testimonial-person"><span className="yith-testimonial-avatar" aria-hidden="true">{item.initials}</span><span><strong>{item.name}</strong><small>{item.context}</small></span></div>
              </article>;
            })}
          </div>
          <div className="yith-testimonial-controls">
            <button type="button" onClick={() => move(-1)} aria-label="Previous testimonial">←</button>
            <div className="yith-testimonial-dots" aria-label={`Testimonial ${activeIndex + 1} of ${demoTestimonials.length}`}>
              {demoTestimonials.map((item, index) => <button type="button" key={item.name} className={index === activeIndex ? "is-active" : ""} aria-label={`Show testimonial ${index + 1}`} aria-current={index === activeIndex ? "true" : undefined} onClick={() => setActiveIndex(index)} />)}
            </div>
            <button type="button" onClick={() => move(1)} aria-label="Next testimonial">→</button>
          </div>
        </div>
      </div>
    </section>
  );
}
