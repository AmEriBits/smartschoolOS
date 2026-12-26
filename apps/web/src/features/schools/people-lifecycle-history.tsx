"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Entry = { id: string; title: string; detail: string; date: string; status: string; category: string };
type Transfer = { id: string; kind: string; status: string; createdAt: string; effectiveAt: string | null; executedAt: string | null;
  sourceSchool: { name: string }; targetSchool: { name: string }; sourceStudent: { firstName: string; lastName: string } | null; sourceTeacher: { email: string } | null };
type Placement = { id: string; kind: string; status: string; createdAt: string; cancelledAt: string | null; teacher?: { email: string } };
type Discipline = { id: string; kind: string; suspendedAt: string; reviewedAt: string | null; reviewOutcome: string | null; student: { firstName: string; lastName: string } };

type ClassHistory = { id: string; name: string; className: string; date: string };
export function PeopleLifecycleHistory({ slug, token, classHistory }: { slug: string; token: string; classHistory: ClassHistory[] }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    const base = `/schools/${encodeURIComponent(slug)}`;
    const options = { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" as const };
    void Promise.all([
      apiRequest<Transfer[]>(`${base}/transfer-history`, options),
      apiRequest<Placement[]>(`${base}/teacher-placement-history`, options),
      apiRequest<Discipline[]>(`${base}/discipline/cases`, options),
    ]).then(([transfers, placements, cases]) => {
      if (!active) return;
      const result: Entry[] = [
        ...transfers.map((t) => ({ id: `transfer-${t.id}`, category: "Transfers", title: t.sourceStudent ? `${t.sourceStudent.firstName} ${t.sourceStudent.lastName}` : t.sourceTeacher?.email ?? "Teacher",
          detail: `${t.sourceSchool.name} → ${t.targetSchool.name}`, date: t.effectiveAt ?? t.createdAt, status: t.executedAt ? "Completed" : t.status })),
        ...placements.map((p) => ({ id: `placement-${p.id}`, category: "Teaching", title: p.teacher?.email ?? "Teacher",
          detail: p.kind === "SHARED" ? "Shared placement" : "Temporary placement", date: p.createdAt, status: p.cancelledAt ? "Cancelled" : p.status })),
        ...cases.map((c) => ({ id: `case-${c.id}`, category: "Discipline", title: `${c.student.firstName} ${c.student.lastName}`,
          detail: c.kind.toLowerCase(), date: c.suspendedAt, status: c.reviewOutcome ?? (c.reviewedAt ? "Reviewed" : "Recorded") })),
      ];
      setEntries(result.sort((a, b) => b.date.localeCompare(a.date))); setError("");
    }).catch((issue: unknown) => { if (active) setError(issue instanceof Error ? issue.message : "Could not load history."); });
    return () => { active = false; };
  }, [slug, token, reload]);
  const combined = entries ? [...entries, ...classHistory.map((row) => ({
    id: `class-${row.id}`, title: row.name, detail: row.className, date: row.date, status: "Ended", category: "Transfers",
  }))].sort((a, b) => b.date.localeCompare(a.date)) : null;
  const visible = combined?.filter((entry) => filter === "ALL" || entry.category === filter);
  return <section className="setup-card people-lifecycle-history">
    <div className="setup-card-heading"><span>↺</span><div><h3>Lifecycle history</h3><p>Recent class and school transfers, teaching placements and discipline cases.</p></div></div>
    <div className="people-lifecycle-filters" aria-label="Filter history">
      {["ALL", "Transfers", "Teaching", "Discipline"].map((value) => <button key={value} type="button" aria-pressed={filter === value}
        onClick={() => setFilter(value)}>{value === "ALL" ? "All activity" : value}</button>)}
      <button type="button" onClick={() => setReload((value) => value + 1)}>Refresh</button>
    </div>
    {error ? <p role="alert">{error}</p> : null}
    {!entries && !error ? <p>Loading history…</p> : null}
    {visible?.length ? <ul className="people-record-list">{visible.map((entry) => <li key={entry.id}>
      <div><strong>{entry.title}</strong><p>{entry.category} · {entry.detail}</p></div>
      <span>{entry.status} · {new Date(entry.date).toLocaleDateString()}</span>
    </li>)}</ul> : entries ? <p>No matching activity.</p> : null}
  </section>;
}
