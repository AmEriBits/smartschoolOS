"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";

type Kind = "LESSON" | "QUIZ" | "ASSIGNMENT" | "EXPLANATION" | "ACTIVITY";
type Assignment = { id: string; subject: string; className: string; term: string; topics: { id: string; title: string }[] };
type Proposal = { title: string; objectives: string; studentSummary: string; teacherNotes: string;
  questions: { prompt: string; answer: string }[] };
type Usage = { configured: boolean; limit: number; used: number };
const kinds: Kind[] = ["LESSON", "QUIZ", "ASSIGNMENT", "EXPLANATION", "ACTIVITY"];
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
const errorText = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";

export function AiTeachingAssistant({ slug, token, assignments, onLesson }: { slug: string; token: string;
  assignments: Assignment[]; onLesson: (assignmentId: string, topicId: string, proposal: Proposal) => void }) {
  const [assignmentId, setAssignment] = useState("");
  const [topicId, setTopic] = useState("");
  const [kind, setKind] = useState<Kind>("LESSON");
  const [instructions, setInstructions] = useState("");
  const [usage, setUsage] = useState<Usage | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [generatedFor, setGeneratedFor] = useState({ assignmentId: "", topicId: "", kind: "LESSON" as Kind });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const base = `/schools/${encodeURIComponent(slug)}/ai-teaching`;
  useEffect(() => {
    let active = true;
    void apiRequest<Usage>(base + "/usage", { headers: headers(token), cache: "no-store" })
      .then(u => { if (active) setUsage(u); }).catch(e => { if (active) setMessage(errorText(e)); });
    return () => { active = false; };
  }, [base, token]);
  const selected = assignments.find(a => a.id === assignmentId);
  async function generate(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage(""); setProposal(null);
    try {
      const result = await apiRequest<{ proposal: Proposal; used: number; limit: number }>(base + "/generate", {
        method: "POST", headers: headers(token), body: JSON.stringify({ assignmentId, topicId: topicId || undefined, kind, instructions }),
      });
      setProposal(result.proposal); setGeneratedFor({ assignmentId, topicId, kind });
      setUsage({ configured: true, used: result.used, limit: result.limit });
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  async function saveTask() {
    if (!proposal) return;
    setBusy(true); setMessage("");
    try {
      const content = [proposal.studentSummary, ...proposal.questions.map((q, i) => `${i + 1}. ${q.prompt}`)].filter(Boolean).join("\n\n");
      const teacherGuide = [proposal.teacherNotes, ...proposal.questions.map((q, i) => `${i + 1}. ${q.answer}`)].filter(Boolean).join("\n\n");
      if (content.length > 10000 || teacherGuide.length > 20000) throw new Error("Shorten the student text or teacher guide before saving.");
      await apiRequest(`/schools/${encodeURIComponent(slug)}/teacher/assignments/${generatedFor.assignmentId}/classwork`, {
        method: "POST", headers: headers(token), body: JSON.stringify({ type: "TASK", title: proposal.title, content, teacherGuide }),
      });
      setMessage("Saved as a private classwork draft. The answer key is saved with the private teacher guide.");
    } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); }
  }
  function changeQuestion(index: number, patch: Partial<Proposal["questions"][number]>) {
    setProposal(prev => prev && ({ ...prev, questions: prev.questions.map((q, i) => i === index ? { ...q, ...patch } : q) }));
  }
  return <details className="curr-plan ai-teaching">
    <summary><strong>AI Teaching Assistant</strong> · Draft teaching materials</summary>
    <p>Generate a draft using your assigned class and published curriculum. Review all content before sharing.</p>
    {usage && <p>{usage.used} / {usage.limit} generations used today (UTC).</p>}
    {usage && !usage.configured && <p role="status">AI is not configured. Ask your administrator to set OPENAI_API_KEY on the API.</p>}
    {message && <p role="status" className="tt-message">{message}</p>}
    <form className="curr-form" onSubmit={e => void generate(e)}>
      <label>Teaching assignment<select required value={assignmentId} onChange={e => { setAssignment(e.target.value); setTopic(""); }}>
        <option value="">Choose class and subject</option>{assignments.map(a => <option key={a.id} value={a.id}>{a.className} · {a.subject} · {a.term}</option>)}</select></label>
      <label>Curriculum topic<select value={topicId} onChange={e => setTopic(e.target.value)}>
        <option value="">No linked topic</option>{selected?.topics.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      <label>Material type<select value={kind} onChange={e => setKind(e.target.value as Kind)}>
        {kinds.map(k => <option key={k} value={k}>{k.charAt(0) + k.slice(1).toLowerCase()}</option>)}</select></label>
      <label>Teaching instructions<textarea maxLength={2000} value={instructions} onChange={e => setInstructions(e.target.value)}
        placeholder="For example, include a 10-minute group activity. Avoid student names or personal information." /></label>
      <button disabled={busy || !assignmentId || !usage?.configured || usage.used >= usage.limit}>Generate draft</button>
    </form>
    {proposal && <section className="curr-plan"><h3>Review generated draft</h3>
      <div className="curr-form">
        <label>Title<input maxLength={160} value={proposal.title} onChange={e => setProposal({ ...proposal, title: e.target.value })} /></label>
        <label>Objectives<textarea maxLength={5000} value={proposal.objectives} onChange={e => setProposal({ ...proposal, objectives: e.target.value })} /></label>
        <label>Student-facing text<textarea maxLength={10000} value={proposal.studentSummary} onChange={e => setProposal({ ...proposal, studentSummary: e.target.value })} /></label>
        <label>Private teacher guidance<textarea maxLength={20000} value={proposal.teacherNotes} onChange={e => setProposal({ ...proposal, teacherNotes: e.target.value })} /></label>
        {proposal.questions.map((q, i) => <fieldset className="curr-topic-edit" key={i}><legend>Question {i + 1}</legend>
          <label>Question<textarea value={q.prompt} onChange={e => changeQuestion(i, { prompt: e.target.value })} /></label>
          <label>Answer key<textarea value={q.answer} onChange={e => changeQuestion(i, { answer: e.target.value })} /></label>
        </fieldset>)}
        <div className="tt-actions">
          {generatedFor.kind === "QUIZ" || generatedFor.kind === "ASSIGNMENT" ?
            <button disabled={busy || !proposal.title.trim()} onClick={() => void saveTask()}>Save private classwork draft</button> :
            <button disabled={!proposal.title.trim()} onClick={() => onLesson(generatedFor.assignmentId, generatedFor.topicId, proposal)}>Open in lesson planner</button>}
          <button onClick={() => setProposal(null)}>Discard preview</button>
        </div>
      </div>
    </section>}
  </details>;
}
