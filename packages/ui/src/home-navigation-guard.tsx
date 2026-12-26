"use client";

import { useEffect, useRef, useState } from "react";

export function markFormSaved(form: HTMLFormElement | null | undefined) {
  form?.dispatchEvent(new CustomEvent("smartschools:form-saved", { bubbles: true }));
}

export function markFormSaveFailed(form: HTMLFormElement | null | undefined) {
  form?.dispatchEvent(new CustomEvent("smartschools:form-save-failed", { bubbles: true }));
}

export function HomeNavigationGuard({ homeUrl = "/" }: { homeUrl?: string }) {
  const dirty = useRef(new Set<HTMLFormElement>());
  const pending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [forms, setForms] = useState<HTMLFormElement[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const current = dirty.current;
    function prune() {
      for (const form of current) if (!form.isConnected) current.delete(form);
      return [...current];
    }
    function edited(event: Event) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const form = target.closest("form");
      if (form) current.add(form);
    }
    function saved(event: Event) {
      if (!(event.target instanceof HTMLFormElement)) return;
      current.delete(event.target);
      if (pending.current) {
        const remaining = prune();
        setSaving(false);
        if (!remaining.length) {
          pending.current = false;
          window.location.assign(homeUrl);
        } else {
          setForms(remaining);
          dialog.current?.showModal();
        }
      }
    }
    function failed() {
      pending.current = false;
      setSaving(false);
    }
    function click(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.getAttribute("aria-label") !== "SmartSchools home") return;
      const remaining = prune();
      if (!remaining.length) {
        if (link.href !== new URL(homeUrl, window.location.href).href) {
          event.preventDefault();
          event.stopPropagation();
          window.location.assign(homeUrl);
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      pending.current = false;
      setSaving(false);
      setForms(remaining);
      dialog.current?.showModal();
    }
    function unload(event: BeforeUnloadEvent) {
      if (prune().length) { event.preventDefault(); event.returnValue = ""; }
    }
    document.addEventListener("input", edited, true);
    document.addEventListener("change", edited, true);
    document.addEventListener("smartschools:form-edited", edited);
    document.addEventListener("smartschools:form-saved", saved);
    document.addEventListener("smartschools:form-save-failed", failed);
    document.addEventListener("reset", saved);
    document.addEventListener("click", click, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("input", edited, true);
      document.removeEventListener("change", edited, true);
      document.removeEventListener("smartschools:form-edited", edited);
      document.removeEventListener("smartschools:form-saved", saved);
      document.removeEventListener("smartschools:form-save-failed", failed);
      document.removeEventListener("reset", saved);
      document.removeEventListener("click", click, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, [homeUrl]);

  function stay() {
    pending.current = false;
    setSaving(false);
    dialog.current?.close();
  }
  function save() {
    const form = forms[0];
    if (!form?.isConnected) { stay(); return; }
    const button = form.querySelector<HTMLButtonElement>("[data-home-save]");
    if (!button || button.disabled) {
      stay();
      form.scrollIntoView({ block: "center", behavior: "smooth" });
      form.querySelector<HTMLElement>("input, textarea, select, button")?.focus();
      return;
    }
    pending.current = true;
    setSaving(true);
    dialog.current?.close();
    button.click();
  }
  return <dialog ref={dialog} className="home-navigation-dialog" onCancel={() => { pending.current = false; setSaving(false); }}>
    <h2>Leave this page?</h2>
    <p>You have unsaved work. Save it before going to the SmartSchools home page.</p>
    <div className="home-navigation-actions">
      <button type="button" onClick={stay}>Cancel</button>
      <button type="button" onClick={() => {
        pending.current = false;
        dirty.current.clear();
        dialog.current?.close();
        window.location.assign(homeUrl);
      }}>Leave without saving</button>
      <button type="button" disabled={saving} onClick={save}>
        {forms[0]?.querySelector("[data-home-save]") ? "Save and go home" : "Return to form to save"}
      </button>
    </div>
  </dialog>;
}
