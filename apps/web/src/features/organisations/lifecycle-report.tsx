"use client";

import { useState } from "react";
import { CollapsibleSection } from "@smartschools/ui/collapsible-section";
import { apiRequest } from "@/lib/api";

type Row = { id: string; name: string; transfers: number; acceptedTransfers: number; discipline: number;
  placements: number; externalTransfers: number; completedExternal: number };
type Report = { since: string; generatedAt: string; schools: Row[] };

export function OrganisationLifecycleReport({ slug, token }: { slug: string; token: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError("");
    try { setReport(await apiRequest<Report>(`/organisations/${encodeURIComponent(slug)}/lifecycle-report`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    })); } catch (e) { setError(e instanceof Error ? e.message : "Could not load report."); }
    finally { setBusy(false); }
  }
  function download() {
    if (!report) return;
    const quote = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const rows = [["School", "Transfers", "Accepted", "Discipline", "Placements", "External transfers", "Completed external"],
      ...report.schools.map(s => [s.name, s.transfers, s.acceptedTransfers, s.discipline, s.placements, s.externalTransfers, s.completedExternal])];
    const url = URL.createObjectURL(new Blob([rows.map(row => row.map(quote).join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "organisation-lifecycle.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <CollapsibleSection className="organisation-management-card" label="organisation lifecycle report"
    heading={<><span className="eyebrow">REPORTING</span><h2>Organisation lifecycle report</h2></>}>
    <p>Compare school activity recorded over the last 90 days. Transfer counts are attributed to the source school and placements to the receiving school.</p>
    <button type="button" className="button button-dark" disabled={busy} onClick={() => void load()}>{busy ? "Loading…" : "Generate report"}</button>
    {error ? <p role="alert">{error}</p> : null}
    {report ? <>
      <p>{new Date(report.since).toLocaleDateString()} – {new Date(report.generatedAt).toLocaleDateString()}</p>
      <div className="lifecycle-report-table"><table><thead><tr>{["School", "Transfers", "Accepted", "Discipline", "Placements", "External", "Completed external"].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{report.schools.map(s => <tr key={s.id}><th>{s.name}</th><td>{s.transfers}</td><td>{s.acceptedTransfers}</td>
          <td>{s.discipline}</td><td>{s.placements}</td><td>{s.externalTransfers}</td><td>{s.completedExternal}</td></tr>)}</tbody></table></div>
      <button type="button" className="button" onClick={download}>Download CSV</button>
    </> : null}
  </CollapsibleSection>;
}
